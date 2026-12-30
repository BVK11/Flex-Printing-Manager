'use strict';

const { z } = require('zod');
const { objectId, optionalObjectId, nonNegNumber, unitEnum } = require('./common');
const { ROLL_STATUS, PRD_MESSAGES } = require('../config/constants');

const createRollSchema = z
  .object({
    roll_name: z.string().trim().optional(),
    material_type_id: objectId,
    quality_category_id: objectId,
    measurement_unit: unitEnum.optional().default('feet'),
    width: z.coerce.number().finite().optional(),
    total_length: z.coerce.number().finite().optional(),
    original_length: z.coerce.number().finite().optional(),
    width_in: z.coerce.number().finite().optional(),
    original_length_in: z.coerce.number().finite().optional(),
    width_feet: z.coerce.number().finite().min(0).optional(),
    width_inches: z.coerce.number().finite().min(0).optional(),
    length_feet: z.coerce.number().finite().min(0).optional(),
    length_inches: z.coerce.number().finite().min(0).optional(),
    purchase_date: z.string().min(1, 'Purchase date is required.'),
    purchase_price: nonNegNumber,
    supplier_id: optionalObjectId,
    assigned_machine_id: optionalObjectId,
    status: z.enum(Object.values(ROLL_STATUS)).optional().default(ROLL_STATUS.ACTIVE),
    notes: z.string().trim().optional().default(''),
    record_expense: z.boolean().optional().default(false),
    payment_method: z.string().trim().optional().default('Bank transfer'),
  })
  .refine(
    (d) => {
      const hasW =
        (d.width !== undefined && d.width > 0) ||
        (d.width_in !== undefined && d.width_in > 0) ||
        ((d.width_feet || 0) * 12 + (d.width_inches || 0) > 0);
      const lenVal = d.total_length ?? d.original_length;
      const hasL =
        (lenVal !== undefined && lenVal > 0) ||
        (d.original_length_in !== undefined && d.original_length_in > 0) ||
        ((d.length_feet || 0) * 12 + (d.length_inches || 0) > 0);
      return hasW && hasL;
    },
    { message: PRD_MESSAGES.INVALID_DIMENSIONS }
  );

const updateRollSchema = z.object({
  roll_name: z.string().trim().optional(),
  supplier_id: optionalObjectId,
  assigned_machine_id: optionalObjectId,
  purchase_price: nonNegNumber.optional(),
  status: z.enum(Object.values(ROLL_STATUS)).optional(),
  measurement_unit: unitEnum.optional(),
  notes: z.string().trim().optional(),
  reason: z.string().trim().optional(),
});

const adjustRollStockSchema = z
  .object({
    new_remaining_length: z.coerce.number().finite().min(0).optional(),
    new_remaining_length_in: z.coerce.number().finite().min(0).optional(),
    measurement_unit: unitEnum.optional().default('feet'),
    status: z.enum(Object.values(ROLL_STATUS)).optional(),
    reason: z.string().trim().min(1, PRD_MESSAGES.ADJUSTMENT_REASON_REQUIRED),
  })
  .refine(
    (d) => d.new_remaining_length !== undefined || d.new_remaining_length_in !== undefined,
    { message: 'Please provide the adjusted remaining length.' }
  );

module.exports = { createRollSchema, updateRollSchema, adjustRollStockSchema };
