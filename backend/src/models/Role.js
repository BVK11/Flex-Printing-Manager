'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');

const roleSchema = new mongoose.Schema(
  {
    role_name: { type: String, required: true, trim: true, unique: true },
    description: { type: String, trim: true, default: '' },
    is_system: { type: Boolean, default: false },
  },
  {
    collection: 'roles',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

roleSchema.plugin(decimalPlugin);

module.exports = mongoose.model('Role', roleSchema);
