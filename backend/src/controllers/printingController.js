'use strict';

const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../config/constants');
const printingService = require('../services/printingService');
const paymentService = require('../services/paymentService');
const reportService = require('../services/reportService');
const { sendExportResponse } = require('../utils/exportHelper');

// ─── PRINTING JOBS ────────────────────────────────────────────────────────────

const createPrintingJob = asyncHandler(async (req, res) => {
  const result = await printingService.createPrintingJob({
    payload: req.body,
    userId: req.user.id,
    userPermissions: req.user.permissions,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: result });
});

const listPrintingRecords = asyncHandler(async (req, res) => {
  const result = await printingService.listPrintingRecords(req.query);
  res.status(200).json({ success: true, data: result });
});

const getPrintingRecordDetails = asyncHandler(async (req, res) => {
  const result = await printingService.getPrintingRecordDetails(req.params.id);
  res.status(200).json({ success: true, data: result });
});

const editPrintingJob = asyncHandler(async (req, res) => {
  const result = await printingService.editPrintingJob({
    recordId: req.params.id,
    payload: req.body,
    userId: req.user.id,
    userPermissions: req.user.permissions,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: result });
});

const cancelPrintingJob = asyncHandler(async (req, res) => {
  const result = await printingService.cancelPrintingJob({
    recordId: req.params.id,
    reason: req.body?.reason,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: result });
});

// ─── PAYMENTS ─────────────────────────────────────────────────────────────────

const createPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.recordPayment({
    payload: req.body,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: result });
});

const listPayments = asyncHandler(async (req, res) => {
  const result = await paymentService.listPayments(req.query);
  res.status(200).json({ success: true, data: result });
});

const updatePayment = asyncHandler(async (req, res) => {
  const result = await paymentService.updatePayment({
    paymentId: req.params.id,
    payload: req.body || {},
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: result });
});

const voidPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.voidPayment({
    paymentId: req.params.id,
    reason: req.body.reason,
    userId: req.user.id,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: result });
});

// ─── DASHBOARD & REPORTS ──────────────────────────────────────────────────────

const getDashboard = asyncHandler(async (req, res) => {
  const includeFinancial = req.user.permissions.has(PERMISSIONS.DASHBOARD_VIEW_FINANCIAL);
  const data = await reportService.getDashboardSummary({ includeFinancial });
  res.status(200).json({ success: true, data });
});

const getDailyReport = asyncHandler(async (req, res) => {
  const includeFinancial = req.user.permissions.has(PERMISSIONS.REPORTS_FINANCIAL);
  const data = await reportService.generatePeriodReport({
    type: 'daily',
    date: req.query.date,
    includeFinancial,
  });
  res.status(200).json({ success: true, data });
});

const getWeeklyReport = asyncHandler(async (req, res) => {
  const includeFinancial = req.user.permissions.has(PERMISSIONS.REPORTS_FINANCIAL);
  const data = await reportService.generatePeriodReport({
    type: 'weekly',
    date: req.query.date,
    fromDate: req.query.from_date,
    toDate: req.query.to_date,
    includeFinancial,
  });
  res.status(200).json({ success: true, data });
});

const getMonthlyReport = asyncHandler(async (req, res) => {
  const includeFinancial = req.user.permissions.has(PERMISSIONS.REPORTS_FINANCIAL);
  const data = await reportService.generatePeriodReport({
    type: 'monthly',
    date: req.query.date,
    fromDate: req.query.from_date,
    toDate: req.query.to_date,
    includeFinancial,
  });
  res.status(200).json({ success: true, data });
});

const getRollUsageReport = asyncHandler(async (_req, res) => {
  const data = await reportService.generateRollUsageReport();
  res.status(200).json({ success: true, data });
});

const getLeftoverReport = asyncHandler(async (_req, res) => {
  const data = await reportService.generateLeftoverReport();
  res.status(200).json({ success: true, data });
});

const getMachineReport = asyncHandler(async (req, res) => {
  const includeFinancial = req.user.permissions.has(PERMISSIONS.REPORTS_FINANCIAL);
  const data = await reportService.generateMachineReport({ includeFinancial });
  res.status(200).json({ success: true, data });
});

const exportData = asyncHandler(async (req, res) => {
  const entity = req.params.entity;
  const format = req.query.format || 'csv';
  const dataset = await reportService.getExportDataset(entity);
  if (!dataset) {
    throw AppError.badRequest(
      `Unsupported export entity "${entity}". Allowed: printing_records, rolls, leftovers, customers, payments, expenses.`,
      'INVALID_EXPORT_ENTITY'
    );
  }
  return sendExportResponse(res, {
    format,
    filename: `flexprint_${entity}_${new Date().toISOString().slice(0, 10)}`,
    sheetName: dataset.sheetName,
    columns: dataset.columns,
    rows: dataset.rows,
  });
});

module.exports = {
  createPrintingJob,
  listPrintingRecords,
  getPrintingRecordDetails,
  editPrintingJob,
  cancelPrintingJob,
  createPayment,
  listPayments,
  updatePayment,
  voidPayment,
  getDashboard,
  getDailyReport,
  getWeeklyReport,
  getMonthlyReport,
  getRollUsageReport,
  getLeftoverReport,
  getMachineReport,
  exportData,
};
