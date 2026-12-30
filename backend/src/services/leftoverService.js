'use strict';

const { LeftoverPiece, MaterialTransaction, PrintingRecord, FlexRoll } = require('../models');
const {
  LEFTOVER_STATUS,
  TRANSACTION_SOURCE_TYPE,
  TRANSACTION_TYPE,
  PRD_MESSAGES,
} = require('../config/constants');
const { toDecimal, toInches128, toDecimal128 } = require('../utils/decimal');
const { parseDimensionPair, calcAreaSqFt, buildDimensionView } = require('../utils/units');
const { nextLeftoverCode } = require('../utils/codeGenerator');
const { withTransaction } = require('../utils/transaction');
const { parsePagination, buildPaginatedResult } = require('../utils/pagination');
const { logActivity, logMaterialTransaction } = require('./auditService');
const { validateMaterialAndQuality } = require('./compatibilityService');
const AppError = require('../utils/AppError');

function formatLeftover(doc) {
  const p = doc.toJSON ? doc.toJSON() : { ...doc };
  const unit = p.measurement_unit || 'feet';
  const widthIn = toDecimal(p.width_in);
  const lengthIn = toDecimal(p.length_in);
  const areaSqFt = calcAreaSqFt(widthIn, lengthIn);

  return {
    ...p,
    id: String(p._id || p.id),
    width_in: Number(widthIn.toFixed(4)),
    length_in: Number(lengthIn.toFixed(4)),
    area_sqft: Number(areaSqFt.toFixed(4)),
    display: {
      width: buildDimensionView(widthIn, unit),
      length: buildDimensionView(lengthIn, unit),
    },
  };
}

async function createManualLeftover({ payload, userId, ipAddress = null }) {
  const { widthIn, lengthIn, unit } = parseDimensionPair(payload, 'width', 'length');
  const areaSqFt = calcAreaSqFt(widthIn, lengthIn);
  const pieceCode = await nextLeftoverCode();

  return withTransaction(async (session) => {
    const roll = await FlexRoll.findById(payload.original_roll_id).session(session);
    if (!roll) {
      throw AppError.notFound('Original roll not found.', 'ROLL_NOT_FOUND');
    }

    const materialTypeId = payload.material_type_id || roll.material_type_id;
    const qualityCategoryId = payload.quality_category_id || roll.quality_category_id;

    await validateMaterialAndQuality(
      { materialTypeId, qualityCategoryId, allowInactive: true },
      session
    );

    const [piece] = await LeftoverPiece.create(
      [
        {
          piece_code: pieceCode,
          original_roll_id: roll._id,
          source_printing_record_id: payload.source_printing_record_id || null,
          parent_piece_id: payload.parent_piece_id || null,
          material_type_id: materialTypeId,
          quality_category_id: qualityCategoryId,
          width_in: toInches128(widthIn),
          length_in: toInches128(lengthIn),
          area_sqft: toDecimal128(areaSqFt, 4),
          measurement_unit: unit,
          status: payload.status || LEFTOVER_STATUS.AVAILABLE,
          is_scrap: payload.status === LEFTOVER_STATUS.SCRAP,
          scrap_reason: payload.scrap_reason || null,
          storage_location: payload.storage_location || '',
          created_date: payload.created_date ? new Date(payload.created_date) : new Date(),
          notes: payload.notes || '',
        },
      ],
      { session }
    );

    await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
        sourceRollId: roll._id,
        sourcePieceId: piece._id,
        transactionType:
          piece.is_scrap ? TRANSACTION_TYPE.SCRAP : TRANSACTION_TYPE.LEFTOVER_CREATED,
        quantityOrDimensions: {
          width_in: Number(widthIn.toFixed(4)),
          length_in: Number(lengthIn.toFixed(4)),
          area_sqft: Number(areaSqFt.toFixed(4)),
        },
        relatedPrintingRecordId: payload.source_printing_record_id || null,
        reason: payload.notes || `Manually recorded leftover piece ${pieceCode}`,
        createdBy: userId,
      },
      session
    );

    await logActivity(
      {
        userId,
        action: 'LEFTOVER_CREATED',
        entityType: 'leftover_piece',
        entityId: piece._id,
        newValues: formatLeftover(piece),
        reason: payload.notes || null,
        ipAddress,
      },
      session
    );

    return formatLeftover(piece);
  });
}

