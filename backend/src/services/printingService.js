'use strict';

const {
  PrintingRecord,
  FlexRoll,
  LeftoverPiece,
  Customer,
  Payment,
  MaterialTransaction,
} = require('../models');
const {
  MATERIAL_SOURCE_TYPE,
  PRINTING_STATUS,
  ROLL_STATUS,
  LEFTOVER_STATUS,
  TRANSACTION_SOURCE_TYPE,
  TRANSACTION_TYPE,
  PAYMENT_RECORD_STATUS,
  PRICING_METHOD,
  PERMISSIONS,
  PRD_MESSAGES,
} = require('../config/constants');
const { Decimal, toDecimal, toInches128, toMoney128, toDecimal128 } = require('../utils/decimal');
const { parseDimensionPair, calcAreaSqFt, buildDimensionView } = require('../utils/units');
const { nextPrintingCode, nextLeftoverCode } = require('../utils/codeGenerator');
const { withTransaction } = require('../utils/transaction');
const { parsePagination, buildPaginatedResult } = require('../utils/pagination');
const { logActivity, logMaterialTransaction } = require('./auditService');
const { validateMaterialAndQuality, validateMachineCompatibility } = require('./compatibilityService');
const { resolvePricingRule, calculateJobPrice } = require('./pricingService');
const {
  calculateRollCut,
  calculateLeftoverCut,
  serializeCutLayout,
  validateConfirmedRemainders,
} = require('./cuttingService');
const { computePaymentSummary } = require('./paymentService');
const { formatLeftover } = require('./leftoverService');
const AppError = require('../utils/AppError');

function formatPrintingRecord(doc) {
  const r = doc.toJSON ? doc.toJSON() : { ...doc };
  const unit = r.measurement_unit || 'feet';
  const reqW = toDecimal(r.required_width_in);
  const reqL = toDecimal(r.required_length_in);
  return {
    ...r,
    id: String(r._id || r.id),
    required_width_in: Number(reqW.toFixed(4)),
    required_length_in: Number(reqL.toFixed(4)),
    total_area_sqft: Number(toDecimal(r.total_area_sqft).toFixed(4)),
    running_feet: Number(toDecimal(r.running_feet).toFixed(4)),
    rate_snapshot: Number(toDecimal(r.rate_snapshot).toFixed(2)),
    total_amount: Number(toDecimal(r.total_amount).toFixed(2)),
    amount_paid: Number(toDecimal(r.amount_paid).toFixed(2)),
    pending_amount: Number(toDecimal(r.pending_amount).toFixed(2)),
    display: {
      required_width: buildDimensionView(reqW, unit),
      required_length: buildDimensionView(reqL, unit),
    },
  };
}

/**
 * Helper to resolve and freeze pricing for a job.
 */
