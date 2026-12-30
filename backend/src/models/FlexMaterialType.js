'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const flexMaterialTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    description: { type: String, trim: true, default: '' },
    quality_category_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QualityCategory',
      required: true,
    },
    active: { type: Boolean, default: true },
  },
  {
    collection: 'flex_material_types',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

flexMaterialTypeSchema.index({ active: 1, quality_category_id: 1 });
attachRefValidation(flexMaterialTypeSchema, [
  { field: 'quality_category_id', model: 'QualityCategory', label: 'quality category', required: true },
]);
flexMaterialTypeSchema.plugin(decimalPlugin);

module.exports = mongoose.model('FlexMaterialType', flexMaterialTypeSchema);
