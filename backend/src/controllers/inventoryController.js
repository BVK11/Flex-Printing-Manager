'use strict';

const asyncHandler = require('../utils/asyncHandler');
const rollService = require('../services/rollService');
const leftoverService = require('../services/leftoverService');
const cuttingService = require('../services/cuttingService');
const { toInches, parseDimensionPair } = require('../utils/units');

// ─── ROLLS ────────────────────────────────────────────────────────────────────

const createRoll = asyncHandler(async (req, res) => {
  const roll = await rollService.createRoll({
    payload: req.body,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: roll });
});

const listRolls = asyncHandler(async (req, res) => {
  const result = await rollService.listRolls(req.query);
  res.status(200).json({ success: true, data: result });
});

const getRollDetails = asyncHandler(async (req, res) => {
  const result = await rollService.getRollDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
});

const updateRoll = asyncHandler(async (req, res) => {
  const roll = await rollService.updateRoll({
    rollId: req.params.id,
    payload: req.body,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: roll });
});

const adjustRollStock = asyncHandler(async (req, res) => {
  const newRemainingLengthIn =
    req.body.new_remaining_length_in !== undefined
      ? req.body.new_remaining_length_in
      : req.body.new_remaining_length === 0
      ? 0
      : toInches({ value: req.body.new_remaining_length, unit: req.body.measurement_unit || 'feet' });

  const roll = await rollService.adjustRollStock({
    rollId: req.params.id,
    newRemainingLengthIn,
    reason: req.body.reason,
    status: req.body.status,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: roll });
});

// ─── LEFTOVERS ────────────────────────────────────────────────────────────────

const searchLeftovers = asyncHandler(async (req, res) => {
  const src = Object.keys(req.body || {}).length ? req.body : req.query;
  const { widthIn, lengthIn, unit } = parseDimensionPair(src, 'required_width', 'required_length');
  const allowRotation =
    src.allow_rotation === true || String(src.allow_rotation).toLowerCase() === 'true';

  const result = await cuttingService.searchLeftoversAndSuggestRolls({
    reqWidthIn: widthIn,
    reqLengthIn: lengthIn,
    materialTypeId: src.material_type_id,
    qualityCategoryId: src.quality_category_id,
    allowRotation,
    machineId: src.machine_id || null,
    preferredUnit: unit,
    cutStrategy: src.cut_strategy || 'vertical',
  });

  res.status(200).json({ success: true, data: result });
});

const createLeftover = asyncHandler(async (req, res) => {
  const piece = await leftoverService.createManualLeftover({
    payload: req.body,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: piece });
});

const listLeftovers = asyncHandler(async (req, res) => {
  const result = await leftoverService.listLeftovers(req.query);
  res.status(200).json({ success: true, data: result });
});

const getLeftoverDetails = asyncHandler(async (req, res) => {
  const result = await leftoverService.getLeftoverDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
});

const reserveLeftover = asyncHandler(async (req, res) => {
  const piece = await leftoverService.reserveLeftover({
    pieceId: req.params.id,
    printingRecordId: req.body.printing_record_id || null,
    reason: req.body.reason || '',
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: piece });
});

const releaseLeftover = asyncHandler(async (req, res) => {
  const piece = await leftoverService.releaseLeftover({
    pieceId: req.params.id,
    reason: req.body?.reason || '',
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: piece });
});

const updateLeftover = asyncHandler(async (req, res) => {
  const piece = await leftoverService.updateLeftover({
    pieceId: req.params.id,
    payload: req.body,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: piece });
});

const scrapLeftover = asyncHandler(async (req, res) => {
  const piece = await leftoverService.markLeftoverScrapOrDamaged({
    pieceId: req.params.id,
    status: req.body.status,
    reason: req.body.reason,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: piece });
});

const recordStandaloneScrap = asyncHandler(async (req, res) => {
  const tx = await leftoverService.recordStandaloneScrap({
    payload: req.body,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: tx });
});

module.exports = {
  createRoll,
  listRolls,
  getRollDetails,
  updateRoll,
  adjustRollStock,
  searchLeftovers,
  createLeftover,
  listLeftovers,
  getLeftoverDetails,
  reserveLeftover,
  releaseLeftover,
  updateLeftover,
  scrapLeftover,
  recordStandaloneScrap,
};
