'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');

const qualityCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    description: { type: String, trim: true, default: '' },
    active: { type: Boolean, default: true },
  },
  {
    collection: 'quality_categories',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

qualityCategorySchema.index({ active: 1 });
qualityCategorySchema.plugin(decimalPlugin);

module.exports = mongoose.model('QualityCategory', qualityCategorySchema);
