'use strict';

const { z } = require('zod');
const { objectId, optionalObjectId, unitEnum } = require('./common');
const { LEFTOVER_STATUS, PRD_MESSAGES } = require('../config/constants');

const searchLeftoverSchema = z
  .object({
    material_type_id: objectId,
    quality_category_id: objectId,
    measurement_unit: unitEnum.optional().default('feet'),
    required_width: z.coerce.number().finite().optional(),
    required_length: z.coerce.number().finite().optional(),
    required_width_in: z.coerce.number().finite().optional(),
    required_length_in: z.coerce.number().finite().optional(),
    required_width_feet: z.coerce.number().finite().min(0).optional(),
    required_width_inches: z.coerce.number().finite().min(0).optional(),
    required_length_feet: z.coerce.number().finite().min(0).optional(),
    required_length_inches: z.coerce.number().finite().min(0).optional(),
    allow_rotation: z.union([z.boolean(), z.string()]).optional().default(false),
    machine_id: optionalObjectId,
    cut_strategy: z.enum(['vertical', 'horizontal']).optional().default('vertical'),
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
  );

const createLeftoverSchema = z.object({
  original_roll_id: objectId,
  source_printing_record_id: optionalObjectId,
  parent_piece_id: optionalObjectId,
  material_type_id: optionalObjectId,
  quality_category_id: optionalObjectId,
  measurement_unit: unitEnum.optional().default('feet'),
  width: z.coerce.number().finite().optional(),
  length: z.coerce.number().finite().optional(),
  width_in: z.coerce.number().finite().optional(),
  length_in: z.coerce.number().finite().optional(),
  width_feet: z.coerce.number().finite().min(0).optional(),
  width_inches: z.coerce.number().finite().min(0).optional(),
  length_feet: z.coerce.number().finite().min(0).optional(),
  length_inches: z.coerce.number().finite().min(0).optional(),
  status: z.enum(Object.values(LEFTOVER_STATUS)).optional().default(LEFTOVER_STATUS.AVAILABLE),
  scrap_reason: z.string().trim().optional(),
  storage_location: z.string().trim().optional().default(''),
  created_date: z.string().optional(),
  notes: z.string().trim().optional().default(''),
});

const reserveLeftoverSchema = z.object({
  printing_record_id: optionalObjectId,
  reason: z.string().trim().optional().default(''),
});

const updateLeftoverSchema = z.object({
  measurement_unit: unitEnum.optional(),
  width: z.coerce.number().finite().gt(0).optional(),
  length: z.coerce.number().finite().gt(0).optional(),
  width_in: z.coerce.number().finite().gt(0).optional(),
  length_in: z.coerce.number().finite().gt(0).optional(),
  storage_location: z.string().trim().optional(),
  status: z.enum(Object.values(LEFTOVER_STATUS)).optional(),
  notes: z.string().trim().optional(),
  reason: z.string().trim().optional(),
});

const scrapLeftoverSchema = z.object({
  status: z.enum([LEFTOVER_STATUS.SCRAP, LEFTOVER_STATUS.DAMAGED]).optional().default(LEFTOVER_STATUS.SCRAP),
  reason: z.string().trim().min(1, PRD_MESSAGES.ADJUSTMENT_REASON_REQUIRED),
});

const standaloneScrapSchema = z.object({
  source_roll_id: optionalObjectId,
  source_piece_id: optionalObjectId,
  related_printing_record_id: optionalObjectId,
  measurement_unit: unitEnum.optional().default('feet'),
  width: z.coerce.number().finite().optional(),
  length: z.coerce.number().finite().optional(),
  width_in: z.coerce.number().finite().optional(),
  length_in: z.coerce.number().finite().optional(),
  reason: z.string().trim().min(1, PRD_MESSAGES.ADJUSTMENT_REASON_REQUIRED),
});

module.exports = {
  searchLeftoverSchema,
  createLeftoverSchema,
  reserveLeftoverSchema,
  updateLeftoverSchema,
  scrapLeftoverSchema,
  standaloneScrapSchema,
};
