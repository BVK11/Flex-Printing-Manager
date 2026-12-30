'use strict';

const { LeftoverPiece, FlexRoll, Machine, MachineMaterialType } = require('../models');
const { LEFTOVER_STATUS, ROLL_STATUS, MACHINE_STATUS, PRD_MESSAGES } = require('../config/constants');
const { Decimal, toDecimal } = require('../utils/decimal');
const { calcAreaSqFt, buildDimensionView } = require('../utils/units');
const AppError = require('../utils/AppError');

/**
 * Determine whether a job rectangle (reqW x reqL) fits inside a container rectangle (availW x availL),
 * respecting allowRotation strictly.
 */
function evaluateFit({ availW, availL, reqW, reqL, allowRotation = false, marginIn = 0 }) {
  const aW = toDecimal(availW);
  const aL = toDecimal(availL);
  const rW = toDecimal(reqW);
  const rL = toDecimal(reqL);
  const m = toDecimal(marginIn);

  const reqWithMarginW = rW.plus(m);
  const reqWithMarginL = rL.plus(m);

  const directFits = aW.gte(reqWithMarginW) && aL.gte(reqWithMarginL);
  const exactDirect = directFits && aW.eq(reqWithMarginW) && aL.eq(reqWithMarginL);

  const rotatedFits = allowRotation && aW.gte(reqWithMarginL) && aL.gte(reqWithMarginW);
  const exactRotated = rotatedFits && aW.eq(reqWithMarginL) && aL.eq(reqWithMarginW);

  if (exactDirect) {
    return { fits: true, rotated: false, match_type: 'exact', rank: 0 };
  }
  if (exactRotated) {
    return { fits: true, rotated: true, match_type: 'exact_rotated', rank: 1 };
  }
  if (directFits) {
    return { fits: true, rotated: false, match_type: 'larger', rank: 2 };
  }
  if (rotatedFits) {
    return { fits: true, rotated: true, match_type: 'larger_rotated', rank: 3 };
  }

  return { fits: false, rotated: false, match_type: 'no_fit', rank: 99 };
}

/**
 * Calculate rectangular leftover strip when cutting a job from a ROLL.
 * NEVER uses area-only subtraction — returns explicit rectangular piece(s).
 *
 * Example (PRD 9.2 / Test 4):
 *   Roll width: 10 ft (120 in), remaining length: 100 ft (1200 in)
 *   Job: 6 ft x 4 ft (72 in x 48 in)
 *   -> Feed length pulled from roll: 4 ft (48 in)
 *   -> Reusable leftover rectangle: 4 ft x 4 ft (48 in x 48 in)
 */
function calculateRollCut({
  rollWidthIn,
  remainingLengthIn,
  reqWidthIn,
  reqLengthIn,
  rotated = false,
  marginIn = 0,
}) {
  const rWidth = toDecimal(rollWidthIn);
  const rRemLen = toDecimal(remainingLengthIn);
  const margin = toDecimal(marginIn);

  const jobW = rotated ? toDecimal(reqLengthIn) : toDecimal(reqWidthIn);
  const jobL = rotated ? toDecimal(reqWidthIn) : toDecimal(reqLengthIn);

  const widthUsed = jobW.plus(margin);
  const feedLengthUsed = jobL.plus(margin);

  if (widthUsed.gt(rWidth)) {
    throw AppError.badRequest(PRD_MESSAGES.SIZE_LARGER_THAN_PIECE, 'WIDTH_EXCEEDS_ROLL', {
      required_width_in: Number(widthUsed.toFixed(4)),
      roll_width_in: Number(rWidth.toFixed(4)),
    });
  }
  if (feedLengthUsed.gt(rRemLen)) {
    throw AppError.badRequest(PRD_MESSAGES.ROLL_INSUFFICIENT_STOCK, 'ROLL_INSUFFICIENT_STOCK', {
      required_feed_length_in: Number(feedLengthUsed.toFixed(4)),
      remaining_length_in: Number(rRemLen.toFixed(4)),
    });
  }

  const remainderWidth = rWidth.minus(widthUsed).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const remainders = [];

  if (remainderWidth.gt(0) && feedLengthUsed.gt(0)) {
    remainders.push({
      width_in: remainderWidth,
      length_in: feedLengthUsed.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
      area_sqft: calcAreaSqFt(remainderWidth, feedLengthUsed),
      position: 'side_strip',
    });
  }

  const newRemainingLength = rRemLen.minus(feedLengthUsed).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    source_type: 'roll',
    rotated,
    orientation: rotated ? 'rotated' : 'standard',
    margin_in: margin.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    printed_width_in: jobW.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    printed_length_in: jobL.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    width_used_in: widthUsed.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    feed_length_in: feedLengthUsed.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    roll_remaining_before_in: rRemLen.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    roll_remaining_after_in: newRemainingLength,
    remainders,
  };
}