async function listLeftovers(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.status) {
    filter.status = query.status;
  }
  if (query.include_scrap !== 'true' && query.status !== LEFTOVER_STATUS.SCRAP) {
    filter.is_scrap = false;
  }
  if (query.material_type_id) filter.material_type_id = query.material_type_id;
  if (query.quality_category_id) filter.quality_category_id = query.quality_category_id;
  if (query.original_roll_id) filter.original_roll_id = query.original_roll_id;
  if (query.search) {
    const rx = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ piece_code: rx }, { storage_location: rx }, { notes: rx }];
  }
  if (query.from_date || query.to_date) {
    filter.created_date = {};
    if (query.from_date) filter.created_date.$gte = new Date(query.from_date);
    if (query.to_date) filter.created_date.$lte = new Date(query.to_date);
  }

  const sortField = ['created_date', 'area_sqft', 'width_in', 'length_in', 'piece_code'].includes(query.sort_by)
    ? query.sort_by
    : 'created_date';
  const sortOrder = query.sort_order === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    LeftoverPiece.find(filter)
      .populate('original_roll_id', 'roll_code roll_name')
      .populate('source_printing_record_id', 'printing_code printing_date')
      .populate('parent_piece_id', 'piece_code width_in length_in')
      .populate('material_type_id', 'name active')
      .populate('quality_category_id', 'name active')
      .populate('reserved_by', 'full_name email')
      .sort({ [sortField]: sortOrder, created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    LeftoverPiece.countDocuments(filter),
  ]);

  return buildPaginatedResult(items.map(formatLeftover), total, page, limit);
}

/**
 * Full traceable lineage history for a leftover piece (BR-15 / PRD 9.10).
 */
async function getLeftoverDetails(pieceId) {
  const piece = await LeftoverPiece.findById(pieceId)
    .populate('original_roll_id', 'roll_code roll_name purchase_date width_in original_length_in')
    .populate('source_printing_record_id', 'printing_code printing_date customer_name_snapshot')
    .populate('parent_piece_id', 'piece_code width_in length_in status')
    .populate('consumed_by_printing_record_id', 'printing_code printing_date customer_name_snapshot')
    .populate('reserved_for_printing_record_id', 'printing_code status')
    .populate('reserved_by', 'full_name email')
    .populate('material_type_id', 'name active')
    .populate('quality_category_id', 'name active')
    .lean();

  if (!piece) {
    throw AppError.notFound('Leftover piece not found.', 'LEFTOVER_NOT_FOUND');
  }

  // Walk ancestor chain up to original piece
  const ancestors = [];
  let cursorParentId = piece.parent_piece_id?._id || piece.parent_piece_id;
  const visited = new Set([String(piece._id)]);
  while (cursorParentId && !visited.has(String(cursorParentId))) {
    visited.add(String(cursorParentId));
    const anc = await LeftoverPiece.findById(cursorParentId)
      .select('piece_code width_in length_in status parent_piece_id source_printing_record_id original_roll_id')
      .lean();
    if (!anc) break;
    ancestors.push(formatLeftover(anc));
    cursorParentId = anc.parent_piece_id;
  }

  const [childPieces, transactions, usedInJobs] = await Promise.all([
    LeftoverPiece.find({ parent_piece_id: piece._id }).sort({ created_at: -1 }).lean(),
    MaterialTransaction.find({
      $or: [{ source_piece_id: piece._id }, { related_piece_id: piece._id }],
    })
      .populate('created_by', 'full_name email')
      .sort({ created_at: -1 })
      .lean(),
    PrintingRecord.find({ source_piece_id: piece._id }).sort({ printing_date: -1 }).lean(),
  ]);

  return {
    piece: formatLeftover(piece),
    lineage: {
      original_roll: piece.original_roll_id,
      ancestors,
      children: childPieces.map(formatLeftover),
      used_in_jobs: usedInJobs,
    },
    transactions,
  };
}

