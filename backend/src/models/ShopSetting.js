'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');

const shopSettingSchema = new mongoose.Schema(
  {
    setting_key: { type: String, required: true, trim: true, unique: true },
    setting_value: { type: mongoose.Schema.Types.Mixed, required: true },
    description: { type: String, trim: true, default: '' },
    updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'shop_settings',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

shopSettingSchema.plugin(decimalPlugin);

module.exports = mongoose.model('ShopSetting', shopSettingSchema);
