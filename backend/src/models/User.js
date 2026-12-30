'use strict';

const mongoose = require('mongoose');
const { ACCOUNT_STATUS } = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const refreshTokenSchema = new mongoose.Schema(
  {
    token_hash: { type: String, required: true },
    expires_at: { type: Date, required: true },
    created_at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    full_name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true, default: '' },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    username: { type: String, trim: true, lowercase: true, sparse: true, unique: true },
    password_hash: { type: String, required: true, select: false },
    role_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Role', required: true },
    account_status: {
      type: String,
      enum: Object.values(ACCOUNT_STATUS),
      default: ACCOUNT_STATUS.ACTIVE,
    },
    refresh_tokens: { type: [refreshTokenSchema], default: [], select: false },
    password_reset_token_hash: { type: String, default: null, select: false },
    password_reset_expires_at: { type: Date, default: null, select: false },
    last_login_at: { type: Date, default: null },
  },
  {
    collection: 'users',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

userSchema.index({ role_id: 1, account_status: 1 });
attachRefValidation(userSchema, [
  { field: 'role_id', model: 'Role', label: 'role', required: true },
]);
userSchema.plugin(decimalPlugin);

module.exports = mongoose.model('User', userSchema);
