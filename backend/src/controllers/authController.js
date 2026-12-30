'use strict';

const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');
const { User, Role } = require('../models');

const login = asyncHandler(async (req, res) => {
  const identifier = req.body.identifier || req.body.email || req.body.username;
  const result = await authService.login({
    identifier,
    password: req.body.password,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: result });
});

const refresh = asyncHandler(async (req, res) => {
  const result = await authService.refreshSession({
    refreshToken: req.body.refresh_token,
  });
  res.status(200).json({ success: true, data: result });
});

const logout = asyncHandler(async (req, res) => {
  await authService.logout({
    userId: req.user.id,
    refreshToken: req.body.refresh_token,
  });
  res.status(200).json({ success: true, message: 'Logged out successfully.' });
});

const me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).lean();
  const role = await Role.findById(user.role_id).lean();
  res.status(200).json({
    success: true,
    data: authService.sanitizeUser(user, role?.role_name || 'Unknown', req.user.permissions),
  });
});

const requestPasswordReset = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset({ email: req.body.email });
  res.status(200).json({ success: true, data: result });
});

const confirmPasswordReset = asyncHandler(async (req, res) => {
  const result = await authService.confirmPasswordReset({
    resetToken: req.body.reset_token,
    newPassword: req.body.new_password,
  });
  res.status(200).json({ success: true, data: result });
});

const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changeOwnPassword({
    userId: req.user.id,
    currentPassword: req.body.current_password,
    newPassword: req.body.new_password,
  });
  res.status(200).json({ success: true, data: result });
});

module.exports = {
  login,
  refresh,
  logout,
  me,
  requestPasswordReset,
  confirmPasswordReset,
  changePassword,
};
