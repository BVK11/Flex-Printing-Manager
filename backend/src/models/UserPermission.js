'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const userPermissionSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    permission_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Permission', required: true },
    allowed: { type: Boolean, required: true },
  },
  {
    collection: 'user_permissions',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

userPermissionSchema.index({ user_id: 1, permission_id: 1 }, { unique: true });
attachRefValidation(userPermissionSchema, [
  { field: 'user_id', model: 'User', label: 'user', required: true },
  { field: 'permission_id', model: 'Permission', label: 'permission', required: true },
]);
userPermissionSchema.plugin(decimalPlugin);

module.exports = mongoose.model('UserPermission', userPermissionSchema);
