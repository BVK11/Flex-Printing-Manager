'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');

const permissionSchema = new mongoose.Schema(
  {
    permission_key: { type: String, required: true, trim: true, unique: true },
    description: { type: String, trim: true, default: '' },
    module: { type: String, trim: true, default: 'general' },
  },
  {
    collection: 'permissions',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

permissionSchema.index({ module: 1 });
permissionSchema.plugin(decimalPlugin);

module.exports = mongoose.model('Permission', permissionSchema);