async function resolveJobPricing({ payload, widthIn, lengthIn, userPermissions, existingRecord = null }, session) {
  const canOverridePrice = userPermissions.has(PERMISSIONS.PRINTING_OVERRIDE_PRICE) || userPermissions.has(PERMISSIONS.PRICING_MANAGE);

  const method = payload.pricing_method || existingRecord?.pricing_method || PRICING_METHOD.PER_SQUARE_FOOT;

  // Custom pricing or explicit rate override requires permission
  if (method === PRICING_METHOD.CUSTOM && !canOverridePrice) {
    throw AppError.forbidden(PRD_MESSAGES.FORBIDDEN, 'FORBIDDEN');
  }
  if (payload.rate !== undefined && !canOverridePrice) {
    throw AppError.forbidden(PRD_MESSAGES.FORBIDDEN, 'FORBIDDEN');
  }

  let rule = null;
  let rateToUse;

  if (payload.rate !== undefined && canOverridePrice) {
    rateToUse = toDecimal(payload.rate);
  } else if (method === PRICING_METHOD.CUSTOM) {
    rateToUse = toDecimal(payload.custom_total_amount ?? payload.total_amount ?? existingRecord?.total_amount ?? 0);
  } else {
    rule = await resolvePricingRule(
      {
        materialTypeId: payload.material_type_id,
        qualityCategoryId: payload.quality_category_id,
        machineId: payload.machine_id,
        printingMode: payload.printing_mode || 'Colour',
        jobType: payload.job_type || null,
        pricingMethod: method,
        effectiveDate: payload.printing_date ? new Date(payload.printing_date) : new Date(),
      },
      session
    );

    if (rule) {
      rateToUse = toDecimal(rule.rate);
    } else if (existingRecord && existingRecord.pricing_method === method) {
      // Preserve historical rate snapshot when editing unrelated fields
      rateToUse = toDecimal(existingRecord.rate_snapshot);
    } else {
      throw AppError.badRequest(
        `No active pricing rule found for method "${method}" and selected material/quality.`,
        'PRICING_RULE_NOT_FOUND'
      );
    }
  }

  const priceCalc = calculateJobPrice({
    pricingMethod: method,
    rate: rateToUse,
    widthIn,
    lengthIn,
    runningFeetOverride: payload.running_feet,
    customTotalAmount:
      payload.total_amount !== undefined && canOverridePrice ? payload.total_amount : payload.custom_total_amount,
  });

  // Allow explicit total_amount override only when authorized
  if (payload.total_amount !== undefined && canOverridePrice && method !== PRICING_METHOD.CUSTOM) {
    const overrideAmt = toDecimal(payload.total_amount);
    if (overrideAmt.isNegative()) throw AppError.badRequest(PRD_MESSAGES.INVALID_PRICE, 'INVALID_PRICE');
    priceCalc.total_amount = overrideAmt.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  return { ...priceCalc, pricing_rule_id: rule ? rule._id : existingRecord?.pricing_rule_id || null };
}

/**
 * Helper to apply stock consumption, leftover creation, and scrap recording inside an active session.
 */
async function applyMaterialConsumption(
  {
    recordId,
    printingCode,
    payload,
    widthIn,
    lengthIn,
    unit,
    material,
    quality,
    machine,
    printingDate,
    isReservationOnly,
    userId,
    userPermissions,
    preGeneratedLeftoverCodes = [],
    allowReservedByRecordId = null,
  },
  session
) {
  const allowRotation =
    payload.allow_rotation !== undefined ? Boolean(payload.allow_rotation) && machine.allow_rotation : false;
  const marginIn = toDecimal(payload.margin_in ?? machine.margin_in ?? 0);
  const rotated = Boolean(payload.rotated && allowRotation);
  const printedAreaSqFt = calcAreaSqFt(widthIn, lengthIn);
  const createdLeftoverIds = [];
  const scrapEntries = [];

  let sourceRoll = null;
  let sourcePiece = null;
  let layoutObj = {};

  if (payload.material_source_type === MATERIAL_SOURCE_TYPE.NEW_ROLL) {
    if (isReservationOnly) {
      throw AppError.badRequest(
        'Reservation-only mode is supported for leftover pieces.',
        'INVALID_RESERVATION_SOURCE'
      );
    }

    const rollExisting = await FlexRoll.findById(payload.source_roll_id).session(session).lean();
    if (!rollExisting) {
      throw AppError.notFound('Selected flex roll not found.', 'ROLL_NOT_FOUND');
    }
    if (rollExisting.status !== ROLL_STATUS.ACTIVE) {
      throw AppError.badRequest('Selected roll is not active and cannot be used.', 'ROLL_NOT_ACTIVE');
    }

    const canOverrideMaterial = userPermissions.has(PERMISSIONS.PRINTING_OVERRIDE_MATERIAL);
    if (
      !canOverrideMaterial &&
      (String(rollExisting.material_type_id) !== String(material._id) ||
        String(rollExisting.quality_category_id) !== String(quality._id))
    ) {
      throw AppError.badRequest(PRD_MESSAGES.MATERIAL_MISMATCH, 'MATERIAL_MISMATCH');
    }

    // Machine width check against the roll's width
    const rollWidthIn = toDecimal(rollExisting.width_in);
    if (rollWidthIn.gt(toDecimal(machine.maximum_roll_width_in))) {
      throw AppError.badRequest(PRD_MESSAGES.MACHINE_UNSUPPORTED_WIDTH, 'MACHINE_UNSUPPORTED_WIDTH');
    }

    const rollCut = calculateRollCut({
      rollWidthIn,
      remainingLengthIn: toDecimal(rollExisting.remaining_length_in),
      reqWidthIn: widthIn,
      reqLengthIn: lengthIn,
      rotated,
      marginIn,
    });

    const feedLen128 = toInches128(rollCut.feed_length_in);
    const widthNeeded128 = toInches128(rollCut.width_used_in);

    // ATOMIC conditional stock update inside MongoDB transaction — guarantees remaining_length_in >= 0
    const updatedRoll = await FlexRoll.findOneAndUpdate(
      {
        _id: rollExisting._id,
        status: ROLL_STATUS.ACTIVE,
        width_in: { $gte: widthNeeded128 },
        remaining_length_in: { $gte: feedLen128 },
      },
      [
        {
          $set: {
            remaining_length_in: { $subtract: ['$remaining_length_in', feedLen128] },
            first_use_date: { $ifNull: ['$first_use_date', printingDate] },
          },
        },
        {
          $set: {
            status: {
              $cond: [{ $lte: ['$remaining_length_in', 0] }, ROLL_STATUS.COMPLETED, '$status'],
            },
            completion_date: {
              $cond: [
                { $lte: ['$remaining_length_in', 0] },
                { $ifNull: ['$completion_date', printingDate] },
                '$completion_date',
              ],
            },
          },
        },
      ],
      { new: true, session }
    );

    if (!updatedRoll) {
      throw AppError.conflict(PRD_MESSAGES.ROLL_INSUFFICIENT_STOCK, 'ROLL_INSUFFICIENT_STOCK');
    }

    sourceRoll = updatedRoll;

    // Determine remainders (employee confirmed or auto-calculated rectangular strips)
    const remaindersToCreate = Array.isArray(payload.confirmed_remainders)
      ? validateConfirmedRemainders({
          confirmedRemainders: payload.confirmed_remainders.map((rem) => {
            if (rem.width_in !== undefined && rem.length_in !== undefined) return rem;
            const parsed = parseDimensionPair({ ...rem, measurement_unit: rem.measurement_unit || unit });
            return { ...rem, width_in: parsed.widthIn, length_in: parsed.lengthIn };
          }),
          sourceAreaSqFt: calcAreaSqFt(rollWidthIn, rollCut.feed_length_in),
          printedAreaSqFt,
        })
      : rollCut.remainders;

    layoutObj = serializeCutLayout({ ...rollCut, remainders: remaindersToCreate });

    // Record roll usage transaction
    await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.ROLL,
        sourceRollId: updatedRoll._id,
        transactionType: TRANSACTION_TYPE.PRINTING_USAGE,
        quantityOrDimensions: {
          width_in: Number(rollCut.width_used_in.toFixed(4)),
          length_in: Number(rollCut.feed_length_in.toFixed(4)),
          delta_length_in: -Number(rollCut.feed_length_in.toFixed(4)),
          roll_remaining_before_in: Number(rollCut.roll_remaining_before_in.toFixed(4)),
          roll_remaining_after_in: Number(toDecimal(updatedRoll.remaining_length_in).toFixed(4)),
          area_sqft: Number(printedAreaSqFt.toFixed(4)),
          rotated,
        },
        relatedPrintingRecordId: recordId,
        reason: `Used for printing job ${printingCode}`,
        createdBy: userId,
      },
      session
    );

    // Create reusable leftover pieces with full lineage
    for (let i = 0; i < remaindersToCreate.length; i += 1) {
      const rem = remaindersToCreate[i];
      const pieceCode = preGeneratedLeftoverCodes[i] || (await nextLeftoverCode());
      const [piece] = await LeftoverPiece.create(
        [
          {
            piece_code: pieceCode,
            original_roll_id: updatedRoll._id,
            source_printing_record_id: recordId,
            parent_piece_id: null,
            material_type_id: updatedRoll.material_type_id,
            quality_category_id: updatedRoll.quality_category_id,
            width_in: toInches128(rem.width_in),
            length_in: toInches128(rem.length_in),
            area_sqft: toDecimal128(rem.area_sqft, 4),
            measurement_unit: unit,
            status: LEFTOVER_STATUS.AVAILABLE,
            is_scrap: false,
            storage_location: rem.storage_location || '',
            created_date: printingDate,
            notes: rem.notes || `Created from ${updatedRoll.roll_code} by ${printingCode}`,
          },
        ],
        { session }
      );
      createdLeftoverIds.push(piece._id);

      await logMaterialTransaction(
        {
          materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
          sourceRollId: updatedRoll._id,
          sourcePieceId: piece._id,
          transactionType: TRANSACTION_TYPE.LEFTOVER_CREATED,
          quantityOrDimensions: {
            width_in: Number(toDecimal(rem.width_in).toFixed(4)),
            length_in: Number(toDecimal(rem.length_in).toFixed(4)),
            area_sqft: Number(toDecimal(rem.area_sqft).toFixed(4)),
          },
          relatedPrintingRecordId: recordId,
          relatedPieceId: piece._id,
          reason: `Leftover created from ${updatedRoll.roll_code} during ${printingCode}`,
          createdBy: userId,
        },
        session
      );
    }
  } else if (payload.material_source_type === MATERIAL_SOURCE_TYPE.LEFTOVER_PIECE) {
    const pieceExisting = await LeftoverPiece.findById(payload.source_piece_id).session(session).lean();
    if (!pieceExisting) {
      throw AppError.notFound('Selected leftover piece not found.', 'LEFTOVER_NOT_FOUND');
    }

    const canOverrideMaterial = userPermissions.has(PERMISSIONS.PRINTING_OVERRIDE_MATERIAL);
    if (
      !canOverrideMaterial &&
      (String(pieceExisting.material_type_id) !== String(material._id) ||
        String(pieceExisting.quality_category_id) !== String(quality._id))
    ) {
      throw AppError.badRequest(PRD_MESSAGES.MATERIAL_MISMATCH, 'MATERIAL_MISMATCH');
    }

    const isAllowedReserved =
      allowReservedByRecordId &&
      pieceExisting.status === LEFTOVER_STATUS.RESERVED &&
      String(pieceExisting.reserved_for_printing_record_id) === String(allowReservedByRecordId);

    if (pieceExisting.is_scrap || pieceExisting.status === LEFTOVER_STATUS.SCRAP || pieceExisting.status === LEFTOVER_STATUS.DAMAGED) {
      throw AppError.badRequest(PRD_MESSAGES.PIECE_UNAVAILABLE, 'PIECE_UNAVAILABLE');
    }
    if (pieceExisting.status === LEFTOVER_STATUS.RESERVED && !isAllowedReserved) {
      throw AppError.conflict(PRD_MESSAGES.PIECE_ALREADY_RESERVED, 'PIECE_ALREADY_RESERVED');
    }
    if (pieceExisting.status !== LEFTOVER_STATUS.AVAILABLE && !isAllowedReserved) {
      throw AppError.conflict(PRD_MESSAGES.PIECE_UNAVAILABLE, 'PIECE_UNAVAILABLE');
    }

    const pW = toDecimal(pieceExisting.width_in);
    const pL = toDecimal(pieceExisting.length_in);

    // Check fit & calculate rectangular remainders
    const pieceCut = calculateLeftoverCut({
      pieceWidthIn: pW,
      pieceLengthIn: pL,
      reqWidthIn: widthIn,
      reqLengthIn: lengthIn,
      rotated,
      cutStrategy: payload.cut_strategy || 'vertical',
      marginIn,
    });

    if (pieceCut.width_used_in.gt(toDecimal(machine.maximum_roll_width_in))) {
      throw AppError.badRequest(PRD_MESSAGES.MACHINE_UNSUPPORTED_WIDTH, 'MACHINE_UNSUPPORTED_WIDTH');
    }

    const remaindersToCreate = isReservationOnly
      ? []
      : Array.isArray(payload.confirmed_remainders)
      ? validateConfirmedRemainders({
          confirmedRemainders: payload.confirmed_remainders.map((rem) => {
            if (rem.width_in !== undefined && rem.length_in !== undefined) return rem;
            const parsed = parseDimensionPair({ ...rem, measurement_unit: rem.measurement_unit || unit });
            return { ...rem, width_in: parsed.widthIn, length_in: parsed.lengthIn };
          }),
          sourceAreaSqFt: calcAreaSqFt(pW, pL),
          printedAreaSqFt,
        })
      : pieceCut.remainders;

    const targetStatus = isReservationOnly
      ? LEFTOVER_STATUS.RESERVED
      : remaindersToCreate.length > 0
      ? LEFTOVER_STATUS.PARTIALLY_USED
      : LEFTOVER_STATUS.FULLY_USED;

    // ATOMIC conditional update — prevents double reservation / double consumption under concurrency!
    const statusFilter = isAllowedReserved
      ? { _id: pieceExisting._id, status: LEFTOVER_STATUS.RESERVED, reserved_for_printing_record_id: allowReservedByRecordId }
      : { _id: pieceExisting._id, status: LEFTOVER_STATUS.AVAILABLE, is_scrap: false };

    const updateFields = isReservationOnly
      ? {
          status: LEFTOVER_STATUS.RESERVED,
          reserved_for_printing_record_id: recordId,
          reserved_by: userId,
          reserved_at: new Date(),
        }
      : {
          status: targetStatus,
          consumed_by_printing_record_id: recordId,
          reserved_for_printing_record_id: null,
          reserved_by: null,
          reserved_at: null,
        };

    const updatedPiece = await LeftoverPiece.findOneAndUpdate(
      statusFilter,
      { $set: updateFields, $inc: { version: 1 } },
      { new: true, session }
    );

    if (!updatedPiece) {
      const current = await LeftoverPiece.findById(pieceExisting._id).session(session).lean();
      if (current && current.status === LEFTOVER_STATUS.RESERVED) {
        throw AppError.conflict(PRD_MESSAGES.PIECE_ALREADY_RESERVED, 'PIECE_ALREADY_RESERVED');
      }
      throw AppError.conflict(PRD_MESSAGES.PIECE_UNAVAILABLE, 'PIECE_UNAVAILABLE');
    }

    sourcePiece = updatedPiece;
    layoutObj = serializeCutLayout({ ...pieceCut, remainders: remaindersToCreate });

    await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
        sourceRollId: updatedPiece.original_roll_id,
        sourcePieceId: updatedPiece._id,
        transactionType: isReservationOnly
          ? TRANSACTION_TYPE.LEFTOVER_RESERVED
          : TRANSACTION_TYPE.LEFTOVER_CONSUMED,
        quantityOrDimensions: {
          piece_width_in: Number(pW.toFixed(4)),
          piece_length_in: Number(pL.toFixed(4)),
          used_width_in: Number(pieceCut.width_used_in.toFixed(4)),
          used_length_in: Number(pieceCut.length_used_in.toFixed(4)),
          area_sqft: Number(printedAreaSqFt.toFixed(4)),
          rotated,
        },
        relatedPrintingRecordId: recordId,
        reason: isReservationOnly
          ? `Reserved for printing job ${printingCode}`
          : `Consumed by printing job ${printingCode}`,
        createdBy: userId,
      },
      session
    );

    // Create child leftover pieces preserving lineage back to original_roll_id & parent_piece_id
    for (let i = 0; i < remaindersToCreate.length; i += 1) {
      const rem = remaindersToCreate[i];
      const pieceCode = preGeneratedLeftoverCodes[i] || (await nextLeftoverCode());
      const [childPiece] = await LeftoverPiece.create(
        [
          {
            piece_code: pieceCode,
            original_roll_id: updatedPiece.original_roll_id,
            source_printing_record_id: recordId,
            parent_piece_id: updatedPiece._id,
            material_type_id: updatedPiece.material_type_id,
            quality_category_id: updatedPiece.quality_category_id,
            width_in: toInches128(rem.width_in),
            length_in: toInches128(rem.length_in),
            area_sqft: toDecimal128(rem.area_sqft, 4),
            measurement_unit: unit,
            status: LEFTOVER_STATUS.AVAILABLE,
            is_scrap: false,
            storage_location: rem.storage_location || updatedPiece.storage_location || '',
            created_date: printingDate,
            notes: rem.notes || `Cut from ${updatedPiece.piece_code} by ${printingCode}`,
          },
        ],
        { session }
      );
      createdLeftoverIds.push(childPiece._id);

      await logMaterialTransaction(
        {
          materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
          sourceRollId: updatedPiece.original_roll_id,
          sourcePieceId: childPiece._id,
          transactionType: TRANSACTION_TYPE.LEFTOVER_CREATED,
          quantityOrDimensions: {
            width_in: Number(toDecimal(rem.width_in).toFixed(4)),
            length_in: Number(toDecimal(rem.length_in).toFixed(4)),
            area_sqft: Number(toDecimal(rem.area_sqft).toFixed(4)),
          },
          relatedPrintingRecordId: recordId,
          relatedPieceId: childPiece._id,
          reason: `Child leftover created from ${updatedPiece.piece_code} during ${printingCode}`,
          createdBy: userId,
        },
        session
      );
    }
  } else {
    throw AppError.badRequest('Invalid material source type.', 'INVALID_SOURCE_TYPE');
  }

  // Record any explicitly confirmed unusable scrap SEPARATELY from reusable leftovers
  if (Array.isArray(payload.confirmed_scrap) && payload.confirmed_scrap.length > 0) {
    for (const sc of payload.confirmed_scrap) {
      const parsed =
        sc.width_in !== undefined && sc.length_in !== undefined
          ? { widthIn: toDecimal(sc.width_in), lengthIn: toDecimal(sc.length_in) }
          : parseDimensionPair({ ...sc, measurement_unit: sc.measurement_unit || unit });
      if (parsed.widthIn.lte(0) || parsed.lengthIn.lte(0)) {
        throw AppError.badRequest(PRD_MESSAGES.INVALID_DIMENSIONS, 'INVALID_DIMENSIONS');
      }
      const scrapArea = calcAreaSqFt(parsed.widthIn, parsed.lengthIn);
      const scrapEntry = {
        width_in: Number(parsed.widthIn.toFixed(4)),
        length_in: Number(parsed.lengthIn.toFixed(4)),
        area_sqft: Number(scrapArea.toFixed(4)),
        reason: sc.reason || `Unusable scrap from ${printingCode}`,
      };
      scrapEntries.push(scrapEntry);

      await logMaterialTransaction(
        {
          materialSourceType: TRANSACTION_SOURCE_TYPE.SCRAP,
          sourceRollId: sourceRoll ? sourceRoll._id : sourcePiece?.original_roll_id || null,
          sourcePieceId: sourcePiece ? sourcePiece._id : null,
          transactionType: TRANSACTION_TYPE.SCRAP,
          quantityOrDimensions: scrapEntry,
          relatedPrintingRecordId: recordId,
          reason: scrapEntry.reason,
          createdBy: userId,
        },
        session
      );
    }
  }

  return {
    sourceRoll,
    sourcePiece,
    layoutObj,
    createdLeftoverIds,
    scrapEntries,
    rotated,
    allowRotation,
  };
}

