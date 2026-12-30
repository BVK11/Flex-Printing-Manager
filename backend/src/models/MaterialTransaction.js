'use strict';

const mongoose = require('mongoose');
const { TRANSACTION_SOURCE_TYPE, TRANSACTION_TYPE } = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');

const materialTransactionSchema = new mongoose.Schema(
  {
    material_source_type: {
      type: String,
      enum: Object.values(TRANSACTION_SOURCE_TYPE),
      required: true,
    },
    source_roll_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FlexRoll', default: null },
    source_piece_id: { type: mongoose.Schema.Types.ObjectId, ref: 'LeftoverPiece', default: null },
    transaction_type: {
      type: String,
      enum: Object.values(TRANSACTION_TYPE),
      required: true,
    },
    // Stores rectangular dimensions (width_in, length_in, area_sqft, delta_length_in, running_feet, etc.)
    quantity_or_dimensions: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    related_printing_record_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrintingRecord',
      default: null,
    },
    related_piece_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LeftoverPiece',
      default: null,
    },
    reason: { type: String, trim: true, default: '' },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'material_transactions',
    timestamps: { createdAt: 'created_at', updatedAt: false },
  }
);

materialTransactionSchema.index({ source_roll_id: 1, created_at: -1 });
materialTransactionSchema.index({ source_piece_id: 1, created_at: -1 });
materialTransactionSchema.index({ related_printing_record_id: 1 });
materialTransactionSchema.index({ transaction_type: 1, created_at: -1 });
materialTransactionSchema.plugin(decimalPlugin);

module.exports = mongoose.model('MaterialTransaction', materialTransactionSchema);