/**
 * Calculate rectangular leftover pieces when cutting a job from an existing LEFTOVER PIECE.
 * Uses guillotine rectangular splitting — NEVER area-only subtraction!
 *
 * Example (PRD 9.7 / Test 6):
 *   Available piece: 5 ft x 4 ft (60 in x 48 in)
 *   Job: 4 ft x 4 ft (48 in x 48 in)
 *   -> Remainder: 1 ft x 4 ft (12 in x 48 in)
 */
function calculateLeftoverCut({
  pieceWidthIn,
  pieceLengthIn,
  reqWidthIn,
  reqLengthIn,
  rotated = false,
  cutStrategy = 'vertical',
  marginIn = 0,
}) {
  const pW = toDecimal(pieceWidthIn);
  const pL = toDecimal(pieceLengthIn);
  const margin = toDecimal(marginIn);

  const jobW = rotated ? toDecimal(reqLengthIn) : toDecimal(reqWidthIn);
  const jobL = rotated ? toDecimal(reqWidthIn) : toDecimal(reqLengthIn);

  const usedW = jobW.plus(margin);
  const usedL = jobL.plus(margin);

  if (usedW.gt(pW) || usedL.gt(pL)) {
    throw AppError.badRequest(PRD_MESSAGES.SIZE_LARGER_THAN_PIECE, 'SIZE_LARGER_THAN_PIECE', {
      piece_width_in: Number(pW.toFixed(4)),
      piece_length_in: Number(pL.toFixed(4)),
      required_width_in: Number(usedW.toFixed(4)),
      required_length_in: Number(usedL.toFixed(4)),
    });
  }

  const remW = pW.minus(usedW).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const remL = pL.minus(usedL).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const remainders = [];

  if (remW.gt(0) && remL.eq(0)) {
    remainders.push({
      width_in: remW,
      length_in: pL.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
      area_sqft: calcAreaSqFt(remW, pL),
      position: 'right_strip',
    });
  } else if (remW.eq(0) && remL.gt(0)) {
    remainders.push({
      width_in: pW.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
      length_in: remL,
      area_sqft: calcAreaSqFt(pW, remL),
      position: 'bottom_strip',
    });
  } else if (remW.gt(0) && remL.gt(0)) {
    if (cutStrategy === 'horizontal') {
      // Full-width bottom strip + side strip beside printed area
      remainders.push({
        width_in: pW.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
        length_in: remL,
        area_sqft: calcAreaSqFt(pW, remL),
        position: 'bottom_full_strip',
      });
      remainders.push({
        width_in: remW,
        length_in: usedL.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
        area_sqft: calcAreaSqFt(remW, usedL),
        position: 'right_partial_strip',
      });
    } else {
      // Default 'vertical': full-length side strip + bottom strip under printed area
      remainders.push({
        width_in: remW,
        length_in: pL.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
        area_sqft: calcAreaSqFt(remW, pL),
        position: 'right_full_strip',
      });
      remainders.push({
        width_in: usedW.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
        length_in: remL,
        area_sqft: calcAreaSqFt(usedW, remL),
        position: 'bottom_partial_strip',
      });
    }
  }

  return {
    source_type: 'leftover',
    rotated,
    orientation: rotated ? 'rotated' : 'standard',
    cut_strategy: cutStrategy,
    margin_in: margin.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    printed_width_in: jobW.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    printed_length_in: jobL.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    width_used_in: usedW.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    length_used_in: usedL.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
    remainders,
  };
}

/**
 * Serialize a layout object with pure JSON primitives (no Decimal instances).
 */
function serializeCutLayout(layout) {
  return {
    ...layout,
    margin_in: Number(toDecimal(layout.margin_in).toFixed(4)),
    printed_width_in: Number(toDecimal(layout.printed_width_in).toFixed(4)),
    printed_length_in: Number(toDecimal(layout.printed_length_in).toFixed(4)),
    width_used_in: Number(toDecimal(layout.width_used_in).toFixed(4)),
    ...(layout.feed_length_in !== undefined
      ? { feed_length_in: Number(toDecimal(layout.feed_length_in).toFixed(4)) }
      : {}),
    ...(layout.length_used_in !== undefined
      ? { length_used_in: Number(toDecimal(layout.length_used_in).toFixed(4)) }
      : {}),
    ...(layout.roll_remaining_before_in !== undefined
      ? { roll_remaining_before_in: Number(toDecimal(layout.roll_remaining_before_in).toFixed(4)) }
      : {}),
    ...(layout.roll_remaining_after_in !== undefined
      ? { roll_remaining_after_in: Number(toDecimal(layout.roll_remaining_after_in).toFixed(4)) }
      : {}),
    remainders: (layout.remainders || []).map((r) => ({
      width_in: Number(toDecimal(r.width_in).toFixed(4)),
      length_in: Number(toDecimal(r.length_in).toFixed(4)),
      area_sqft: Number(toDecimal(r.area_sqft).toFixed(4)),
      position: r.position || 'confirmed',
    })),
  };
}