/**
 * Safely reverse all stock movements and child leftovers created by a printing record.
 * Never deletes records — marks reversed child leftovers as 'Reversed' and writes reversal transactions.
 */
async function reversePrintingStockEffects(record, { reason, userId }, session) {
  // 1. Guard downstream lineage: cannot reverse if a child leftover was already reserved/used
  if (record.created_leftover_ids && record.created_leftover_ids.length > 0) {
    const children = await LeftoverPiece.find({ _id: { $in: record.created_leftover_ids } })
      .session(session)
      .lean();
    for (const child of children) {
      if (
        child.status !== LEFTOVER_STATUS.AVAILABLE &&
        child.status !== LEFTOVER_STATUS.REVERSED
      ) {
        throw AppError.conflict(
          `Cannot modify or cancel job because leftover piece ${child.piece_code} is already ${child.status}.`,
          'DOWNSTREAM_LEFTOVER_IN_USE'
        );
      }
    }

    for (const child of children) {
      if (child.status === LEFTOVER_STATUS.REVERSED) continue;
      await LeftoverPiece.updateOne(
        { _id: child._id },
        {
          $set: {
            status: LEFTOVER_STATUS.REVERSED,
            notes: `${child.notes ? `${child.notes} | ` : ''}Reversed due to ${reason}`,
          },
          $inc: { version: 1 },
        },
        { session }
      );

      await logMaterialTransaction(
        {
          materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
          sourceRollId: child.original_roll_id,
          sourcePieceId: child._id,
          transactionType: TRANSACTION_TYPE.REVERSAL,
          quantityOrDimensions: {
            width_in: Number(toDecimal(child.width_in).toFixed(4)),
            length_in: Number(toDecimal(child.length_in).toFixed(4)),
            area_sqft: Number(toDecimal(child.area_sqft).toFixed(4)),
            action: 'child_leftover_reversed',
          },
          relatedPrintingRecordId: record._id,
          relatedPieceId: child._id,
          reason,
          createdBy: userId,
        },
        session
      );
    }
  }

  // 2. Restore source roll OR source leftover piece
  if (record.material_source_type === MATERIAL_SOURCE_TYPE.NEW_ROLL && record.source_roll_id) {
    const feedLenIn = toDecimal(record.cut_layout?.feed_length_in || 0);
    if (feedLenIn.gt(0)) {
      const feedLen128 = toInches128(feedLenIn);
      const restoredRoll = await FlexRoll.findOneAndUpdate(
        { _id: record.source_roll_id },
        [
          {
            $set: {
              remaining_length_in: { $add: ['$remaining_length_in', feedLen128] },
            },
          },
          {
            $set: {
              status: {
                $cond: [
                  { $and: [{ $eq: ['$status', ROLL_STATUS.COMPLETED] }, { $gt: ['$remaining_length_in', 0] }] },
                  ROLL_STATUS.ACTIVE,
                  '$status',
                ],
              },
              completion_date: {
                $cond: [{ $gt: ['$remaining_length_in', 0] }, null, '$completion_date'],
              },
            },
          },
        ],
        { new: true, session }
      );

      if (restoredRoll) {
        await logMaterialTransaction(
          {
            materialSourceType: TRANSACTION_SOURCE_TYPE.ROLL,
            sourceRollId: restoredRoll._id,
            transactionType: TRANSACTION_TYPE.REVERSAL,
            quantityOrDimensions: {
              delta_length_in: Number(feedLenIn.toFixed(4)),
              roll_remaining_after_in: Number(toDecimal(restoredRoll.remaining_length_in).toFixed(4)),
              action: 'roll_stock_restored',
            },
            relatedPrintingRecordId: record._id,
            reason,
            createdBy: userId,
          },
          session
        );
      }
    }
  } else if (record.material_source_type === MATERIAL_SOURCE_TYPE.LEFTOVER_PIECE && record.source_piece_id) {
    const restoredPiece = await LeftoverPiece.findOneAndUpdate(
      { _id: record.source_piece_id },
      {
        $set: {
          status: LEFTOVER_STATUS.AVAILABLE,
          consumed_by_printing_record_id: null,
          reserved_for_printing_record_id: null,
          reserved_by: null,
          reserved_at: null,
        },
        $inc: { version: 1 },
      },
      { new: true, session }
    );

    if (restoredPiece) {
      await logMaterialTransaction(
        {
          materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
          sourceRollId: restoredPiece.original_roll_id,
          sourcePieceId: restoredPiece._id,
          transactionType: TRANSACTION_TYPE.REVERSAL,
          quantityOrDimensions: {
            width_in: Number(toDecimal(restoredPiece.width_in).toFixed(4)),
            length_in: Number(toDecimal(restoredPiece.length_in).toFixed(4)),
            area_sqft: Number(toDecimal(restoredPiece.area_sqft).toFixed(4)),
            action: 'leftover_restored',
          },
          relatedPrintingRecordId: record._id,
          reason,
          createdBy: userId,
        },
        session
      );
    }
  }
}

