'use strict';

const mongoose = require('mongoose');
const { MACHINE_STATUS, MEASUREMENT_UNITS } = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');

const machineSchema = new mongoose.Schema(
  {
    machine_code: { type: String, required: true, trim: true, unique: true },
    machine_name: { type: String, required: true, trim: true },
    model: { type: String, trim: true, default: '' },
    maximum_roll_width_in: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
    },
    max_width_display_unit: {
      type: String,
      enum: MEASUREMENT_UNITS,
      default: 'feet',
    },
    allow_rotation: { type: Boolean, default: true },
    margin_in: {
      type: mongoose.Schema.Types.Decimal128,
      default: mongoose.Types.Decimal128.fromString('0.0000'),
    },
    status: {
      type: String,
      enum: Object.values(MACHINE_STATUS),
      default: MACHINE_STATUS.ACTIVE,
    },
    notes: { type: String, trim: true, default: '' },
  },
  {
    collection: 'machines',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

machineSchema.index({ status: 1 });
machineSchema.plugin(decimalPlugin);

module.exports = mongoose.model('Machine', machineSchema);
