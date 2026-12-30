/**
 * Canonical unit helpers matching backend/src/utils/units.js (internal unit = inches).
 */
export const INCHES_PER_FOOT = 12;
export const SQ_INCHES_PER_SQ_FOOT = 144;

export function roundTo(num, decimals = 4) {
  const factor = 10 ** decimals;
  return Math.round((Number(num) + Number.EPSILON) * factor) / factor;
}

export function toInches({ value = 0, unit = 'feet', feet = 0, inches = 0 }) {
  const u = String(unit || 'feet').toLowerCase();
  if (u === 'mixed') {
    return roundTo(Number(feet || 0) * INCHES_PER_FOOT + Number(inches || 0), 4);
  }
  if (u === 'inches' || u === 'in') {
    return roundTo(Number(value || 0), 4);
  }
  return roundTo(Number(value || 0) * INCHES_PER_FOOT, 4);
}

export function inchesToFeet(inchesVal) {
  return roundTo(Number(inchesVal || 0) / INCHES_PER_FOOT, 4);
}

export function inchesToMixed(inchesVal) {
  const total = Math.max(0, Number(inchesVal || 0));
  const feet = Math.floor(total / INCHES_PER_FOOT);
  const inches = roundTo(total - feet * INCHES_PER_FOOT, 2);
  return { feet, inches };
}

export function formatInches(inchesVal, unit = 'feet') {
  const val = Number(inchesVal || 0);
  if (!Number.isFinite(val)) return '—';
  const u = String(unit || 'feet').toLowerCase();
  if (u === 'inches' || u === 'in') {
    return `${roundTo(val, 2)} in`;
  }
  if (u === 'mixed') {
    const { feet, inches } = inchesToMixed(val);
    if (inches === 0) return `${feet} ft`;
    if (feet === 0) return `${inches} in`;
    return `${feet} ft ${inches} in`;
  }
  return `${roundTo(inchesToFeet(val), 2)} ft`;
}

export function formatDimPair(widthIn, lengthIn, unit = 'feet') {
  return `${formatInches(widthIn, unit)} × ${formatInches(lengthIn, unit)}`;
}

export function calcAreaSqFt(widthIn, lengthIn) {
  return roundTo((Number(widthIn || 0) * Number(lengthIn || 0)) / SQ_INCHES_PER_SQ_FOOT, 4);
}

/**
 * Preview rectangular remainders for a roll cut or leftover cut.
 * Mirrors backend cuttingService.js (never area-only subtraction).
 */
export function buildDimensionPayload(prefix, dim) {
  const unit = dim.unit || 'feet';
  if (unit === 'mixed') {
    return {
      [`${prefix}_feet`]: Number(dim.feet || 0),
      [`${prefix}_inches`]: Number(dim.inches || 0),
    };
  }
  if (unit === 'inches') {
    return { [`${prefix}_in`]: Number(dim.value || 0) };
  }
  return { [prefix]: Number(dim.value || 0) };
}
