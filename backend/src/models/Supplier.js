'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');

const supplierSchema = new mongoose.Schema(
  {
    supplier_name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    active: { type: Boolean, default: true },
  },
  {
    collection: 'suppliers',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

supplierSchema.index({ supplier_name: 1 });
supplierSchema.plugin(decimalPlugin);

module.exports = mongoose.model('Supplier', supplierSchema);
