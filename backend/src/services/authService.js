'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User, Role } = require('../models');
const AppError = require('../utils/AppError');
const { ACCOUNT_STATUS, PRD_MESSAGES } = require('../config/constants');
const { resolveUserPermissions } = require('./rbacService');
const { logActivity } = require('./auditService');

function sha256(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(user, roleName) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      role_id: String(user.role_id),
      role_name: roleName,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      jti: crypto.randomBytes(16).toString('hex'),
      type: 'refresh',
    },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
  );
}

function parseTokenExpiryDate(token) {
  const decoded = jwt.decode(token);
  if (decoded && decoded.exp) {
    return new Date(decoded.exp * 1000);
  }
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}

async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, env.BCRYPT_SALT_ROUNDS);
}

async function verifyPassword(plainPassword, hash) {
  return bcrypt.compare(plainPassword, hash);
}

function sanitizeUser(userDoc, roleName = null, permissions = []) {
  return {
    id: String(userDoc._id),
    full_name: userDoc.full_name,
    phone: userDoc.phone,
    email: userDoc.email,
    username: userDoc.username,
    role_id: String(userDoc.role_id),
    role_name: roleName,
    account_status: userDoc.account_status,
    last_login_at: userDoc.last_login_at,
    permissions: Array.isArray(permissions) ? permissions : Array.from(permissions),
    created_at: userDoc.created_at,
    updated_at: userDoc.updated_at,
  };
}

async function login({ identifier, password, ipAddress = null }) {
  const normalized = String(identifier || '').trim().toLowerCase();
  const user = await User.findOne({
    $or: [{ email: normalized }, { username: normalized }],
  }).select('+password_hash +refresh_tokens');

  if (!user) {
    throw AppError.unauthorized('Invalid email/username or password.', 'INVALID_CREDENTIALS');
  }
  if (user.account_status !== ACCOUNT_STATUS.ACTIVE) {
    throw AppError.forbidden(PRD_MESSAGES.ACCOUNT_DEACTIVATED, 'ACCOUNT_DEACTIVATED');
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    throw AppError.unauthorized('Invalid email/username or password.', 'INVALID_CREDENTIALS');
  }

  const role = await Role.findById(user.role_id).lean();
  const roleName = role ? role.role_name : 'Unknown';
  const permissions = await resolveUserPermissions(user._id, user.role_id);

  const accessToken = signAccessToken(user, roleName);
  const refreshToken = signRefreshToken(user);
  const refreshHash = sha256(refreshToken);

  const now = new Date();
  // Prune expired tokens and keep max 10 active sessions
  user.refresh_tokens = (user.refresh_tokens || [])
    .filter((rt) => rt.expires_at > now)
    .slice(-9);
  user.refresh_tokens.push({
    token_hash: refreshHash,
    expires_at: parseTokenExpiryDate(refreshToken),
    created_at: now,
  });
  user.last_login_at = now;
  await user.save();

  await logActivity({
    userId: user._id,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: user._id,
    newValues: { last_login_at: now },
    ipAddress,
  });

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    user: sanitizeUser(user, roleName, permissions),
  };
}

async function refreshSession({ refreshToken }) {
  if (!refreshToken) {
    throw AppError.unauthorized('Refresh token is required.', 'MISSING_REFRESH_TOKEN');
  }

  let payload;
  try {
    payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET);
  } catch {
    throw AppError.unauthorized('Invalid or expired refresh token.', 'INVALID_REFRESH_TOKEN');
  }

  if (payload.type !== 'refresh') {
    throw AppError.unauthorized('Invalid token type.', 'INVALID_TOKEN_TYPE');
  }

  const user = await User.findById(payload.sub).select('+refresh_tokens');
  if (!user) {
    throw AppError.unauthorized('User no longer exists.', 'USER_NOT_FOUND');
  }
  if (user.account_status !== ACCOUNT_STATUS.ACTIVE) {
    throw AppError.forbidden(PRD_MESSAGES.ACCOUNT_DEACTIVATED, 'ACCOUNT_DEACTIVATED');
  }

  const incomingHash = sha256(refreshToken);
  const now = new Date();
  const idx = (user.refresh_tokens || []).findIndex(
    (rt) => rt.token_hash === incomingHash && rt.expires_at > now
  );

  if (idx === -1) {
    throw AppError.unauthorized('Refresh token has been revoked or expired.', 'REVOKED_REFRESH_TOKEN');
  }

  // Rotate refresh token
  user.refresh_tokens.splice(idx, 1);
  const role = await Role.findById(user.role_id).lean();
  const roleName = role ? role.role_name : 'Unknown';
  const permissions = await resolveUserPermissions(user._id, user.role_id);

  const newAccessToken = signAccessToken(user, roleName);
  const newRefreshToken = signRefreshToken(user);

  user.refresh_tokens = user.refresh_tokens.filter((rt) => rt.expires_at > now).slice(-9);
  user.refresh_tokens.push({
    token_hash: sha256(newRefreshToken),
    expires_at: parseTokenExpiryDate(newRefreshToken),
    created_at: now,
  });
  await user.save();

  return {
    access_token: newAccessToken,
    refresh_token: newRefreshToken,
    user: sanitizeUser(user, roleName, permissions),
  };
}

