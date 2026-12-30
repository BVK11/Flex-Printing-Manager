'use strict';

const mongoose = require('mongoose');
const { LEFTOVER_STATUS, MEASUREMENT_UNITS } = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const leftoverPieceSchema = new mongoose.Schema(
  {
    piece_code: { type: String, required: true, trim: true, unique: true },

    // Complete parent-child lineage back to original roll
    original_roll_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FlexRoll',
      required: true,
    },
    source_printing_record_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrintingRecord',
      default: null,
    },
    parent_piece_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LeftoverPiece',
      default: null,
    },
    consumed_by_printing_record_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrintingRecord',
      default: null,
    },
    reserved_for_printing_record_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrintingRecord',
      default: null,
    },
    reserved_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reserved_at: { type: Date, default: null },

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

    // Dimensions stored internally in inches (Decimal128)
    width_in: { type: mongoose.Schema.Types.Decimal128, required: true },
    length_in: { type: mongoose.Schema.Types.Decimal128, required: true },
    area_sqft: { type: mongoose.Schema.Types.Decimal128, required: true },
    measurement_unit: {
      type: String,
      enum: MEASUREMENT_UNITS,
      default: 'feet',
    },

    status: {
      type: String,
      enum: Object.values(LEFTOVER_STATUS),
      default: LEFTOVER_STATUS.AVAILABLE,
    },
    is_scrap: { type: Boolean, default: false },
    scrap_reason: { type: String, trim: true, default: null },
    storage_location: { type: String, trim: true, default: '' },
    created_date: { type: Date, required: true, default: Date.now },
    notes: { type: String, trim: true, default: '' },
    version: { type: Number, default: 0 },
  },
  {
    collection: 'leftover_pieces',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

leftoverPieceSchema.index({
  status: 1,
  is_scrap: 1,
  material_type_id: 1,
  quality_category_id: 1,
  width_in: 1,
  length_in: 1,
});
leftoverPieceSchema.index({ original_roll_id: 1 });
leftoverPieceSchema.index({ source_printing_record_id: 1 });
leftoverPieceSchema.index({ parent_piece_id: 1 });
leftoverPieceSchema.index({ created_date: -1 });

attachRefValidation(leftoverPieceSchema, [
  { field: 'original_roll_id', model: 'FlexRoll', label: 'original roll', required: true },
  { field: 'source_printing_record_id', model: 'PrintingRecord', label: 'source printing record' },
  { field: 'parent_piece_id', model: 'LeftoverPiece', label: 'parent leftover piece' },
  { field: 'material_type_id', model: 'FlexMaterialType', label: 'material type', required: true },
  { field: 'quality_category_id', model: 'QualityCategory', label: 'quality category', required: true },
]);
leftoverPieceSchema.plugin(decimalPlugin);

module.exports = mongoose.model('LeftoverPiece', leftoverPieceSchema);
