'use strict';

const {
  FlexRoll,
  FlexMaterialType,
  QualityCategory,
  PrintingRecord,
  LeftoverPiece,
  MaterialTransaction,
  Expense,
} = require('../models');
const {
  ROLL_STATUS,
  TRANSACTION_SOURCE_TYPE,
  TRANSACTION_TYPE,
  PRD_MESSAGES,
} = require('../config/constants');
const { Decimal, toDecimal, toMoney128, toInches128 } = require('../utils/decimal');
const { toInches, calcAreaSqFt, buildDimensionView } = require('../utils/units');
const { nextRollCode, nextExpenseCode } = require('../utils/codeGenerator');
const { withTransaction } = require('../utils/transaction');
const { parsePagination, buildPaginatedResult } = require('../utils/pagination');
const { logActivity, logMaterialTransaction } = require('./auditService');
const { validateMaterialAndQuality, validateMachineCompatibility } = require('./compatibilityService');
const AppError = require('../utils/AppError');

function formatRoll(rollDoc) {
  const r = rollDoc.toJSON ? rollDoc.toJSON() : { ...rollDoc };
  const unit = r.measurement_unit || 'feet';
  const widthIn = toDecimal(r.width_in);
  const origLenIn = toDecimal(r.original_length_in);
  const remLenIn = toDecimal(r.remaining_length_in);
  const usedLenIn = origLenIn.minus(remLenIn).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    ...r,
    id: String(r._id || r.id),
    width_in: Number(widthIn.toFixed(4)),
    original_length_in: Number(origLenIn.toFixed(4)),
    remaining_length_in: Number(remLenIn.toFixed(4)),
    used_length_in: Number(usedLenIn.toFixed(4)),
    original_area_sqft: Number(calcAreaSqFt(widthIn, origLenIn).toFixed(4)),
    remaining_area_sqft: Number(calcAreaSqFt(widthIn, remLenIn).toFixed(4)),
    used_area_sqft: Number(calcAreaSqFt(widthIn, usedLenIn).toFixed(4)),
    purchase_price: Number(toDecimal(r.purchase_price).toFixed(2)),
    display: {
      width: buildDimensionView(widthIn, unit),
      original_length: buildDimensionView(origLenIn, unit),
      remaining_length: buildDimensionView(remLenIn, unit),
      used_length: buildDimensionView(usedLenIn, unit),
    },
  };
}

async function createRoll({ payload, userId, ipAddress = null }) {
  const unit = payload.measurement_unit || 'feet';

  const widthIn =
    payload.width_in !== undefined && payload.measurement_unit === undefined && payload.width_feet === undefined
      ? toInches({ value: payload.width_in, unit: 'inches' })
      : unit === 'mixed' || payload.width_feet !== undefined || payload.width_inches !== undefined
      ? toInches({ unit: 'mixed', feet: payload.width_feet || 0, inches: payload.width_inches || 0 })
      : toInches({ value: payload.width, unit });

  const totalLengthIn =
    payload.original_length_in !== undefined && payload.measurement_unit === undefined && payload.length_feet === undefined
      ? toInches({ value: payload.original_length_in, unit: 'inches' })
      : unit === 'mixed' || payload.length_feet !== undefined || payload.length_inches !== undefined
      ? toInches({ unit: 'mixed', feet: payload.length_feet || 0, inches: payload.length_inches || 0 })
      : toInches({ value: payload.total_length ?? payload.original_length, unit });

  const purchasePrice = toDecimal(payload.purchase_price);
  if (purchasePrice.isNegative()) {
    throw AppError.badRequest(PRD_MESSAGES.INVALID_PRICE, 'INVALID_PRICE');
  }

  const rollCode = await nextRollCode();
  const expenseCode = payload.record_expense ? await nextExpenseCode() : null;

  return withTransaction(async (session) => {
    const { material, quality } = await validateMaterialAndQuality(
      {
        materialTypeId: payload.material_type_id,
        qualityCategoryId: payload.quality_category_id,
      },
      session
    );

    if (payload.assigned_machine_id) {
      await validateMachineCompatibility(
        {
          machineId: payload.assigned_machine_id,
          materialTypeId: material._id,
          requiredWidthIn: widthIn,
        },
        session
      );
    }

    const [roll] = await FlexRoll.create(
      [
        {
          roll_code: rollCode,
          roll_name: payload.roll_name || `${material.name} ${rollCode}`,
          material_type_id: material._id,
          quality_category_id: quality._id,
          width_in: toInches128(widthIn),
          original_length_in: toInches128(totalLengthIn),
          remaining_length_in: toInches128(totalLengthIn),
          measurement_unit: unit,
          purchase_date: new Date(payload.purchase_date),
          // first_use_date MUST remain null on purchase until first printing job uses this roll
          first_use_date: null,
          completion_date: null,
          purchase_price: toMoney128(purchasePrice),
          supplier_id: payload.supplier_id || null,
          assigned_machine_id: payload.assigned_machine_id || null,
          status: payload.status || ROLL_STATUS.ACTIVE,
          notes: payload.notes || '',
          created_by: userId,
        },
      ],
      { session }
    );

    await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.ROLL,
        sourceRollId: roll._id,
        transactionType: TRANSACTION_TYPE.PURCHASE,
        quantityOrDimensions: {
          width_in: Number(widthIn.toFixed(4)),
          length_in: Number(totalLengthIn.toFixed(4)),
          delta_length_in: Number(totalLengthIn.toFixed(4)),
          area_sqft: Number(calcAreaSqFt(widthIn, totalLengthIn).toFixed(4)),
        },
        reason: `Initial purchase of ${rollCode}`,
        createdBy: userId,
      },
      session
    );

    if (payload.record_expense && purchasePrice.gt(0)) {
      await Expense.create(
        [
          {
            expense_code: expenseCode,
            expense_date: new Date(payload.purchase_date),
            category: 'Flex roll purchases',
            description: `Purchase of roll ${rollCode} (${material.name} - ${quality.name})`,
            amount: toMoney128(purchasePrice),
            supplier_id: payload.supplier_id || null,
            related_roll_id: roll._id,
            payment_method: payload.payment_method || 'Bank transfer',
            notes: payload.notes || '',
            created_by: userId,
          },
        ],
        { session }
      );
    }

    await logActivity(
      {
        userId,
        action: 'ROLL_ADDED',
        entityType: 'flex_roll',
        entityId: roll._id,
        newValues: formatRoll(roll),
        ipAddress,
      },
      session
    );

    return formatRoll(roll);
  });
}

