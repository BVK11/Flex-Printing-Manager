'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');

const customerSchema = new mongoose.Schema(
  {
    customer_code: { type: String, required: true, trim: true, unique: true },
    customer_name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
  },
  {
    collection: 'customers',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

customerSchema.index({ customer_name: 1 });
customerSchema.index({ phone: 1 });
customerSchema.plugin(decimalPlugin);

module.exports = mongoose.model('Customer', customerSchema);
