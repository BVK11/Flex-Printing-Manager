'use strict';

const { PricingRule } = require('../models');
const { PRICING_METHOD, PRD_MESSAGES } = require('../config/constants');
const { Decimal, toDecimal } = require('../utils/decimal');
const { calcAreaSqFt, inchesToFeet } = require('../utils/units');
const AppError = require('../utils/AppError');

/**
 * Find the most specific active pricing rule matching the job criteria at effectiveDate.
 * Specificity score:
 *   +8 machine_id exact match
 *   +4 printing_mode exact match
 *   +2 job_type exact match
 * Ties broken by most recent effective_from.
 */
async function resolvePricingRule(
  {
    materialTypeId,
    qualityCategoryId,
    machineId = null,
    printingMode = null,
    jobType = null,
    pricingMethod = null,
    effectiveDate = new Date(),
  },
  session = null
) {
  const filter = {
    material_type_id: materialTypeId,
    quality_category_id: qualityCategoryId,
    active: true,
    effective_from: { $lte: effectiveDate },
    $or: [{ effective_to: null }, { effective_to: { $gte: effectiveDate } }],
  };
  if (pricingMethod) {
    filter.pricing_method = pricingMethod;
  }

  const query = PricingRule.find(filter).sort({ effective_from: -1, created_at: -1 });
  if (session) query.session(session);
  const rules = await query.lean();

  let bestRule = null;
  let bestScore = -1;

  for (const rule of rules) {
    if (rule.machine_id && String(rule.machine_id) !== String(machineId)) continue;
    if (rule.printing_mode && String(rule.printing_mode).toLowerCase() !== String(printingMode || '').toLowerCase()) continue;
    if (rule.job_type && String(rule.job_type).toLowerCase() !== String(jobType || '').toLowerCase()) continue;

    let score = 0;
    if (rule.machine_id) score += 8;
    if (rule.printing_mode) score += 4;
    if (rule.job_type) score += 2;

    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  return bestRule;
}

/**
 * Calculate total area (sq ft), running feet, frozen rate snapshot, and total INR amount (Decimal-safe).
 */
function calculateJobPrice({
  pricingMethod,
  rate,
  widthIn,
  lengthIn,
  runningFeetOverride = null,
  customTotalAmount = null,
}) {
  const totalAreaSqFt = calcAreaSqFt(widthIn, lengthIn);
  const runningFeet =
    runningFeetOverride !== null && runningFeetOverride !== undefined
      ? toDecimal(runningFeetOverride).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      : inchesToFeet(lengthIn);

  const decRate = toDecimal(rate);
  if (decRate.isNegative()) {
    throw AppError.badRequest(PRD_MESSAGES.INVALID_PRICE, 'INVALID_PRICE');
  }

  let totalAmount;
  if (pricingMethod === PRICING_METHOD.PER_SQUARE_FOOT) {
    totalAmount = totalAreaSqFt.times(decRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else if (pricingMethod === PRICING_METHOD.PER_RUNNING_FOOT) {
    totalAmount = runningFeet.times(decRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else if (pricingMethod === PRICING_METHOD.FIXED) {
    totalAmount = decRate.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else if (pricingMethod === PRICING_METHOD.CUSTOM) {
    const customAmt = customTotalAmount !== null && customTotalAmount !== undefined ? toDecimal(customTotalAmount) : decRate;
    if (customAmt.isNegative()) {
      throw AppError.badRequest(PRD_MESSAGES.INVALID_PRICE, 'INVALID_PRICE');
    }
    totalAmount = customAmt.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else {
    throw AppError.badRequest(`Unsupported pricing method: ${pricingMethod}`, 'INVALID_PRICING_METHOD');
  }

  return {
    pricing_method: pricingMethod,
    rate_snapshot: decRate.toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    total_area_sqft: totalAreaSqFt,
    running_feet: runningFeet,
    total_amount: totalAmount,
  };
}

module.exports = { resolvePricingRule, calculateJobPrice };
