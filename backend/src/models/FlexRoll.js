'use strict';

const mongoose = require('mongoose');
const { ROLL_STATUS, MEASUREMENT_UNITS } = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const flexRollSchema = new mongoose.Schema(
  {
    roll_code: { type: String, required: true, trim: true, unique: true },
    roll_name: { type: String, trim: true, default: '' },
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
    // Internal canonical unit: inches (stored separately — never conflated)
    width_in: { type: mongoose.Schema.Types.Decimal128, required: true },
    original_length_in: { type: mongoose.Schema.Types.Decimal128, required: true },
    remaining_length_in: { type: mongoose.Schema.Types.Decimal128, required: true },
    measurement_unit: {
      type: String,
      enum: MEASUREMENT_UNITS,
      default: 'feet',
    },
    // purchase_date and first_use_date MUST remain strictly separate
    purchase_date: { type: Date, required: true },
    first_use_date: { type: Date, default: null },
    completion_date: { type: Date, default: null },
    purchase_price: { type: mongoose.Schema.Types.Decimal128, required: true },
    supplier_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    assigned_machine_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine', default: null },
    status: {
      type: String,
      enum: Object.values(ROLL_STATUS),
      default: ROLL_STATUS.ACTIVE,
    },
    notes: { type: String, trim: true, default: '' },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'flex_rolls',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

flexRollSchema.index({ status: 1, material_type_id: 1, quality_category_id: 1 });
flexRollSchema.index({ assigned_machine_id: 1, status: 1 });
flexRollSchema.index({ purchase_date: -1 });
flexRollSchema.index({ width_in: 1, remaining_length_in: 1 });

attachRefValidation(flexRollSchema, [
  { field: 'material_type_id', model: 'FlexMaterialType', label: 'material type', required: true },
  { field: 'quality_category_id', model: 'QualityCategory', label: 'quality category', required: true },
  { field: 'supplier_id', model: 'Supplier', label: 'supplier' },
  { field: 'assigned_machine_id', model: 'Machine', label: 'assigned machine' },
  { field: 'created_by', model: 'User', label: 'creator' },
]);
flexRollSchema.plugin(decimalPlugin);

module.exports = mongoose.model('FlexRoll', flexRollSchema);
