'use strict';

const { Decimal, toDecimal } = require('./decimal');
const AppError = require('./AppError');
const { PRD_MESSAGES } = require('../config/constants');

const INCHES_PER_FOOT = new Decimal(12);
const SQ_INCHES_PER_SQ_FOOT = new Decimal(144);

/**
 * Convert a measurement to internal canonical unit: inches (Decimal).
 * Accepts:
 *  - unit: 'feet' | 'inches' | 'mixed'
 *  - value (for feet or inches)
 *  - feet, inches (for mixed)
 */
function toInches({ value, unit = 'feet', feet, inches }) {
  const normalizedUnit = String(unit || 'feet').toLowerCase();

  let result;
  if (normalizedUnit === 'mixed') {
    const f = feet !== undefined && feet !== null ? toDecimal(feet) : new Decimal(0);
    const i = inches !== undefined && inches !== null ? toDecimal(inches) : new Decimal(0);
    if (f.isNegative() || i.isNegative()) {
      throw AppError.badRequest(PRD_MESSAGES.INVALID_DIMENSIONS, 'INVALID_DIMENSIONS');
    }
    result = f.times(INCHES_PER_FOOT).plus(i);
  } else if (normalizedUnit === 'feet' || normalizedUnit === 'ft') {
    result = toDecimal(value);
    if (result.isNaN() || result.lte(0)) {
      throw AppError.badRequest(PRD_MESSAGES.INVALID_DIMENSIONS, 'INVALID_DIMENSIONS');
    }
    result = result.times(INCHES_PER_FOOT);
  } else if (normalizedUnit === 'inches' || normalizedUnit === 'in') {
    result = toDecimal(value);
    if (result.isNaN() || result.lte(0)) {
      throw AppError.badRequest(PRD_MESSAGES.INVALID_DIMENSIONS, 'INVALID_DIMENSIONS');
    }
  } else {
    throw AppError.badRequest(`Unsupported measurement unit: ${unit}`, 'INVALID_UNIT');
  }

  if (result.isNaN() || result.lte(0)) {
    throw AppError.badRequest(PRD_MESSAGES.INVALID_DIMENSIONS, 'INVALID_DIMENSIONS');
  }

  return result.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

/**
 * Non-negative version of toInches for margins or optional offsets where 0 is allowed.
 */
function toInchesAllowZero({ value = 0, unit = 'inches', feet, inches }) {
  const normalizedUnit = String(unit || 'inches').toLowerCase();
  let result;
  if (normalizedUnit === 'mixed') {
    const f = feet !== undefined && feet !== null ? toDecimal(feet) : new Decimal(0);
    const i = inches !== undefined && inches !== null ? toDecimal(inches) : new Decimal(0);
    result = f.times(INCHES_PER_FOOT).plus(i);
  } else if (normalizedUnit === 'feet' || normalizedUnit === 'ft') {
    result = toDecimal(value).times(INCHES_PER_FOOT);
  } else if (normalizedUnit === 'inches' || normalizedUnit === 'in') {
    result = toDecimal(value);
  } else {
    throw AppError.badRequest(`Unsupported measurement unit: ${unit}`, 'INVALID_UNIT');
  }

  if (result.isNaN() || result.isNegative()) {
    throw AppError.badRequest(PRD_MESSAGES.INVALID_DIMENSIONS, 'INVALID_DIMENSIONS');
  }
  return result.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

/**
 * Convert inches to feet (Decimal).
 */
function inchesToFeet(inchesVal) {
  return toDecimal(inchesVal).dividedBy(INCHES_PER_FOOT).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

/**
 * Convert feet to inches (Decimal).
 */
function feetToInches(feetVal) {
  return toDecimal(feetVal).times(INCHES_PER_FOOT).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

/**
 * Convert inches to mixed { feet, inches } object.
 */
function inchesToMixed(inchesVal) {
  const total = toDecimal(inchesVal).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const wholeFeet = total.dividedBy(INCHES_PER_FOOT).floor();
  const remInches = total.minus(wholeFeet.times(INCHES_PER_FOOT)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return {
    feet: wholeFeet.toNumber(),
    inches: remInches.toNumber(),
  };
}

/**
 * Format an inch measurement into human-readable display string.
 */
function formatDimension(inchesVal, unit = 'feet') {
  const totalIn = toDecimal(inchesVal);
  const normalizedUnit = String(unit || 'feet').toLowerCase();
  if (normalizedUnit === 'inches' || normalizedUnit === 'in') {
    return `${totalIn.toDecimalPlaces(2).toString()} in`;
  }
  if (normalizedUnit === 'mixed') {
    const { feet, inches } = inchesToMixed(totalIn);
    if (inches === 0) return `${feet} ft`;
    if (feet === 0) return `${inches} in`;
    return `${feet} ft ${inches} in`;
  }
  const ft = inchesToFeet(totalIn);
  return `${ft.toDecimalPlaces(2).toString()} ft`;
}

/**
 * Build a convenient multi-unit display object for API responses.
 */
function buildDimensionView(inchesVal, preferredUnit = 'feet') {
  const d = toDecimal(inchesVal).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return {
    inches: Number(d.toFixed(4)),
    feet: Number(inchesToFeet(d).toFixed(4)),
    mixed: inchesToMixed(d),
    formatted: formatDimension(d, preferredUnit),
  };
}

/**
 * Compute area in square feet from width and length in inches.
 */
function calcAreaSqFt(widthIn, lengthIn) {
  return toDecimal(widthIn)
    .times(toDecimal(lengthIn))
    .dividedBy(SQ_INCHES_PER_SQ_FOOT)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

/**
 * Parse a dimension input object from request payload.
 * Supports:
 *   - { width: 6, length: 4, measurement_unit: 'feet' }
 *   - { width_feet: 6, width_inches: 6, length_feet: 4, length_inches: 0, measurement_unit: 'mixed' }
 *   - Direct *_in fields: { width_in: 72, length_in: 48 }
 */
function parseDimensionPair(input, widthKey = 'width', lengthKey = 'length') {
  const unit = input.measurement_unit || input.display_unit || 'feet';

  let widthIn;
  if (input[`${widthKey}_in`] !== undefined && input.measurement_unit === undefined && input[`${widthKey}_feet`] === undefined) {
    widthIn = toInches({ value: input[`${widthKey}_in`], unit: 'inches' });
  } else if (unit === 'mixed' || input[`${widthKey}_feet`] !== undefined || input[`${widthKey}_inches`] !== undefined) {
    widthIn = toInches({
      unit: 'mixed',
      feet: input[`${widthKey}_feet`] ?? (typeof input[widthKey] === 'object' ? input[widthKey]?.feet : 0),
      inches: input[`${widthKey}_inches`] ?? (typeof input[widthKey] === 'object' ? input[widthKey]?.inches : 0),
    });
  } else {
    widthIn = toInches({ value: input[widthKey], unit });
  }

  let lengthIn;
  if (input[`${lengthKey}_in`] !== undefined && input.measurement_unit === undefined && input[`${lengthKey}_feet`] === undefined) {
    lengthIn = toInches({ value: input[`${lengthKey}_in`], unit: 'inches' });
  } else if (unit === 'mixed' || input[`${lengthKey}_feet`] !== undefined || input[`${lengthKey}_inches`] !== undefined) {
    lengthIn = toInches({
      unit: 'mixed',
      feet: input[`${lengthKey}_feet`] ?? (typeof input[lengthKey] === 'object' ? input[lengthKey]?.feet : 0),
      inches: input[`${lengthKey}_inches`] ?? (typeof input[lengthKey] === 'object' ? input[lengthKey]?.inches : 0),
    });
  } else {
    lengthIn = toInches({ value: input[lengthKey], unit });
  }

  return { widthIn, lengthIn, unit };
}

module.exports = {
  INCHES_PER_FOOT,
  SQ_INCHES_PER_SQ_FOOT,
  toInches,
  toInchesAllowZero,
  inchesToFeet,
  feetToInches,
  inchesToMixed,
  formatDimension,
  buildDimensionView,
  calcAreaSqFt,
  parseDimensionPair,
};