async function createPrintingJob({ payload, userId, userPermissions, ipAddress = null }) {
  const { widthIn, lengthIn, unit } = parseDimensionPair(payload, 'required_width', 'required_length');
  const printingCode = await nextPrintingCode();
  const isReservationOnly = payload.status === PRINTING_STATUS.RESERVED;

  // Pre-allocate enough WST codes outside the transaction to avoid counter write-conflicts
  const expectedRemainders = Array.isArray(payload.confirmed_remainders)
    ? payload.confirmed_remainders.length
    : 2;
  const preGeneratedLeftoverCodes = [];
  if (!isReservationOnly) {
    for (let i = 0; i < expectedRemainders; i += 1) {
      preGeneratedLeftoverCodes.push(await nextLeftoverCode());
    }
  }

  return withTransaction(async (session) => {
    const printingDate = payload.printing_date ? new Date(payload.printing_date) : new Date();

    const { material, quality } = await validateMaterialAndQuality(
      {
        materialTypeId: payload.material_type_id,
        qualityCategoryId: payload.quality_category_id,
      },
      session
    );

    const machine = await validateMachineCompatibility(
      {
        machineId: payload.machine_id,
        materialTypeId: material._id,
        requiredWidthIn: payload.rotated ? lengthIn : widthIn,
      },
      session
    );

    let customerName = payload.customer_name || 'Walk-in Customer';
    let customerPhone = payload.customer_phone || '';
    let customerId = payload.customer_id || null;
    if (customerId) {
      const customer = await Customer.findById(customerId).session(session).lean();
      if (!customer) throw AppError.notFound('Customer not found.', 'CUSTOMER_NOT_FOUND');
      customerName = customer.customer_name;
      customerPhone = customer.phone || customerPhone;
    }

    const pricing = await resolveJobPricing(
      { payload, widthIn, lengthIn, userPermissions },
      session
    );

    const initialPaid = toDecimal(payload.initial_payment?.amount ?? payload.amount_paid ?? 0).toDecimalPlaces(2);
    if (initialPaid.isNegative()) {
      throw AppError.badRequest(PRD_MESSAGES.INVALID_PAYMENT, 'INVALID_PAYMENT');
    }
    if (initialPaid.gt(pricing.total_amount.plus(new Decimal('0.01')))) {
      throw AppError.badRequest('Initial payment cannot exceed total job amount.', 'OVERPAYMENT_NOT_ALLOWED');
    }
    const paymentSummary = computePaymentSummary(pricing.total_amount, initialPaid);

    // Pre-create printing record ID so transactions & leftovers can reference it atomically
    const newRecord = new PrintingRecord({
      printing_code: printingCode,
      customer_id: customerId,
      customer_name_snapshot: customerName,
      customer_phone_snapshot: customerPhone,
      printing_date: printingDate,
      job_description: payload.job_description || '',
      required_width_in: toInches128(widthIn),
      required_length_in: toInches128(lengthIn),
      measurement_unit: unit,
      material_type_id: material._id,
      quality_category_id: quality._id,
      material_type_name_snapshot: material.name,
      quality_category_name_snapshot: quality.name,
      printing_mode: payload.printing_mode || 'Colour',
      machine_id: machine._id,
      material_source_type: payload.material_source_type,
      source_roll_id:
        payload.material_source_type === MATERIAL_SOURCE_TYPE.NEW_ROLL ? payload.source_roll_id : null,
      source_piece_id:
        payload.material_source_type === MATERIAL_SOURCE_TYPE.LEFTOVER_PIECE ? payload.source_piece_id : null,
      pricing_method: pricing.pricing_method,
      pricing_rule_id: pricing.pricing_rule_id,
      rate_snapshot: toMoney128(pricing.rate_snapshot),
      total_area_sqft: toDecimal128(pricing.total_area_sqft, 4),
      running_feet: toDecimal128(pricing.running_feet, 4),
      total_amount: toMoney128(pricing.total_amount),
      amount_paid: toMoney128(paymentSummary.amount_paid),
      pending_amount: toMoney128(paymentSummary.pending_amount),
      payment_status: paymentSummary.payment_status,
      status: isReservationOnly ? PRINTING_STATUS.RESERVED : PRINTING_STATUS.COMPLETED,
      notes: payload.notes || '',
      created_by: userId,
    });

    // Save initial record inside the transaction session first so LeftoverPiece FK ref validation
    // finds source_printing_record_id. The entire transaction rolls back cleanly if any later step fails.
    await newRecord.save({ session });

    const applied = await applyMaterialConsumption(
      {
        recordId: newRecord._id,
        printingCode,
        payload,
        widthIn,
        lengthIn,
        unit,
        material,
        quality,
        machine,
        printingDate,
        isReservationOnly,
        userId,
        userPermissions,
        preGeneratedLeftoverCodes,
      },
      session
    );

    newRecord.allow_rotation = applied.allowRotation;
    newRecord.rotated = applied.rotated;
    newRecord.cut_layout = applied.layoutObj;
    newRecord.created_leftover_ids = applied.createdLeftoverIds;
    newRecord.scrap_recorded = applied.scrapEntries.length > 0;
    newRecord.scrap_entries = applied.scrapEntries;
    await newRecord.save({ session });

    if (initialPaid.gt(0)) {
      await Payment.create(
        [
          {
            printing_record_id: newRecord._id,
            customer_id: customerId,
            amount: toMoney128(initialPaid),
            payment_date: printingDate,
            payment_method: payload.initial_payment?.payment_method || payload.payment_method || 'Cash',
            transaction_reference: payload.initial_payment?.transaction_reference || '',
            notes: payload.initial_payment?.notes || `Initial payment for ${printingCode}`,
            status: PAYMENT_RECORD_STATUS.COMPLETED,
            created_by: userId,
          },
        ],
        { session }
      );
    }

    await logActivity(
      {
        userId,
        action: isReservationOnly ? 'PRINTING_JOB_RESERVED' : 'PRINTING_JOB_CREATED',
        entityType: 'printing_record',
        entityId: newRecord._id,
        newValues: formatPrintingRecord(newRecord),
        ipAddress,
      },
      session
    );

    const createdLeftovers =
      applied.createdLeftoverIds.length > 0
        ? await LeftoverPiece.find({ _id: { $in: applied.createdLeftoverIds } }).session(session).lean()
        : [];

    return {
      printing_record: formatPrintingRecord(newRecord),
      created_leftovers: createdLeftovers.map(formatLeftover),
    };
  });
}