/**
 * Atomic conditional reservation inside a MongoDB transaction.
 * Guarantees only ONE concurrent employee request succeeds (PRD Test 14).
 */
async function reserveLeftover({ pieceId, printingRecordId = null, reason = '', userId, ipAddress = null }) {
  return withTransaction(async (session) => {
    const reserved = await LeftoverPiece.findOneAndUpdate(
      {
        _id: pieceId,
        status: LEFTOVER_STATUS.AVAILABLE,
        is_scrap: false,
      },
      {
        $set: {
          status: LEFTOVER_STATUS.RESERVED,
          reserved_for_printing_record_id: printingRecordId || null,
          reserved_by: userId,
          reserved_at: new Date(),
        },
        $inc: { version: 1 },
      },
      { new: true, session }
    );

    if (!reserved) {
      const existing = await LeftoverPiece.findById(pieceId).session(session).lean();
      if (!existing) {
        throw AppError.notFound('Leftover piece not found.', 'LEFTOVER_NOT_FOUND');
      }
      if (existing.status === LEFTOVER_STATUS.RESERVED) {
        throw AppError.conflict(PRD_MESSAGES.PIECE_ALREADY_RESERVED, 'PIECE_ALREADY_RESERVED');
      }
      throw AppError.conflict(PRD_MESSAGES.PIECE_UNAVAILABLE, 'PIECE_UNAVAILABLE', {
        current_status: existing.status,
      });
    }

    await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
        sourceRollId: reserved.original_roll_id,
        sourcePieceId: reserved._id,
        transactionType: TRANSACTION_TYPE.LEFTOVER_RESERVED,
        quantityOrDimensions: {
          width_in: Number(toDecimal(reserved.width_in).toFixed(4)),
          length_in: Number(toDecimal(reserved.length_in).toFixed(4)),
          area_sqft: Number(toDecimal(reserved.area_sqft).toFixed(4)),
        },
        relatedPrintingRecordId: printingRecordId || null,
        reason: reason || `Reserved ${reserved.piece_code}`,
        createdBy: userId,
      },
      session
    );

    await logActivity(
      {
        userId,
        action: 'LEFTOVER_RESERVED',
        entityType: 'leftover_piece',
        entityId: reserved._id,
        oldValues: { status: LEFTOVER_STATUS.AVAILABLE },
        newValues: { status: LEFTOVER_STATUS.RESERVED, reserved_by: String(userId) },
        reason: reason || null,
        ipAddress,
      },
      session
    );

    return formatLeftover(reserved);
  });
}

async function releaseLeftover({ pieceId, reason = '', userId, ipAddress = null }) {
  return withTransaction(async (session) => {
    const released = await LeftoverPiece.findOneAndUpdate(
      {
        _id: pieceId,
        status: LEFTOVER_STATUS.RESERVED,
      },
      {
        $set: {
          status: LEFTOVER_STATUS.AVAILABLE,
          reserved_for_printing_record_id: null,
          reserved_by: null,
          reserved_at: null,
        },
        $inc: { version: 1 },
      },
      { new: true, session }
    );

    if (!released) {
      const existing = await LeftoverPiece.findById(pieceId).session(session).lean();
      if (!existing) {
        throw AppError.notFound('Leftover piece not found.', 'LEFTOVER_NOT_FOUND');
      }
      throw AppError.conflict('This piece is not currently reserved.', 'NOT_RESERVED');
    }

    await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
        sourceRollId: released.original_roll_id,
        sourcePieceId: released._id,
        transactionType: TRANSACTION_TYPE.LEFTOVER_RELEASED,
        quantityOrDimensions: {
          width_in: Number(toDecimal(released.width_in).toFixed(4)),
          length_in: Number(toDecimal(released.length_in).toFixed(4)),
          area_sqft: Number(toDecimal(released.area_sqft).toFixed(4)),
        },
        reason: reason || `Released reservation on ${released.piece_code}`,
        createdBy: userId,
      },
      session
    );

    await logActivity(
      {
        userId,
        action: 'LEFTOVER_RELEASED',
        entityType: 'leftover_piece',
        entityId: released._id,
        oldValues: { status: LEFTOVER_STATUS.RESERVED },
        newValues: { status: LEFTOVER_STATUS.AVAILABLE },
        reason: reason || null,
        ipAddress,
      },
      session
    );

    return formatLeftover(released);
  });
}