/**
 * Validate employee-confirmed rectangular remainders against source bounding dimensions.
 * Allows manual correction while preventing negative/zero dimensions or impossible total area.
 */
function validateConfirmedRemainders({ confirmedRemainders, sourceAreaSqFt, printedAreaSqFt }) {
  const cleaned = [];
  let sumRemArea = new Decimal(0);
  for (const rem of confirmedRemainders) {
    const w = toDecimal(rem.width_in);
    const l = toDecimal(rem.length_in);
    if (w.lte(0) || l.lte(0)) {
      throw AppError.badRequest(PRD_MESSAGES.INVALID_DIMENSIONS, 'INVALID_DIMENSIONS');
    }
    const area = calcAreaSqFt(w, l);
    sumRemArea = sumRemArea.plus(area);
    cleaned.push({
      width_in: w.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
      length_in: l.toDecimalPlaces(4, Decimal.ROUND_HALF_UP),
      area_sqft: area,
      position: rem.position || 'confirmed',
      storage_location: rem.storage_location || '',
      notes: rem.notes || '',
    });
  }

  // Soft sanity guard: remainders cannot exceed source bounding area minus printed area (+0.05 tolerance)
  if (sourceAreaSqFt !== null && sourceAreaSqFt !== undefined) {
    const maxPossible = toDecimal(sourceAreaSqFt).minus(toDecimal(printedAreaSqFt)).plus(new Decimal('0.05'));
    if (sumRemArea.gt(maxPossible)) {
      throw AppError.badRequest(
        'Confirmed leftover dimensions exceed the available source material.',
        'INVALID_CONFIRMED_REMAINDERS'
      );
    }
  }

  return cleaned;
}

/**
 * Search reusable leftover inventory FIRST, then suggest compatible active new rolls.
 * - Excludes Reserved, Damaged, Scrap, Partially Used, Fully Used, Reversed pieces.
 * - Excludes pieces too small in either dimension.
 * - Considers rotation ONLY when allowRotation === true (and machine permits it).
 */