/**
 * Edit an existing printing job: atomically reverses prior stock movements & child leftovers,
 * then re-applies the corrected job and recalculates pricing/payments (Acceptance Test 10).
 */
async function editPrintingJob({ recordId, payload, userId, userPermissions, ipAddress = null }) {
  const expectedRemainders = Array.isArray(payload.confirmed_remainders)
    ? payload.confirmed_remainders.length
    : 2;
  const preGeneratedLeftoverCodes = [];
  for (let i = 0; i < expectedRemainders; i += 1) {
    preGeneratedLeftoverCodes.push(await nextLeftoverCode());
  }

  return withTransaction(async (session) => {
    const existing = await PrintingRecord.findById(recordId).session(session);
    if (!existing) {
      throw AppError.notFound('Printing record not found.', 'PRINTING_RECORD_NOT_FOUND');
    }
    if (existing.status === PRINTING_STATUS.CANCELLED) {
      throw AppError.conflict('Cannot edit a cancelled printing job.', 'JOB_ALREADY_CANCELLED');
    }

    const oldSnapshot = formatPrintingRecord(existing);
    const editReason = payload.reason || `Edit of ${existing.printing_code} (rev ${existing.revision + 1})`;

    // Step 1: Reverse previous stock usage & child leftovers safely
    await reversePrintingStockEffects(existing, { reason: editReason, userId }, session);

    // Step 2: Merge existing values with updates
    const mergedUnit = payload.measurement_unit || existing.measurement_unit;
    const widthProvided =
      payload.required_width !== undefined ||
      payload.required_width_in !== undefined ||
      payload.required_width_feet !== undefined;
    const lengthProvided =
      payload.required_length !== undefined ||
      payload.required_length_in !== undefined ||
      payload.required_length_feet !== undefined;

    let widthIn = toDecimal(existing.required_width_in);
    let lengthIn = toDecimal(existing.required_length_in);

    if (widthProvided || lengthProvided) {
      const parsed = parseDimensionPair(
        {
          measurement_unit: mergedUnit,
          required_width: payload.required_width ?? (widthIn.dividedBy(12).toNumber()),
          required_length: payload.required_length ?? (lengthIn.dividedBy(12).toNumber()),
          required_width_in: payload.required_width_in,
          required_length_in: payload.required_length_in,
          required_width_feet: payload.required_width_feet,
          required_width_inches: payload.required_width_inches,
          required_length_feet: payload.required_length_feet,
          required_length_inches: payload.required_length_inches,
        },
        'required_width',
        'required_length'
      );
      widthIn = parsed.widthIn;
      lengthIn = parsed.lengthIn;
    }

    const mergedPayload = {
      material_type_id: payload.material_type_id || existing.material_type_id,
      quality_category_id: payload.quality_category_id || existing.quality_category_id,
      printing_mode: payload.printing_mode || existing.printing_mode,
      machine_id: payload.machine_id || existing.machine_id,
      material_source_type: payload.material_source_type || existing.material_source_type,
      source_roll_id:
        payload.source_roll_id !== undefined ? payload.source_roll_id : existing.source_roll_id,
      source_piece_id:
        payload.source_piece_id !== undefined ? payload.source_piece_id : existing.source_piece_id,
      allow_rotation:
        payload.allow_rotation !== undefined ? payload.allow_rotation : existing.allow_rotation,
      rotated: payload.rotated !== undefined ? payload.rotated : existing.rotated,
      cut_strategy: payload.cut_strategy || existing.cut_layout?.cut_strategy || 'vertical',
      confirmed_remainders: payload.confirmed_remainders,
      confirmed_scrap: payload.confirmed_scrap,
      pricing_method: payload.pricing_method || existing.pricing_method,
      rate: payload.rate,
      total_amount: payload.total_amount,
      custom_total_amount: payload.custom_total_amount,
      printing_date: payload.printing_date || existing.printing_date,
      margin_in: payload.margin_in,
    };

    const { material, quality } = await validateMaterialAndQuality(
      {
        materialTypeId: mergedPayload.material_type_id,
        qualityCategoryId: mergedPayload.quality_category_id,
        allowInactive: String(mergedPayload.material_type_id) === String(existing.material_type_id),
      },
      session
    );

    const machine = await validateMachineCompatibility(
      {
        machineId: mergedPayload.machine_id,
        materialTypeId: material._id,
        requiredWidthIn: mergedPayload.rotated ? lengthIn : widthIn,
      },
      session
    );

    const isReservationOnly = payload.status === PRINTING_STATUS.RESERVED;

    const applied = await applyMaterialConsumption(
      {
        recordId: existing._id,
        printingCode: existing.printing_code,
        payload: mergedPayload,
        widthIn,
        lengthIn,
        unit: mergedUnit,
        material,
        quality,
        machine,
        printingDate: new Date(mergedPayload.printing_date),
        isReservationOnly,
        userId,
        userPermissions,
        preGeneratedLeftoverCodes,
      },
      session
    );

    const pricing = await resolveJobPricing(
      { payload: mergedPayload, widthIn, lengthIn, userPermissions, existingRecord: existing },
      session
    );

    const paymentSummary = computePaymentSummary(pricing.total_amount, existing.amount_paid);

    existing.printing_date = new Date(mergedPayload.printing_date);
    existing.job_description = payload.job_description !== undefined ? payload.job_description : existing.job_description;
    existing.required_width_in = toInches128(widthIn);
    existing.required_length_in = toInches128(lengthIn);
    existing.measurement_unit = mergedUnit;
    existing.material_type_id = material._id;
    existing.quality_category_id = quality._id;
    existing.material_type_name_snapshot = material.name;
    existing.quality_category_name_snapshot = quality.name;
    existing.printing_mode = mergedPayload.printing_mode;
    existing.machine_id = machine._id;
    existing.material_source_type = mergedPayload.material_source_type;
    existing.source_roll_id =
      mergedPayload.material_source_type === MATERIAL_SOURCE_TYPE.NEW_ROLL
        ? mergedPayload.source_roll_id
        : null;
    existing.source_piece_id =
      mergedPayload.material_source_type === MATERIAL_SOURCE_TYPE.LEFTOVER_PIECE
        ? mergedPayload.source_piece_id
        : null;
    existing.allow_rotation = applied.allowRotation;
    existing.rotated = applied.rotated;
    existing.cut_layout = applied.layoutObj;
    existing.created_leftover_ids = applied.createdLeftoverIds;
    existing.scrap_recorded = applied.scrapEntries.length > 0;
    existing.scrap_entries = applied.scrapEntries;
    existing.pricing_method = pricing.pricing_method;
    existing.pricing_rule_id = pricing.pricing_rule_id;
    existing.rate_snapshot = toMoney128(pricing.rate_snapshot);
    existing.total_area_sqft = toDecimal128(pricing.total_area_sqft, 4);
    existing.running_feet = toDecimal128(pricing.running_feet, 4);
    existing.total_amount = toMoney128(pricing.total_amount);
    existing.pending_amount = toMoney128(paymentSummary.pending_amount);
    existing.payment_status = paymentSummary.payment_status;
    existing.status = isReservationOnly ? PRINTING_STATUS.RESERVED : PRINTING_STATUS.COMPLETED;
    existing.notes = payload.notes !== undefined ? payload.notes : existing.notes;
    existing.revision = (existing.revision || 1) + 1;
    existing.updated_by = userId;

    await existing.save({ session });

    const newSnapshot = formatPrintingRecord(existing);

    await logActivity(
      {
        userId,
        action: 'PRINTING_JOB_EDITED',
        entityType: 'printing_record',
        entityId: existing._id,
        oldValues: oldSnapshot,
        newValues: newSnapshot,
        reason: editReason,
        ipAddress,
      },
      session
    );

    const createdLeftovers =
      applied.createdLeftoverIds.length > 0
        ? await LeftoverPiece.find({ _id: { $in: applied.createdLeftoverIds } }).session(session).lean()
        : [];

    return {
      printing_record: newSnapshot,
      created_leftovers: createdLeftovers.map(formatLeftover),
    };
  });
}

