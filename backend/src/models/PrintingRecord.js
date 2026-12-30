'use strict';

const mongoose = require('mongoose');
const {
  MATERIAL_SOURCE_TYPE,
  PRICING_METHOD,
  PAYMENT_STATUS,
  PRINTING_STATUS,
  MEASUREMENT_UNITS,
} = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const printingRecordSchema = new mongoose.Schema(
  {
    printing_code: { type: String, required: true, trim: true, unique: true },
    customer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    customer_name_snapshot: { type: String, trim: true, default: 'Walk-in Customer' },
    customer_phone_snapshot: { type: String, trim: true, default: '' },
    printing_date: { type: Date, required: true, default: Date.now },
    job_description: { type: String, trim: true, default: '' },

    // v1 simple billing support (optional; keeps all v2/v3 records 100% intact)
    is_simple_order: { type: Boolean, default: false },
    size_text: { type: String, trim: true, default: '' },
    banners: { type: [mongoose.Schema.Types.Mixed], default: [] },
    due_date: { type: Date, default: null },
    custom_fields: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Dimensions stored internally in inches (Decimal128)
    required_width_in: {
      type: mongoose.Schema.Types.Decimal128,
      default: mongoose.Types.Decimal128.fromString('0.0000'),
    },
    required_length_in: {
      type: mongoose.Schema.Types.Decimal128,
      default: mongoose.Types.Decimal128.fromString('0.0000'),
    },
    measurement_unit: {
      type: String,
      enum: MEASUREMENT_UNITS,
      default: 'feet',
    },

    // Material & Quality refs + FROZEN historical snapshots (required for v2/v3 full jobs, optional for v1 simple orders)
    material_type_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FlexMaterialType',
      default: null,
      required: function () {
        return !this.is_simple_order;
      },
    },
    quality_category_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QualityCategory',
      default: null,
      required: function () {
        return !this.is_simple_order;
      },
    },
    material_type_name_snapshot: { type: String, default: 'Standard Flex' },
    quality_category_name_snapshot: { type: String, default: 'Standard' },

    // Kept strictly separate from material type & quality
    printing_mode: { type: String, trim: true, default: 'Colour' },

    machine_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Machine',
      default: null,
      required: function () {
        return !this.is_simple_order;
      },
    },
    material_source_type: {
      type: String,
      enum: Object.values(MATERIAL_SOURCE_TYPE),
      required: true,
    },
    source_roll_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FlexRoll', default: null },
    source_piece_id: { type: mongoose.Schema.Types.ObjectId, ref: 'LeftoverPiece', default: null },

    allow_rotation: { type: Boolean, default: false },
    rotated: { type: Boolean, default: false },
    cut_layout: { type: mongoose.Schema.Types.Mixed, default: {} },
    created_leftover_ids: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'LeftoverPiece' }],
      default: [],
    },
    scrap_recorded: { type: Boolean, default: false },
    scrap_entries: { type: [mongoose.Schema.Types.Mixed], default: [] },

    // FROZEN pricing snapshot so future rate changes never mutate historical jobs
    pricing_method: {
      type: String,
      enum: Object.values(PRICING_METHOD),
      required: true,
    },
    pricing_rule_id: { type: mongoose.Schema.Types.ObjectId, ref: 'PricingRule', default: null },
    rate_snapshot: { type: mongoose.Schema.Types.Decimal128, required: true },
    total_area_sqft: { type: mongoose.Schema.Types.Decimal128, required: true },
    running_feet: { type: mongoose.Schema.Types.Decimal128, required: true },
    total_amount: { type: mongoose.Schema.Types.Decimal128, required: true },

    // Payment roll-up fields kept in sync inside transactions
    amount_paid: {
      type: mongoose.Schema.Types.Decimal128,
      default: mongoose.Types.Decimal128.fromString('0.00'),
    },
    pending_amount: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
    },
    payment_status: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.PENDING,
    },

    status: {
      type: String,
      enum: Object.values(PRINTING_STATUS),
      default: PRINTING_STATUS.COMPLETED,
    },
    revision: { type: Number, default: 1 },
    cancelled_at: { type: Date, default: null },
    cancel_reason: { type: String, trim: true, default: null },
    cancelled_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, trim: true, default: '' },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updated_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'printing_records',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

printingRecordSchema.index({ printing_date: -1, status: 1 });
printingRecordSchema.index({ customer_id: 1, printing_date: -1 });
printingRecordSchema.index({ material_type_id: 1, quality_category_id: 1 });
printingRecordSchema.index({ machine_id: 1, printing_date: -1 });
printingRecordSchema.index({ source_roll_id: 1 });
printingRecordSchema.index({ source_piece_id: 1 });
printingRecordSchema.index({ payment_status: 1 });
printingRecordSchema.index({ due_date: 1, payment_status: 1 });
printingRecordSchema.index({ customer_phone_snapshot: 1 });

attachRefValidation(printingRecordSchema, [
  { field: 'customer_id', model: 'Customer', label: 'customer' },
  { field: 'material_type_id', model: 'FlexMaterialType', label: 'material type' },
  { field: 'quality_category_id', model: 'QualityCategory', label: 'quality category' },
  { field: 'machine_id', model: 'Machine', label: 'machine' },
  { field: 'source_roll_id', model: 'FlexRoll', label: 'source roll' },
  { field: 'source_piece_id', model: 'LeftoverPiece', label: 'source leftover piece' },
  { field: 'pricing_rule_id', model: 'PricingRule', label: 'pricing rule' },
  { field: 'created_by', model: 'User', label: 'creator', required: true },
]);
printingRecordSchema.plugin(decimalPlugin);

module.exports = mongoose.model('PrintingRecord', printingRecordSchema);
