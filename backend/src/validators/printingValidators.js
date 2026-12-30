'use strict';

const { z } = require('zod');
const { objectId, optionalObjectId, nonNegNumber, unitEnum } = require('./common');
const {
  MATERIAL_SOURCE_TYPE,
  PRICING_METHOD,
  PRINTING_STATUS,
  PRD_MESSAGES,
} = require('../config/constants');

const remainderItemSchema = z.object({
  width: z.coerce.number().finite().gt(0).optional(),
  length: z.coerce.number().finite().gt(0).optional(),
  width_in: z.coerce.number().finite().gt(0).optional(),
  length_in: z.coerce.number().finite().gt(0).optional(),
  measurement_unit: unitEnum.optional(),
  position: z.string().trim().optional(),
  storage_location: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

const scrapItemSchema = z.object({
  width: z.coerce.number().finite().gt(0).optional(),
  length: z.coerce.number().finite().gt(0).optional(),
  width_in: z.coerce.number().finite().gt(0).optional(),
  length_in: z.coerce.number().finite().gt(0).optional(),
  measurement_unit: unitEnum.optional(),
  reason: z.string().trim().optional(),
});

const createPrintingJobSchema = z
  .object({
    printing_date: z.string().optional(),
    customer_id: optionalObjectId,
    customer_name: z.string().trim().optional(),
    customer_phone: z.string().trim().optional(),
    job_description: z.string().trim().optional().default(''),
    measurement_unit: unitEnum.optional().default('feet'),
    required_width: z.coerce.number().finite().optional(),
    required_length: z.coerce.number().finite().optional(),
    required_width_in: z.coerce.number().finite().optional(),
    required_length_in: z.coerce.number().finite().optional(),
    required_width_feet: z.coerce.number().finite().min(0).optional(),
    required_width_inches: z.coerce.number().finite().min(0).optional(),
    required_length_feet: z.coerce.number().finite().min(0).optional(),
    required_length_inches: z.coerce.number().finite().min(0).optional(),
    material_type_id: objectId,
    quality_category_id: objectId,
    printing_mode: z.string().trim().min(1).optional().default('Colour'),
    job_type: z.string().trim().optional(),
    machine_id: objectId,
    material_source_type: z.enum(Object.values(MATERIAL_SOURCE_TYPE)),
    source_roll_id: optionalObjectId,
    source_piece_id: optionalObjectId,
    allow_rotation: z.boolean().optional().default(false),
    rotated: z.boolean().optional().default(false),
    cut_strategy: z.enum(['vertical', 'horizontal']).optional().default('vertical'),
    margin_in: z.coerce.number().finite().min(0).optional(),
    confirmed_remainders: z.array(remainderItemSchema).optional(),
    confirmed_scrap: z.array(scrapItemSchema).optional(),
    pricing_method: z.enum(Object.values(PRICING_METHOD)).optional().default(PRICING_METHOD.PER_SQUARE_FOOT),
    rate: nonNegNumber.optional(),
    running_feet: z.coerce.number().finite().gt(0).optional(),
    total_amount: nonNegNumber.optional(),
    custom_total_amount: nonNegNumber.optional(),
    status: z.enum([PRINTING_STATUS.COMPLETED, PRINTING_STATUS.RESERVED]).optional().default(PRINTING_STATUS.COMPLETED),
    amount_paid: nonNegNumber.optional(),
    payment_method: z.string().trim().optional(),
    initial_payment: z
      .object({
        amount: z.coerce.number().finite().gt(0, PRD_MESSAGES.INVALID_PAYMENT),
        payment_method: z.string().trim().optional().default('Cash'),
        transaction_reference: z.string().trim().optional().default(''),
        notes: z.string().trim().optional().default(''),
      })
      .optional(),
    notes: z.string().trim().optional().default(''),
  })
  .refine(
    (d) => {
      const hasW =
        (d.required_width !== undefined && d.required_width > 0) ||
        (d.required_width_in !== undefined && d.required_width_in > 0) ||
        ((d.required_width_feet || 0) * 12 + (d.required_width_inches || 0) > 0);
      const hasL =
        (d.required_length !== undefined && d.required_length > 0) ||
        (d.required_length_in !== undefined && d.required_length_in > 0) ||
        ((d.required_length_feet || 0) * 12 + (d.required_length_inches || 0) > 0);
      return hasW && hasL;
    },
    { message: PRD_MESSAGES.INVALID_DIMENSIONS }
  )
  .refine(
    (d) => {
      if (d.material_source_type === MATERIAL_SOURCE_TYPE.NEW_ROLL) return Boolean(d.source_roll_id);
      if (d.material_source_type === MATERIAL_SOURCE_TYPE.LEFTOVER_PIECE) return Boolean(d.source_piece_id);
      return false;
    },
    { message: 'Please provide a valid source roll or leftover piece ID.' }
  );

const editPrintingJobSchema = z.object({
  printing_date: z.string().optional(),
  job_description: z.string().trim().optional(),
  measurement_unit: unitEnum.optional(),
  required_width: z.coerce.number().finite().gt(0).optional(),
  required_length: z.coerce.number().finite().gt(0).optional(),
  required_width_in: z.coerce.number().finite().gt(0).optional(),
  required_length_in: z.coerce.number().finite().gt(0).optional(),
  required_width_feet: z.coerce.number().finite().min(0).optional(),
  required_width_inches: z.coerce.number().finite().min(0).optional(),
  required_length_feet: z.coerce.number().finite().min(0).optional(),
  required_length_inches: z.coerce.number().finite().min(0).optional(),
  material_type_id: objectId.optional(),
  quality_category_id: objectId.optional(),
  printing_mode: z.string().trim().min(1).optional(),
  machine_id: objectId.optional(),
  material_source_type: z.enum(Object.values(MATERIAL_SOURCE_TYPE)).optional(),
  source_roll_id: optionalObjectId,
  source_piece_id: optionalObjectId,
  allow_rotation: z.boolean().optional(),
  rotated: z.boolean().optional(),
  cut_strategy: z.enum(['vertical', 'horizontal']).optional(),
  margin_in: z.coerce.number().finite().min(0).optional(),
  confirmed_remainders: z.array(remainderItemSchema).optional(),
  confirmed_scrap: z.array(scrapItemSchema).optional(),
  pricing_method: z.enum(Object.values(PRICING_METHOD)).optional(),
  rate: nonNegNumber.optional(),
  total_amount: nonNegNumber.optional(),
  custom_total_amount: nonNegNumber.optional(),
  status: z.enum([PRINTING_STATUS.COMPLETED, PRINTING_STATUS.RESERVED]).optional(),
  notes: z.string().trim().optional(),
  reason: z.string().trim().optional(),
});

const cancelPrintingJobSchema = z.object({
  reason: z.string().trim().min(1, 'Please provide a reason for cancelling this job.').optional().default('Job cancelled'),
});

module.exports = {
  createPrintingJobSchema,
  editPrintingJobSchema,
  cancelPrintingJobSchema,
};