/**
 * Cancel a printing job: restores stock, releases reservations, marks child leftovers Reversed,
 * preserves the printing record and payment history permanently (Acceptance Test 11).
 */
async function cancelPrintingJob({ recordId, reason, userId, ipAddress = null }) {
  const cancelReason = reason && String(reason).trim() ? String(reason).trim() : 'Job cancelled';

  return withTransaction(async (session) => {
    const record = await PrintingRecord.findById(recordId).session(session);
    if (!record) {
      throw AppError.notFound('Printing record not found.', 'PRINTING_RECORD_NOT_FOUND');
    }
    if (record.status === PRINTING_STATUS.CANCELLED) {
      throw AppError.conflict('Printing job is already cancelled.', 'JOB_ALREADY_CANCELLED');
    }

    const oldSnapshot = formatPrintingRecord(record);

    await reversePrintingStockEffects(record, { reason: cancelReason, userId }, session);

    record.status = PRINTING_STATUS.CANCELLED;
    record.cancelled_at = new Date();
    record.cancel_reason = cancelReason;
    record.cancelled_by = userId;
    record.updated_by = userId;
    await record.save({ session });

    const newSnapshot = formatPrintingRecord(record);

    await logActivity(
      {
        userId,
        action: 'PRINTING_JOB_CANCELLED',
        entityType: 'printing_record',
        entityId: record._id,
        oldValues: oldSnapshot,
        newValues: newSnapshot,
        reason: cancelReason,
        ipAddress,
      },
      session
    );

    return newSnapshot;
  });
}