/**
 * Update metadata or manually correct dimensions/status (mandatory reason for stock changes).
 */
async function updateLeftover({ pieceId, payload, userId, ipAddress = null }) {
  return withTransaction(async (session) => {
    const piece = await LeftoverPiece.findById(pieceId).session(session);
    if (!piece) {
      throw AppError.notFound('Leftover piece not found.', 'LEFTOVER_NOT_FOUND');
    }
    const oldSnapshot = formatLeftover(piece);

    const dimensionsChanged =
      payload.width !== undefined ||
      payload.length !== undefined ||
      payload.width_in !== undefined ||
      payload.length_in !== undefined ||
      payload.width_feet !== undefined ||
      payload.length_feet !== undefined;

    if (dimensionsChanged && (!payload.reason || !String(payload.reason).trim())) {
      throw AppError.badRequest(PRD_MESSAGES.ADJUSTMENT_REASON_REQUIRED, 'REASON_REQUIRED');
    }

    if (dimensionsChanged) {
      const { widthIn, lengthIn, unit } = parseDimensionPair(
        {
          measurement_unit: payload.measurement_unit || piece.measurement_unit,
          width: payload.width ?? toDecimal(piece.width_in).dividedBy(12).toNumber(),
          length: payload.length ?? toDecimal(piece.length_in).dividedBy(12).toNumber(),
          width_in: payload.width_in,
          length_in: payload.length_in,
          width_feet: payload.width_feet,
          width_inches: payload.width_inches,
          length_feet: payload.length_feet,
          length_inches: payload.length_inches,
        },
        'width',
        'length'
      );
      piece.width_in = toInches128(widthIn);
      piece.length_in = toInches128(lengthIn);
      piece.area_sqft = toDecimal128(calcAreaSqFt(widthIn, lengthIn), 4);
      piece.measurement_unit = unit;
    }

    if (payload.storage_location !== undefined) piece.storage_location = payload.storage_location;
    if (payload.notes !== undefined) piece.notes = payload.notes;
    if (payload.status !== undefined) {
      piece.status = payload.status;
      piece.is_scrap = payload.status === LEFTOVER_STATUS.SCRAP;
    }
    piece.version = (piece.version || 0) + 1;

    await piece.save({ session });
    const newSnapshot = formatLeftover(piece);

    if (dimensionsChanged) {
      await logMaterialTransaction(
        {
          materialSourceType: TRANSACTION_SOURCE_TYPE.LEFTOVER,
          sourceRollId: piece.original_roll_id,
          sourcePieceId: piece._id,
          transactionType: TRANSACTION_TYPE.STOCK_CORRECTION,
          quantityOrDimensions: {
            previous_width_in: oldSnapshot.width_in,
            previous_length_in: oldSnapshot.length_in,
            new_width_in: newSnapshot.width_in,
            new_length_in: newSnapshot.length_in,
            new_area_sqft: newSnapshot.area_sqft,
          },
          reason: String(payload.reason).trim(),
          createdBy: userId,
        },
        session
      );
    }

    await logActivity(
      {
        userId,
        action: dimensionsChanged ? 'STOCK_ADJUSTED' : 'LEFTOVER_EDITED',
        entityType: 'leftover_piece',
        entityId: piece._id,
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
 * Mark an existing leftover piece as Damaged or Scrap (strictly separated from reusable inventory).
 */
async function markLeftoverScrapOrDamaged({ pieceId, status, reason, userId, ipAddress = null }) {
  if (!reason || !String(reason).trim()) {
    throw AppError.badRequest(PRD_MESSAGES.ADJUSTMENT_REASON_REQUIRED, 'REASON_REQUIRED');
  }
  const targetStatus =
    status === LEFTOVER_STATUS.DAMAGED ? LEFTOVER_STATUS.DAMAGED : LEFTOVER_STATUS.SCRAP;

  return withTransaction(async (session) => {
    const piece = await LeftoverPiece.findById(pieceId).session(session);
    if (!piece) {
      throw AppError.notFound('Leftover piece not found.', 'LEFTOVER_NOT_FOUND');
    }
    const oldStatus = piece.status;
    piece.status = targetStatus;
    piece.is_scrap = targetStatus === LEFTOVER_STATUS.SCRAP;
    piece.scrap_reason = String(reason).trim();
    piece.reserved_for_printing_record_id = null;
    piece.reserved_by = null;
    piece.reserved_at = null;
    piece.version = (piece.version || 0) + 1;
    await piece.save({ session });

    await logMaterialTransaction(
      {
        materialSourceType:
          targetStatus === LEFTOVER_STATUS.SCRAP
            ? TRANSACTION_SOURCE_TYPE.SCRAP
            : TRANSACTION_SOURCE_TYPE.LEFTOVER,
        sourceRollId: piece.original_roll_id,
        sourcePieceId: piece._id,
        transactionType:
          targetStatus === LEFTOVER_STATUS.SCRAP
            ? TRANSACTION_TYPE.SCRAP
            : TRANSACTION_TYPE.DAMAGE,
        quantityOrDimensions: {
          width_in: Number(toDecimal(piece.width_in).toFixed(4)),
          length_in: Number(toDecimal(piece.length_in).toFixed(4)),
          area_sqft: Number(toDecimal(piece.area_sqft).toFixed(4)),
        },
        reason: String(reason).trim(),
        createdBy: userId,
      },
      session
    );

    await logActivity(
      {
        userId,
        action: targetStatus === LEFTOVER_STATUS.SCRAP ? 'LEFTOVER_SCRAPPED' : 'LEFTOVER_DAMAGED',
        entityType: 'leftover_piece',
        entityId: piece._id,
        oldValues: { status: oldStatus },
        newValues: { status: targetStatus, is_scrap: piece.is_scrap },
        reason: String(reason).trim(),
        ipAddress,
      },
      session
    );

    return formatLeftover(piece);
  });
}

/**
 * Record standalone scrap directly (never mixed with reusable leftovers).
 */
async function recordStandaloneScrap({ payload, userId, ipAddress = null }) {
  const { widthIn, lengthIn } = parseDimensionPair(payload, 'width', 'length');
  const areaSqFt = calcAreaSqFt(widthIn, lengthIn);

  return withTransaction(async (session) => {
    const tx = await logMaterialTransaction(
      {
        materialSourceType: TRANSACTION_SOURCE_TYPE.SCRAP,
        sourceRollId: payload.source_roll_id || null,
        sourcePieceId: payload.source_piece_id || null,
        transactionType: TRANSACTION_TYPE.SCRAP,
        quantityOrDimensions: {
          width_in: Number(widthIn.toFixed(4)),
          length_in: Number(lengthIn.toFixed(4)),
          area_sqft: Number(areaSqFt.toFixed(4)),
        },
        relatedPrintingRecordId: payload.related_printing_record_id || null,
        reason: payload.reason,
        createdBy: userId,
      },
      session
    );

    await logActivity(
      {
        userId,
        action: 'SCRAP_RECORDED',
        entityType: 'material_transaction',
        entityId: tx._id,
        newValues: tx.quantity_or_dimensions,
        reason: payload.reason,
        ipAddress,
      },
      session
    );

    return tx;
  });
}

module.exports = {
  formatLeftover,
  createManualLeftover,
  listLeftovers,
  getLeftoverDetails,
  reserveLeftover,
  releaseLeftover,
  updateLeftover,
  markLeftoverScrapOrDamaged,
  recordStandaloneScrap,
};
