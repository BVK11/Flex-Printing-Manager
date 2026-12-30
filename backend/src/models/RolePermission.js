'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const rolePermissionSchema = new mongoose.Schema(
  {
    role_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Role', required: true },
    permission_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Permission', required: true },
  },
  {
    collection: 'role_permissions',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

rolePermissionSchema.index({ role_id: 1, permission_id: 1 }, { unique: true });
attachRefValidation(rolePermissionSchema, [
  { field: 'role_id', model: 'Role', label: 'role', required: true },
  { field: 'permission_id', model: 'Permission', label: 'permission', required: true },
]);
rolePermissionSchema.plugin(decimalPlugin);

module.exports = mongoose.model('RolePermission', rolePermissionSchema);
