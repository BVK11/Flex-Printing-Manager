'use strict';

const mongoose = require('mongoose');
const { PRICING_METHOD } = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const pricingRuleSchema = new mongoose.Schema(
  {
    material_type_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FlexMaterialType',
      required: true,
    },
    quality_category_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QualityCategory',
      required: true,
    },
    machine_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine', default: null },
    printing_mode: { type: String, trim: true, default: null },
    job_type: { type: String, trim: true, default: null },
    pricing_method: {
      type: String,
      enum: Object.values(PRICING_METHOD),
      required: true,
    },
    rate: { type: mongoose.Schema.Types.Decimal128, required: true },
    effective_from: { type: Date, required: true, default: Date.now },
    effective_to: { type: Date, default: null },
    active: { type: Boolean, default: true },
    description: { type: String, trim: true, default: '' },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'pricing_rules',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

pricingRuleSchema.index({
  material_type_id: 1,
  quality_category_id: 1,
  pricing_method: 1,
  active: 1,
  effective_from: -1,
});
pricingRuleSchema.index({ machine_id: 1, active: 1 });

attachRefValidation(pricingRuleSchema, [
  { field: 'material_type_id', model: 'FlexMaterialType', label: 'material type', required: true },
  { field: 'quality_category_id', model: 'QualityCategory', label: 'quality category', required: true },
  { field: 'machine_id', model: 'Machine', label: 'machine' },
  { field: 'created_by', model: 'User', label: 'creator' },
]);
pricingRuleSchema.plugin(decimalPlugin);

module.exports = mongoose.model('PricingRule', pricingRuleSchema);
