'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const expenseSchema = new mongoose.Schema(
  {
    expense_code: { type: String, required: true, trim: true, unique: true },
    expense_date: { type: Date, required: true, default: Date.now },
    category: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    supplier_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null },
    related_roll_id: { type: mongoose.Schema.Types.ObjectId, ref: 'FlexRoll', default: null },
    payment_method: { type: String, trim: true, default: 'Cash' },
    notes: { type: String, trim: true, default: '' },
    attachment_url: { type: String, trim: true, default: null },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'expenses',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

expenseSchema.index({ expense_date: -1, category: 1 });
expenseSchema.index({ supplier_id: 1 });

attachRefValidation(expenseSchema, [
  { field: 'supplier_id', model: 'Supplier', label: 'supplier' },
  { field: 'related_roll_id', model: 'FlexRoll', label: 'related roll' },
  { field: 'created_by', model: 'User', label: 'creator', required: true },
]);
expenseSchema.plugin(decimalPlugin);

module.exports = mongoose.model('Expense', expenseSchema);
