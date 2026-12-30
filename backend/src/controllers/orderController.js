'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { PERMISSIONS } = require('../config/constants');
const moduleConfigService = require('../services/moduleConfigService');
const orderService = require('../services/orderService');

// ─── Module Feature Flags & Order Field Config ────────────────────────────────

const getModules = asyncHandler(async (_req, res) => {
  const [modules, orderFields] = await Promise.all([
    moduleConfigService.getModuleConfig({ bypassCache: true }),
    moduleConfigService.getOrderFieldsConfig(),
  ]);
  res.status(200).json({
    success: true,
    data: {
      modules,
      labels: moduleConfigService.MODULE_LABELS,
      order_fields: orderFields,
    },
  });
});

const patchModules = asyncHandler(async (req, res) => {
  const updated = await moduleConfigService.updateModuleConfig({
    updates: req.body || {},
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({
    success: true,
    data: {
      modules: updated,
      labels: moduleConfigService.MODULE_LABELS,
    },
  });
});

const getOrderFields = asyncHandler(async (_req, res) => {
  const fields = await moduleConfigService.getOrderFieldsConfig();
  res.status(200).json({ success: true, data: fields });
});

const patchOrderFields = asyncHandler(async (req, res) => {
  const fields = Array.isArray(req.body?.fields) ? req.body.fields : req.body;
  const updated = await moduleConfigService.updateOrderFieldsConfig({
    fields: Array.isArray(fields) ? fields : [],
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: updated });
});

// ─── Streamlined v1 Orders & Balance Recovery Ledger ──────────────────────────

const listOrders = asyncHandler(async (req, res) => {
  const data = await orderService.listOrders(req.query);
  res.status(200).json({ success: true, data });
});

const getOrder = asyncHandler(async (req, res) => {
  const data = await orderService.getOrderDetails(req.params.id);
  res.status(200).json({ success: true, data });
});

const createOrder = asyncHandler(async (req, res) => {
  const data = await orderService.createSimpleOrder({
    payload: req.body,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data });
});

const updateOrder = asyncHandler(async (req, res) => {
  const canAdjustTotal =
    req.user.permissions.has(PERMISSIONS.PRINTING_OVERRIDE_PRICE) ||
    req.user.permissions.has(PERMISSIONS.PRICING_MANAGE) ||
    req.user.permissions.has(PERMISSIONS.SETTINGS_MANAGE);
  const data = await orderService.updateSimpleOrder({
    orderId: req.params.id,
    payload: req.body,
    userId: req.user.id,
    canAdjustTotal,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
});

const collectBalance = asyncHandler(async (req, res) => {
  const data = await orderService.collectOrderBalance({
    orderId: req.params.id,
    payload: req.body || {},
    userId: req.user.id,
    userName: req.user.full_name || req.user.email,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
});

const deleteOrder = asyncHandler(async (req, res) => {
  const data = await orderService.deleteOrderByAdmin({
    orderId: req.params.id,
    reason: req.body?.reason || req.query?.reason || 'Deleted by admin',
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data });
});

module.exports = {
  getModules,
  patchModules,
  getOrderFields,
  patchOrderFields,
  listOrders,
  getOrder,
  createOrder,
  updateOrder,
  collectBalance,
  deleteOrder,
};
