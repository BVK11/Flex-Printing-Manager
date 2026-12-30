'use strict';

const mongoose = require('mongoose');
const decimalPlugin = require('./plugins/decimalPlugin');
const { attachRefValidation } = require('./plugins/refValidator');

const machineMaterialTypeSchema = new mongoose.Schema(
  {
    machine_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine', required: true },
    material_type_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FlexMaterialType',
      required: true,
    },
  },
  {
    collection: 'machine_material_types',
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

machineMaterialTypeSchema.index({ machine_id: 1, material_type_id: 1 }, { unique: true });
attachRefValidation(machineMaterialTypeSchema, [
  { field: 'machine_id', model: 'Machine', label: 'machine', required: true },
  { field: 'material_type_id', model: 'FlexMaterialType', label: 'material type', required: true },
]);
machineMaterialTypeSchema.plugin(decimalPlugin);

module.exports = mongoose.model('MachineMaterialType', machineMaterialTypeSchema);
