'use strict';

const { ActivityLog, MaterialTransaction } = require('../models');

async function logActivity(
  { userId = null, action, entityType, entityId = null, oldValues = null, newValues = null, reason = null, ipAddress = null },
  session = null
) {
  const payload = {
    user_id: userId,
    action,
    entity_type: entityType,
    entity_id: entityId !== null && entityId !== undefined ? String(entityId) : null,
    old_values: oldValues,
    new_values: newValues,
    reason,
    ip_address: ipAddress,
  };
  if (session) {
    const [doc] = await ActivityLog.create([payload], { session });
    return doc;
  }
  return ActivityLog.create(payload);
}

async function logMaterialTransaction(
  {
    materialSourceType,
    sourceRollId = null,
    sourcePieceId = null,
    transactionType,
    quantityOrDimensions,
    relatedPrintingRecordId = null,
    relatedPieceId = null,
    reason = '',
    createdBy = null,
  },
  session = null
) {
  const payload = {
    material_source_type: materialSourceType,
    source_roll_id: sourceRollId,
    source_piece_id: sourcePieceId,
    transaction_type: transactionType,
    quantity_or_dimensions: quantityOrDimensions,
    related_printing_record_id: relatedPrintingRecordId,
    related_piece_id: relatedPieceId,
    reason,
    created_by: createdBy,
  };
  if (session) {
    const [doc] = await MaterialTransaction.create([payload], { session });
    return doc;
  }
  return MaterialTransaction.create(payload);
}

module.exports = { logActivity, logMaterialTransaction };