async function searchLeftoversAndSuggestRolls({
  reqWidthIn,
  reqLengthIn,
  materialTypeId,
  qualityCategoryId,
  allowRotation = false,
  machineId = null,
  preferredUnit = 'feet',
  cutStrategy = 'vertical',
}) {
  let effectiveAllowRotation = Boolean(allowRotation);
  let machine = null;
  let machineSupportsMaterial = true;

  if (machineId) {
    machine = await Machine.findById(machineId).lean();
    if (!machine || machine.status !== MACHINE_STATUS.ACTIVE) {
      throw AppError.badRequest(PRD_MESSAGES.MACHINE_NOT_ACTIVE, 'MACHINE_NOT_ACTIVE');
    }
    const link = await MachineMaterialType.findOne({
      machine_id: machine._id,
      material_type_id: materialTypeId,
    }).lean();
    machineSupportsMaterial = Boolean(link);
    if (!machineSupportsMaterial) {
      throw AppError.badRequest(PRD_MESSAGES.MACHINE_UNSUPPORTED_MATERIAL, 'MACHINE_UNSUPPORTED_MATERIAL');
    }
    if (!machine.allow_rotation) {
      effectiveAllowRotation = false;
    }
  }

  const marginIn = machine ? toDecimal(machine.margin_in || 0) : new Decimal(0);
  const reqArea = calcAreaSqFt(reqWidthIn, reqLengthIn);

  // 1. Search ONLY Available, non-scrap leftover pieces matching material & quality
  const candidates = await LeftoverPiece.find({
    status: LEFTOVER_STATUS.AVAILABLE,
    is_scrap: false,
    material_type_id: materialTypeId,
    quality_category_id: qualityCategoryId,
  })
    .populate('original_roll_id', 'roll_code')
    .populate('material_type_id', 'name')
    .populate('quality_category_id', 'name')
    .lean();

  const matches = [];
  for (const piece of candidates) {
    const pW = toDecimal(piece.width_in);
    const pL = toDecimal(piece.length_in);

    // Check machine max width if machine specified
    const fit = evaluateFit({
      availW: pW,
      availL: pL,
      reqW: reqWidthIn,
      reqL: reqLengthIn,
      allowRotation: effectiveAllowRotation,
      marginIn,
    });

    if (!fit.fits) continue;

    if (machine) {
      const usedW = fit.rotated ? toDecimal(reqLengthIn).plus(marginIn) : toDecimal(reqWidthIn).plus(marginIn);
      if (usedW.gt(toDecimal(machine.maximum_roll_width_in))) continue;
    }

    const pieceArea = calcAreaSqFt(pW, pL);
    const wastedArea = pieceArea.minus(reqArea).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const layoutPreview = serializeCutLayout(
      calculateLeftoverCut({
        pieceWidthIn: pW,
        pieceLengthIn: pL,
        reqWidthIn,
        reqLengthIn,
        rotated: fit.rotated,
        cutStrategy,
        marginIn,
      })
    );

    matches.push({
      id: String(piece._id),
      piece_code: piece.piece_code,
      material_type_id: String(piece.material_type_id._id || piece.material_type_id),
      material_type_name: piece.material_type_id.name || null,
      quality_category_id: String(piece.quality_category_id._id || piece.quality_category_id),
      quality_category_name: piece.quality_category_id.name || null,
      original_roll_id: String(piece.original_roll_id?._id || piece.original_roll_id),
      original_roll_code: piece.original_roll_id?.roll_code || null,
      parent_piece_id: piece.parent_piece_id ? String(piece.parent_piece_id) : null,
      storage_location: piece.storage_location,
      width: buildDimensionView(pW, preferredUnit),
      length: buildDimensionView(pL, preferredUnit),
      area_sqft: Number(pieceArea.toFixed(4)),
      wasted_area_sqft: Number(wastedArea.toFixed(4)),
      match_type: fit.match_type,
      rotated: fit.rotated,
      rank: fit.rank,
      cut_preview: layoutPreview,
    });
  }

  matches.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.wasted_area_sqft - b.wasted_area_sqft;
  });

  // 2. Suggest compatible active NEW ROLLS strictly AFTER leftover matches
  const activeRolls = await FlexRoll.find({
    status: ROLL_STATUS.ACTIVE,
    material_type_id: materialTypeId,
    quality_category_id: qualityCategoryId,
  })
    .populate('material_type_id', 'name')
    .populate('quality_category_id', 'name')
    .populate('assigned_machine_id', 'machine_code machine_name')
    .lean();

  const suggestedRolls = [];
  for (const roll of activeRolls) {
    const rW = toDecimal(roll.width_in);
    const rL = toDecimal(roll.remaining_length_in);

    if (machine && rW.gt(toDecimal(machine.maximum_roll_width_in))) continue;

    const fit = evaluateFit({
      availW: rW,
      availL: rL,
      reqW: reqWidthIn,
      reqL: reqLengthIn,
      allowRotation: effectiveAllowRotation,
      marginIn,
    });
    if (!fit.fits) continue;

    const layoutPreview = serializeCutLayout(
      calculateRollCut({
        rollWidthIn: rW,
        remainingLengthIn: rL,
        reqWidthIn,
        reqLengthIn,
        rotated: fit.rotated,
        marginIn,
      })
    );

    suggestedRolls.push({
      id: String(roll._id),
      roll_code: roll.roll_code,
      roll_name: roll.roll_name,
      material_type_name: roll.material_type_id?.name || null,
      quality_category_name: roll.quality_category_id?.name || null,
      assigned_machine: roll.assigned_machine_id || null,
      width: buildDimensionView(rW, preferredUnit),
      remaining_length: buildDimensionView(rL, preferredUnit),
      purchase_date: roll.purchase_date,
      first_use_date: roll.first_use_date,
      rotated: fit.rotated,
      cut_preview: layoutPreview,
    });
  }

  return {
    requirement: {
      width: buildDimensionView(reqWidthIn, preferredUnit),
      length: buildDimensionView(reqLengthIn, preferredUnit),
      area_sqft: Number(reqArea.toFixed(4)),
      allow_rotation: effectiveAllowRotation,
    },
    source_recommendation: matches.length > 0 ? 'leftover_piece' : suggestedRolls.length > 0 ? 'new_roll' : 'none',
    has_leftover_matches: matches.length > 0,
    message: matches.length > 0 ? null : PRD_MESSAGES.NO_MATCHING_LEFTOVER,
    leftover_matches: matches,
    suggested_rolls: suggestedRolls,
  };
}

module.exports = {
  evaluateFit,
  calculateRollCut,
  calculateLeftoverCut,
  serializeCutLayout,
  validateConfirmedRemainders,
  searchLeftoversAndSuggestRolls,
};
