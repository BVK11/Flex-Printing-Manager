'use strict';

const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User, Role } = require('../models');
const { ACCOUNT_STATUS, PRD_MESSAGES } = require('../config/constants');
const { resolveUserPermissions } = require('../services/rbacService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Authenticate bearer access token, confirm account is Active in DB,
 * and attach live resolved effective permissions to req.user.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw AppError.unauthorized(PRD_MESSAGES.UNAUTHORIZED, 'UNAUTHORIZED');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw AppError.unauthorized(PRD_MESSAGES.UNAUTHORIZED, 'UNAUTHORIZED');
  }

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch {
    throw AppError.unauthorized('Invalid or expired access token.', 'INVALID_TOKEN');
  }

  if (payload.type !== 'access') {
    throw AppError.unauthorized('Invalid token type.', 'INVALID_TOKEN_TYPE');
  }

  const user = await User.findById(payload.sub).lean();
  if (!user) {
    throw AppError.unauthorized('User account not found.', 'USER_NOT_FOUND');
  }
  if (user.account_status !== ACCOUNT_STATUS.ACTIVE) {
    throw AppError.forbidden(PRD_MESSAGES.ACCOUNT_DEACTIVATED, 'ACCOUNT_DEACTIVATED');
  }

  const [role, permissions] = await Promise.all([
    Role.findById(user.role_id).lean(),
    resolveUserPermissions(user._id, user.role_id),
  ]);

  req.user = {
    id: String(user._id),
    _id: user._id,
    full_name: user.full_name,
    email: user.email,
    username: user.username,
    role_id: String(user.role_id),
    role_name: role ? role.role_name : 'Unknown',
    permissions, // Set<string>
  };

  next();
});

module.exports = { authenticate };