async function logout({ userId, refreshToken }) {
  const user = await User.findById(userId).select('+refresh_tokens');
  if (!user) return;
  if (refreshToken) {
    const hash = sha256(refreshToken);
    user.refresh_tokens = (user.refresh_tokens || []).filter((rt) => rt.token_hash !== hash);
  } else {
    user.refresh_tokens = [];
  }
  await user.save();
  await logActivity({
    userId: user._id,
    action: 'USER_LOGOUT',
    entityType: 'user',
    entityId: user._id,
  });
}

async function requestPasswordReset({ email }) {
  const normalized = String(email || '').trim().toLowerCase();
  const user = await User.findOne({ email: normalized }).select(
    '+password_reset_token_hash +password_reset_expires_at'
  );
  // Always succeed cleanly to avoid email enumeration
  if (!user) {
    return { message: 'If an account with that email exists, a password reset token has been generated.' };
  }
  if (user.account_status !== ACCOUNT_STATUS.ACTIVE) {
    throw AppError.forbidden(PRD_MESSAGES.ACCOUNT_DEACTIVATED, 'ACCOUNT_DEACTIVATED');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_EXPIRES_MINUTES * 60 * 1000);

  user.password_reset_token_hash = sha256(rawToken);
  user.password_reset_expires_at = expiresAt;
  await user.save();

  await logActivity({
    userId: user._id,
    action: 'PASSWORD_RESET_REQUESTED',
    entityType: 'user',
    entityId: user._id,
  });

  // In production send via email/SMS provider. Return raw token only in non-production environments.
  const response = {
    message: 'If an account with that email exists, a password reset token has been generated.',
    expires_at: expiresAt,
  };
  if (env.NODE_ENV !== 'production') {
    response.reset_token = rawToken;
  }
  return response;
}

async function confirmPasswordReset({ resetToken, newPassword }) {
  const tokenHash = sha256(String(resetToken || ''));
  const user = await User.findOne({
    password_reset_token_hash: tokenHash,
    password_reset_expires_at: { $gt: new Date() },
  }).select('+password_hash +refresh_tokens +password_reset_token_hash +password_reset_expires_at');

  if (!user) {
    throw AppError.badRequest('Password reset token is invalid or has expired.', 'INVALID_RESET_TOKEN');
  }
  if (user.account_status !== ACCOUNT_STATUS.ACTIVE) {
    throw AppError.forbidden(PRD_MESSAGES.ACCOUNT_DEACTIVATED, 'ACCOUNT_DEACTIVATED');
  }

  user.password_hash = await hashPassword(newPassword);
  user.password_reset_token_hash = null;
  user.password_reset_expires_at = null;
  user.refresh_tokens = []; // Revoke all active sessions on password reset
  await user.save();

  await logActivity({
    userId: user._id,
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: 'user',
    entityId: user._id,
  });

  return { message: 'Password has been reset successfully.' };
}

async function adminResetUserPassword({ targetUserId, newPassword, adminUserId, reason = 'Admin password reset' }) {
  const user = await User.findById(targetUserId).select('+password_hash +refresh_tokens');
  if (!user) {
    throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  }
  user.password_hash = await hashPassword(newPassword);
  user.refresh_tokens = [];
  await user.save();

  await logActivity({
    userId: adminUserId,
    action: 'PASSWORD_RESET_BY_ADMIN',
    entityType: 'user',
    entityId: user._id,
    reason,
  });

  return { message: 'User password reset successfully.' };
}

async function changeOwnPassword({ userId, currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+password_hash +refresh_tokens');
  if (!user) {
    throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
  }
  const ok = await verifyPassword(currentPassword, user.password_hash);
  if (!ok) {
    throw AppError.unauthorized('Current password is incorrect.', 'INVALID_CREDENTIALS');
  }
  user.password_hash = await hashPassword(newPassword);
  user.refresh_tokens = [];
  await user.save();

  await logActivity({
    userId: user._id,
    action: 'PASSWORD_CHANGED',
    entityType: 'user',
    entityId: user._id,
  });

  return { message: 'Password changed successfully. Please log in again.' };
}

module.exports = {
  hashPassword,
  verifyPassword,
  sanitizeUser,
  login,
  refreshSession,
  logout,
  requestPasswordReset,
  confirmPasswordReset,
  adminResetUserPassword,
  changeOwnPassword,
};