async function listPrintingRecords(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.customer_id) filter.customer_id = query.customer_id;
  if (query.material_type_id) filter.material_type_id = query.material_type_id;
  if (query.quality_category_id) filter.quality_category_id = query.quality_category_id;
  if (query.machine_id) filter.machine_id = query.machine_id;
  if (query.source_roll_id) filter.source_roll_id = query.source_roll_id;
  if (query.source_piece_id) filter.source_piece_id = query.source_piece_id;
  if (query.payment_status) filter.payment_status = query.payment_status;
  if (query.printing_mode) filter.printing_mode = query.printing_mode;

  if (query.from_date || query.to_date) {
    filter.printing_date = {};
    if (query.from_date) filter.printing_date.$gte = new Date(query.from_date);
    if (query.to_date) filter.printing_date.$lte = new Date(query.to_date);
  }

  if (query.min_amount !== undefined || query.max_amount !== undefined) {
    filter.total_amount = {};
    if (query.min_amount !== undefined) filter.total_amount.$gte = toMoney128(query.min_amount);
    if (query.max_amount !== undefined) filter.total_amount.$lte = toMoney128(query.max_amount);
  }

  if (query.search) {
    const rx = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ printing_code: rx }, { customer_name_snapshot: rx }, { job_description: rx }];
  }

  const [items, total] = await Promise.all([
    PrintingRecord.find(filter)
      .populate('customer_id', 'customer_code customer_name phone')
      .populate('material_type_id', 'name active')
      .populate('quality_category_id', 'name active')
      .populate('machine_id', 'machine_code machine_name status')
      .populate('source_roll_id', 'roll_code roll_name')
      .populate('source_piece_id', 'piece_code width_in length_in status')
      .populate('created_by', 'full_name email')
      .sort({ printing_date: -1, created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PrintingRecord.countDocuments(filter),
  ]);

  return buildPaginatedResult(items.map(formatPrintingRecord), total, page, limit);
}

async function getPrintingRecordDetails(recordId) {
  const record = await PrintingRecord.findById(recordId)
    .populate('customer_id', 'customer_code customer_name phone address')
    .populate('material_type_id', 'name active')
    .populate('quality_category_id', 'name active')
    .populate('machine_id', 'machine_code machine_name status')
    .populate('source_roll_id', 'roll_code roll_name width_in remaining_length_in')
    .populate('source_piece_id', 'piece_code width_in length_in status original_roll_id')
    .populate('created_leftover_ids', 'piece_code width_in length_in area_sqft status')
    .populate('created_by', 'full_name email')
    .lean();

  if (!record) {
    throw AppError.notFound('Printing record not found.', 'PRINTING_RECORD_NOT_FOUND');
  }

  const [payments, transactions] = await Promise.all([
    Payment.find({ printing_record_id: record._id }).sort({ payment_date: -1 }).lean(),
    MaterialTransaction.find({ related_printing_record_id: record._id }).sort({ created_at: -1 }).lean(),
  ]);

  return {
    printing_record: formatPrintingRecord(record),
    payments: payments.map((p) => ({ ...p, id: String(p._id), amount: Number(toDecimal(p.amount).toFixed(2)) })),
    transactions,
  };
}

module.exports = {
  formatPrintingRecord,
  createPrintingJob,
  editPrintingJob,
  cancelPrintingJob,
  listPrintingRecords,
  getPrintingRecordDetails,
};