async function listRolls(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.status) filter.status = query.status;
  if (query.material_type_id) filter.material_type_id = query.material_type_id;
  if (query.quality_category_id) filter.quality_category_id = query.quality_category_id;
  if (query.assigned_machine_id) filter.assigned_machine_id = query.assigned_machine_id;
  if (query.supplier_id) filter.supplier_id = query.supplier_id;
  if (query.search) {
    const rx = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ roll_code: rx }, { roll_name: rx }, { notes: rx }];
  }
  if (query.from_date || query.to_date) {
    filter.purchase_date = {};
    if (query.from_date) filter.purchase_date.$gte = new Date(query.from_date);
    if (query.to_date) filter.purchase_date.$lte = new Date(query.to_date);
  }

  const [items, total] = await Promise.all([
    FlexRoll.find(filter)
      .populate('material_type_id', 'name active')
      .populate('quality_category_id', 'name active')
      .populate('supplier_id', 'supplier_name phone')
      .populate('assigned_machine_id', 'machine_code machine_name status')
      .sort({ purchase_date: -1, created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    FlexRoll.countDocuments(filter),
  ]);

  return buildPaginatedResult(items.map(formatRoll), total, page, limit);
}

async function getRollDetails(rollId) {
  const roll = await FlexRoll.findById(rollId)
    .populate('material_type_id', 'name description active')
    .populate('quality_category_id', 'name description active')
    .populate('supplier_id', 'supplier_name phone address')
    .populate('assigned_machine_id', 'machine_code machine_name status maximum_roll_width_in')
    .lean();

  if (!roll) {
    throw AppError.notFound('Flex roll not found.', 'ROLL_NOT_FOUND');
  }

  const [printingJobs, leftoversCreated, transactions] = await Promise.all([
    PrintingRecord.find({ source_roll_id: roll._id })
      .sort({ printing_date: -1, created_at: -1 })
      .lean(),
    LeftoverPiece.find({ original_roll_id: roll._id })
      .sort({ created_at: -1 })
      .lean(),
    MaterialTransaction.find({ source_roll_id: roll._id })
      .populate('created_by', 'full_name email')
      .sort({ created_at: -1 })
      .lean(),
  ]);

  return {
    roll: formatRoll(roll),
    printing_jobs: printingJobs,
    leftover_pieces: leftoversCreated,
    transactions,
  };
}

async function updateRoll({ rollId, payload, userId, ipAddress = null }) {
  return withTransaction(async (session) => {
    const roll = await FlexRoll.findById(rollId).session(session);
    if (!roll) {
      throw AppError.notFound('Flex roll not found.', 'ROLL_NOT_FOUND');
    }
    const oldSnapshot = formatRoll(roll);

    if (payload.roll_name !== undefined) roll.roll_name = payload.roll_name;
    if (payload.supplier_id !== undefined) roll.supplier_id = payload.supplier_id || null;
    if (payload.assigned_machine_id !== undefined) {
      if (payload.assigned_machine_id) {
        await validateMachineCompatibility(
          {
            machineId: payload.assigned_machine_id,
            materialTypeId: roll.material_type_id,
            requiredWidthIn: toDecimal(roll.width_in),
          },
          session
        );
      }
      roll.assigned_machine_id = payload.assigned_machine_id || null;
    }
    if (payload.purchase_price !== undefined) {
      const price = toDecimal(payload.purchase_price);
      if (price.isNegative()) throw AppError.badRequest(PRD_MESSAGES.INVALID_PRICE, 'INVALID_PRICE');
      roll.purchase_price = toMoney128(price);
    }
    if (payload.status !== undefined) {
      roll.status = payload.status;
    }
    if (payload.notes !== undefined) roll.notes = payload.notes;
    if (payload.measurement_unit !== undefined) roll.measurement_unit = payload.measurement_unit;

    await roll.save({ session });
    const newSnapshot = formatRoll(roll);

    await logActivity(
      {
        userId,
        action: 'ROLL_EDITED',
        entityType: 'flex_roll',
        entityId: roll._id,
        oldValues: oldSnapshot,
        newValues: newSnapshot,
        reason: payload.reason || null,
        ipAddress,
      },
      session
    );

    return newSnapshot;
  });
}

/**
 * Manual stock correction with MANDATORY reason, preventing negative stock,
 * writing both material_transactions and activity_logs.
 */
async function adjustRollStock({ rollId, newRemainingLengthIn, reason, status, userId, ipAddress = null }) {
  if (!reason || !String(reason).trim()) {
    throw AppError.badRequest(PRD_MESSAGES.ADJUSTMENT_REASON_REQUIRED, 'REASON_REQUIRED');
  }

  return withTransaction(async (session) => {
    const roll = await FlexRoll.findById(rollId).session(session);
    if (!roll) {
      throw AppError.notFound('Flex roll not found.', 'ROLL_NOT_FOUND');
    }

    const targetLen = toDecimal(newRemainingLengthIn).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    if (targetLen.isNegative()) {
      throw AppError.badRequest('Material stock cannot be negative.', 'NEGATIVE_STOCK');
    }
    const origLen = toDecimal(roll.original_length_in);
    if (targetLen.gt(origLen)) {
      throw AppError.badRequest(
        'Adjusted remaining length cannot exceed the original roll length.',
        'EXCEEDS_ORIGINAL_LENGTH'
      );
    }

    const oldLen = toDecimal(roll.remaining_length_in);
    const deltaLen = targetLen.minus(oldLen).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const widthIn = toDecimal(roll.width_in);

    const oldSnapshot = formatRoll(roll);
    roll.remaining_length_in = toInches128(targetLen);

    if (status) {
      roll.status = status;
    } else if (targetLen.eq(0)) {
      roll.status = ROLL_STATUS.COMPLETED;
      roll.completion_date = roll.completion_date || new Date();
    } else if (roll.status === ROLL_STATUS.COMPLETED && targetLen.gt(0)) {
      roll.status = ROLL_STATUS.ACTIVE;
      roll.completion_date = null;
    }

    await roll.save({ session });
    const newSnapshot = formatRoll(roll);

    await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.ROLL,
        sourceRollId: roll._id,
        transactionType: TRANSACTION_TYPE.STOCK_CORRECTION,
        quantityOrDimensions: {
          width_in: Number(widthIn.toFixed(4)),
          previous_remaining_length_in: Number(oldLen.toFixed(4)),
          new_remaining_length_in: Number(targetLen.toFixed(4)),
          delta_length_in: Number(deltaLen.toFixed(4)),
          delta_area_sqft: Number(calcAreaSqFt(widthIn, deltaLen).toFixed(4)),
        },
        reason: String(reason).trim(),
        createdBy: userId,
      },
      session
    );

    await logActivity(
      {
        userId,
        action: 'STOCK_ADJUSTED',
        entityType: 'flex_roll',
        entityId: roll._id,
        oldValues: { remaining_length_in: oldSnapshot.remaining_length_in, status: oldSnapshot.status },
        newValues: { remaining_length_in: newSnapshot.remaining_length_in, status: newSnapshot.status },
        reason: String(reason).trim(),
        ipAddress,
      },
      session
    );

    return newSnapshot;
  });
}

module.exports = {
  formatRoll,
  createRoll,
  listRolls,
  getRollDetails,
  updateRoll,
  adjustRollStock,
};
