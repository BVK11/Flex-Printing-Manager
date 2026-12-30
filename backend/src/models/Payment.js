'use strict';

const mongoose = require('mongoose');
const { PAYMENT_RECORD_STATUS } = require('../config/constants');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const paymentSchema = new mongoose.Schema(
  {
    printing_record_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PrintingRecord',
      required: true,
    },
    customer_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    payment_date: { type: Date, required: true, default: Date.now },
    payment_method: { type: String, required: true, trim: true, default: 'Cash' },
    transaction_reference: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: Object.values(PAYMENT_RECORD_STATUS),
      default: PAYMENT_RECORD_STATUS.COMPLETED,
    },
    void_reason: { type: String, trim: true, default: null },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'payments',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

paymentSchema.index({ printing_record_id: 1, status: 1 });
paymentSchema.index({ customer_id: 1, payment_date: -1 });
paymentSchema.index({ payment_date: -1 });

attachRefValidation(paymentSchema, [
  { field: 'printing_record_id', model: 'PrintingRecord', label: 'printing record', required: true },
  { field: 'customer_id', model: 'Customer', label: 'customer' },
  { field: 'created_by', model: 'User', label: 'creator', required: true },
]);
paymentSchema.plugin(decimalPlugin);

module.exports = mongoose.model('Payment', paymentSchema);
