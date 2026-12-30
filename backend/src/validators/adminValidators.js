'use strict';

const { z } = require('zod');
const { objectId, optionalObjectId, nonNegNumber, unitEnum } = require('./common');
const { MACHINE_STATUS, PRICING_METHOD, PRD_MESSAGES } = require('../config/constants');

const createQualitySchema = z.object({
  name: z.string().trim().min(1, 'Quality name is required.'),
  description: z.string().trim().optional().default(''),
  active: z.boolean().optional().default(true),
});

const updateQualitySchema = z.object({
  name: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  active: z.boolean().optional(),
});

const createMaterialTypeSchema = z.object({
  name: z.string().trim().min(1, 'Material name is required.'),
  description: z.string().trim().optional().default(''),
  quality_category_id: objectId,
  active: z.boolean().optional().default(true),
});

const updateMaterialTypeSchema = z.object({
  name: z.string().trim().min(1).optional(),
  description: z.string().trim().optional(),
  quality_category_id: objectId.optional(),
  active: z.boolean().optional(),
});

const createMachineSchema = z
  .object({
    machine_name: z.string().trim().min(1, 'Machine name is required.'),
    model: z.string().trim().optional().default(''),
    maximum_roll_width: z.coerce.number().finite().gt(0).optional(),
    maximum_roll_width_in: z.coerce.number().finite().gt(0).optional(),
    measurement_unit: unitEnum.optional().default('feet'),
    allow_rotation: z.boolean().optional().default(true),
    margin_in: z.coerce.number().finite().min(0).optional().default(0),
    status: z.enum(Object.values(MACHINE_STATUS)).optional().default(MACHINE_STATUS.ACTIVE),
    notes: z.string().trim().optional().default(''),
    supported_material_type_ids: z.array(objectId).optional().default([]),
    assigned_employee_ids: z.array(objectId).optional().default([]),
  })
  .refine((d) => d.maximum_roll_width !== undefined || d.maximum_roll_width_in !== undefined, {
    message: 'Maximum roll width is required.',
  });

const updateMachineSchema = z.object({
  machine_name: z.string().trim().min(1).optional(),
  model: z.string().trim().optional(),
  maximum_roll_width: z.coerce.number().finite().gt(0).optional(),
  maximum_roll_width_in: z.coerce.number().finite().gt(0).optional(),
  measurement_unit: unitEnum.optional(),
  allow_rotation: z.boolean().optional(),
  margin_in: z.coerce.number().finite().min(0).optional(),
  status: z.enum(Object.values(MACHINE_STATUS)).optional(),
  notes: z.string().trim().optional(),
  supported_material_type_ids: z.array(objectId).optional(),
  assigned_employee_ids: z.array(objectId).optional(),
});

const createPricingRuleSchema = z.object({
  material_type_id: objectId,
  quality_category_id: objectId,
  machine_id: optionalObjectId,
  printing_mode: z.string().trim().nullable().optional().default(null),
  job_type: z.string().trim().nullable().optional().default(null),
  pricing_method: z.enum(Object.values(PRICING_METHOD)),
  rate: nonNegNumber,
  effective_from: z.string().optional(),
  effective_to: z.string().nullable().optional().default(null),
  active: z.boolean().optional().default(true),
  description: z.string().trim().optional().default(''),
});

const updatePricingRuleSchema = z.object({
  rate: nonNegNumber.optional(),
  effective_from: z.string().optional(),
  effective_to: z.string().nullable().optional(),
  active: z.boolean().optional(),
  description: z.string().trim().optional(),
});

const createCustomerSchema = z.object({
  customer_name: z.string().trim().min(1, 'Customer name is required.'),
  phone: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default(''),
  notes: z.string().trim().optional().default(''),
});

const createSupplierSchema = z.object({
  supplier_name: z.string().trim().min(1, 'Supplier name is required.'),
  phone: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default(''),
  notes: z.string().trim().optional().default(''),
  active: z.boolean().optional().default(true),
});

const createPaymentSchema = z.object({
  printing_record_id: objectId,
  customer_id: optionalObjectId,
  amount: z.coerce.number().finite().gt(0, PRD_MESSAGES.INVALID_PAYMENT),
  payment_date: z.string().optional(),
  payment_method: z.string().trim().min(1).optional().default('Cash'),
  transaction_reference: z.string().trim().optional().default(''),
  notes: z.string().trim().optional().default(''),
  allow_overpayment: z.boolean().optional().default(false),
});

const voidPaymentSchema = z.object({
  reason: z.string().trim().min(1, 'A reason is required to void a payment.'),
});

const createExpenseSchema = z.object({
  expense_date: z.string().optional(),
  category: z.string().trim().min(1, 'Category is required.'),
  description: z.string().trim().min(1, 'Description is required.'),
  amount: z.coerce.number().finite().gt(0, 'Expense amount must be greater than zero.'),
  supplier_id: optionalObjectId,
  related_roll_id: optionalObjectId,
  payment_method: z.string().trim().optional().default('Cash'),
  notes: z.string().trim().optional().default(''),
  attachment_url: z.string().trim().nullable().optional().default(null),
});

const updateSettingSchema = z.object({
  setting_value: z.any(),
  description: z.string().trim().optional(),
});

module.exports = {
  createQualitySchema,
  updateQualitySchema,
  createMaterialTypeSchema,
  updateMaterialTypeSchema,
  createMachineSchema,
  updateMachineSchema,
  createPricingRuleSchema,
  updatePricingRuleSchema,
  createCustomerSchema,
  createSupplierSchema,
  createPaymentSchema,
  voidPaymentSchema,
  createExpenseSchema,
  updateSettingSchema,
};
