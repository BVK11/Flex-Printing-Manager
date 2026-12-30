'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');

const activityLogSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true, trim: true },
    entity_type: { type: String, required: true, trim: true },
    entity_id: { type: String, default: null },
    old_values: { type: mongoose.Schema.Types.Mixed, default: null },
    new_values: { type: mongoose.Schema.Types.Mixed, default: null },
    reason: { type: String, trim: true, default: null },
    ip_address: { type: String, default: null },
  },
  {
    collection: 'activity_logs',
    timestamps: { createdAt: 'created_at', updatedAt: false },
  }
);

activityLogSchema.index({ created_at: -1 });
activityLogSchema.index({ user_id: 1, created_at: -1 });
activityLogSchema.index({ entity_type: 1, entity_id: 1 });
activityLogSchema.index({ action: 1 });
activityLogSchema.plugin(decimalPlugin);

module.exports = mongoose.model('ActivityLog', activityLogSchema);
