'use strict';

const { Machine, MachineMaterialType, FlexMaterialType, QualityCategory } = require('../models');
const { MACHINE_STATUS, PRD_MESSAGES } = require('../config/constants');
const { toDecimal } = require('../utils/decimal');
const AppError = require('../utils/AppError');

/**
 * Validate material type and quality category exist, are active (unless skipped for historical edits),
 * and are compatible with each other.
 */
async function validateMaterialAndQuality(
  { materialTypeId, qualityCategoryId, allowInactive = false },
  session = null
) {
  const matQuery = FlexMaterialType.findById(materialTypeId);
  const qualQuery = QualityCategory.findById(qualityCategoryId);
  if (session) {
    matQuery.session(session);
    qualQuery.session(session);
  }
  const [material, quality] = await Promise.all([matQuery.lean(), qualQuery.lean()]);

  if (!material) {
    throw AppError.notFound('Material type not found.', 'MATERIAL_NOT_FOUND');
  }
  if (!quality) {
    throw AppError.notFound('Quality category not found.', 'QUALITY_NOT_FOUND');
  }
  if (!allowInactive && !material.active) {
    throw AppError.badRequest('Selected material type is inactive.', 'MATERIAL_INACTIVE');
  }
  if (!allowInactive && !quality.active) {
    throw AppError.badRequest('Selected quality category is inactive.', 'QUALITY_INACTIVE');
  }
  // Ensure material's default quality category matches when explicitly paired
  if (String(material.quality_category_id) !== String(quality._id)) {
    throw AppError.badRequest(PRD_MESSAGES.MATERIAL_MISMATCH, 'MATERIAL_QUALITY_MISMATCH');
  }

  return { material, quality };
}

/**
 * Validate machine exists, is Active, supports the material type, and supports the required width.
 */
async function validateMachineCompatibility(
  { machineId, materialTypeId, requiredWidthIn },
  session = null
) {
  const machineQuery = Machine.findById(machineId);
  if (session) machineQuery.session(session);
  const machine = await machineQuery.lean();

  if (!machine) {
    throw AppError.notFound('Machine not found.', 'MACHINE_NOT_FOUND');
  }
  if (machine.status !== MACHINE_STATUS.ACTIVE) {
    throw AppError.badRequest(PRD_MESSAGES.MACHINE_NOT_ACTIVE, 'MACHINE_NOT_ACTIVE');
  }

  const matLinkQuery = MachineMaterialType.findOne({
    machine_id: machine._id,
    material_type_id: materialTypeId,
  });
  if (session) matLinkQuery.session(session);
  const matLink = await matLinkQuery.lean();

  if (!matLink) {
    throw AppError.badRequest(PRD_MESSAGES.MACHINE_UNSUPPORTED_MATERIAL, 'MACHINE_UNSUPPORTED_MATERIAL');
  }

  const maxWidth = toDecimal(machine.maximum_roll_width_in);
  const widthToCheck = toDecimal(requiredWidthIn);
  if (widthToCheck.gt(maxWidth)) {
    throw AppError.badRequest(PRD_MESSAGES.MACHINE_UNSUPPORTED_WIDTH, 'MACHINE_UNSUPPORTED_WIDTH', {
      required_width_in: Number(widthToCheck.toFixed(4)),
      maximum_roll_width_in: Number(maxWidth.toFixed(4)),
    });
  }

  return machine;
}

/**
 * Check if a machine supports a given material type and width without throwing.
 */
async function checkMachineSupports(machineId, materialTypeId, widthIn) {
  const machine = await Machine.findById(machineId).lean();
  if (!machine || machine.status !== MACHINE_STATUS.ACTIVE) return false;
  const link = await MachineMaterialType.findOne({
    machine_id: machine._id,
    material_type_id: materialTypeId,
  }).lean();
  if (!link) return false;
  return toDecimal(widthIn).lte(toDecimal(machine.maximum_roll_width_in));
}

module.exports = {
  validateMaterialAndQuality,
  validateMachineCompatibility,
  checkMachineSupports,
};
