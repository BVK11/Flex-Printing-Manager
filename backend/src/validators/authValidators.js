'use strict';

const { z } = require('zod');
const { objectId } = require('./common');
const { ACCOUNT_STATUS } = require('../config/constants');

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required.').optional(),
  email: z.string().trim().min(1).optional(),
  username: z.string().trim().min(1).optional(),
  password: z.string().min(1, 'Password is required.'),
}).refine((d) => Boolean(d.identifier || d.email || d.username), {
  message: 'Email or username is required.',
});

const refreshSchema = z.object({
  refresh_token: z.string().min(1, 'Refresh token is required.'),
});

const requestResetSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
});

const confirmResetSchema = z.object({
  reset_token: z.string().min(10, 'Valid reset token is required.'),
  new_password: z.string().min(6, 'Password must be at least 6 characters.'),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1, 'Current password is required.'),
  new_password: z.string().min(6, 'New password must be at least 6 characters.'),
});

const createUserSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required.'),
  phone: z.string().trim().optional().default(''),
  email: z.string().trim().email('Valid email is required.'),
  username: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().min(3, 'Username must be at least 3 characters.').optional()
  ),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  role_id: objectId,
  account_status: z.enum(Object.values(ACCOUNT_STATUS)).optional().default(ACCOUNT_STATUS.ACTIVE),
});

const updateUserSchema = z.object({
  full_name: z.string().trim().min(2).optional(),
  username: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().min(3, 'Username must be at least 3 characters.').optional()
  ),
  phone: z.string().trim().optional(),
  role_id: objectId.optional(),
  account_status: z.enum(Object.values(ACCOUNT_STATUS)).optional(),
  reason: z.string().trim().optional(),
});

const adminResetPasswordSchema = z.object({
  new_password: z.string().min(6, 'New password must be at least 6 characters.'),
  reason: z.string().trim().optional().default('Admin password reset'),
});

const userPermissionOverrideSchema = z.object({
  overrides: z.array(
    z.object({
      permission_key: z.string().trim().min(1),
      allowed: z.boolean(),
    })
  ).min(1),
  reason: z.string().trim().optional(),
});

const createRoleSchema = z.object({
  role_name: z.string().trim().min(2, 'Role name is required.'),
  description: z.string().trim().optional().default(''),
  permission_keys: z.array(z.string().trim().min(1)).optional().default([]),
});

const updateRoleSchema = z.object({
  role_name: z.string().trim().min(2).optional(),
  description: z.string().trim().optional(),
  permission_keys: z.array(z.string().trim().min(1)).optional(),
});

module.exports = {
  loginSchema,
  refreshSchema,
  requestResetSchema,
  confirmResetSchema,
  changePasswordSchema,
  createUserSchema,
  updateUserSchema,
  adminResetPasswordSchema,
  userPermissionOverrideSchema,
  createRoleSchema,
  updateRoleSchema,
};
