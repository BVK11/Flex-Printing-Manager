'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const machineEmployeeSchema = new mongoose.Schema(
  {
    machine_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine', required: true },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'machine_employees',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

machineEmployeeSchema.index({ machine_id: 1, user_id: 1 }, { unique: true });
attachRefValidation(machineEmployeeSchema, [
  { field: 'machine_id', model: 'Machine', label: 'machine', required: true },
  { field: 'user_id', model: 'User', label: 'user', required: true },
]);
machineEmployeeSchema.plugin(decimalPlugin);

module.exports = mongoose.model('MachineEmployee', machineEmployeeSchema);
