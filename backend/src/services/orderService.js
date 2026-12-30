'use strict';

const { PrintingRecord, Payment, Customer } = require('../models');
const {
  MATERIAL_SOURCE_TYPE,
  PRINTING_STATUS,
  PRICING_METHOD,
  PAYMENT_RECORD_STATUS,
  PAYMENT_STATUS,
} = require('../config/constants');
const { Decimal, toDecimal, toMoney128, toInches128, toDecimal128 } = require('../utils/decimal');
const { nextPrintingCode, nextCustomerCode } = require('../utils/codeGenerator');
const { withTransaction } = require('../utils/transaction');
const { parsePagination, buildPaginatedResult } = require('../utils/pagination');
const { logActivity } = require('./auditService');
const { computePaymentSummary, syncPrintingRecordPaymentTotals } = require('./paymentService');
const { getModuleConfig } = require('./moduleConfigService');
const AppError = require('../utils/AppError');

/**
 * Parse a free-form size string like "10x10", "10 x 4 ft", "6×4" into optional width_in/length_in/area_sqft.
 * Never throws or blocks entry — if unparseable, stores the raw text cleanly with 0 parsed area.
 */
function parseOptionalSizeText(sizeText) {
  const raw = String(sizeText || '').trim();
  if (!raw) return { size_text: '', width_in: 0, length_in: 0, area_sqft: 0 };

  const match = raw.match(/(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)/);
  if (!match) {
    return { size_text: raw, width_in: 0, length_in: 0, area_sqft: 0 };
  }
  const wFt = toDecimal(match[1]);
  const lFt = toDecimal(match[2]);
  const areaSqFt = wFt.times(lFt).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return {
    size_text: raw,
    width_in: Number(wFt.times(12).toDecimalPlaces(4).toFixed(4)),
    length_in: Number(lFt.times(12).toDecimalPlaces(4).toFixed(4)),
    area_sqft: Number(areaSqFt.toFixed(4)),
  };
}

/**
 * Normalize an array of banner items for a single customer order.
 * Returns normalized banners, a single-column display string (e.g. "10x4 ft, 6x3 ft (x2)"),
 * and summed reference area_sqft.
 */
function normalizeBanners(rawBanners, defaultRollType = '') {
  if (!Array.isArray(rawBanners) || rawBanners.length === 0) {
    return { banners: [], summary_text: '', total_area_sqft: 0 };
  }
  const banners = [];
  let totalArea = new Decimal(0);
  const summaryParts = [];

  for (const item of rawBanners) {
    const sizeText = String(item?.size_text || item?.size || '').trim();
    const note = String(item?.note || '').trim();
    const qty = Math.max(1, parseInt(item?.qty || 1, 10) || 1);
    if (!sizeText && !note) continue;

    const parsed = parseOptionalSizeText(sizeText);
    const lineArea = toDecimal(parsed.area_sqft).times(qty).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    totalArea = totalArea.plus(lineArea);

    banners.push({
      size_text: parsed.size_text,
      qty,
      roll_type: String(item?.roll_type || defaultRollType || '').trim(),
      note,
      area_sqft: Number(lineArea.toFixed(4)),
    });

    if (parsed.size_text) {
      summaryParts.push(qty > 1 ? `${parsed.size_text} (×${qty})` : parsed.size_text);
    } else if (note) {
      summaryParts.push(qty > 1 ? `${note} (×${qty})` : note);
    }
  }

  return {
    banners,
    summary_text: summaryParts.join(', '),
    total_area_sqft: Number(totalArea.toFixed(4)),
  };
}

function buildDatePresetRange({ preset, fromDate, toDate }) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'today') {
    return { start: startOfToday, end: endOfToday };
  }
  if (preset === 'last_7') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 6);
    return { start, end: endOfToday };
  }
  if (preset === 'last_10') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 9);
    return { start, end: endOfToday };
  }
  if (preset === 'last_30') {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 29);
    return { start, end: endOfToday };
  }
  if (preset === 'custom' || fromDate || toDate) {
    const range = {};
    if (fromDate) {
      const s = new Date(fromDate);
      s.setHours(0, 0, 0, 0);
      range.start = s;
    }
    if (toDate) {
      const e = new Date(toDate);
      e.setHours(23, 59, 59, 999);
      range.end = e;
    }
    return range;
  }
  return null;
}

function formatSimpleOrder(doc) {
  const r = doc.toJSON ? doc.toJSON() : { ...doc };
  const total = toDecimal(r.total_amount);
  const paid = toDecimal(r.amount_paid);
  const pending = toDecimal(r.pending_amount);
  const widthFt = Number(toDecimal(r.required_width_in).dividedBy(12).toDecimalPlaces(2).toFixed(2));
  const lenFt = Number(toDecimal(r.required_length_in).dividedBy(12).toDecimalPlaces(2).toFixed(2));
  const sizeDisplay = r.size_text || (widthFt > 0 && lenFt > 0 ? `${widthFt}x${lenFt} ft` : '');

  return {
    id: String(r._id || r.id),
    order_code: r.printing_code,
    printing_code: r.printing_code,
    order_date: r.printing_date,
    due_date: r.due_date || null,
    customer_id: r.customer_id ? String(r.customer_id?._id || r.customer_id) : null,
    customer_name: r.customer_name_snapshot || 'Walk-in Customer',
    customer_phone: r.customer_phone_snapshot || '',
    job_note: r.job_description || '',
    roll_type: r.material_type_name_snapshot || 'White Roll (Normal)',
    size_display: sizeDisplay,
    size_text: r.size_text || sizeDisplay,
    banners: Array.isArray(r.banners) ? r.banners : [],
    custom_fields: r.custom_fields && typeof r.custom_fields === 'object' ? r.custom_fields : {},
    total_area_sqft: Number(toDecimal(r.total_area_sqft).toFixed(4)),
    total_amount: Number(total.toFixed(2)),
    amount_paid: Number(paid.toFixed(2)),
    advance_paid: Number(paid.toFixed(2)),
    pending_amount: Number(pending.toFixed(2)),
    balance_due: Number(pending.toFixed(2)),
    payment_status: r.payment_status,
    status: r.status,
    is_simple_order: Boolean(r.is_simple_order),
    notes: r.notes || '',
    created_by: r.created_by,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

/**
 * Streamlined 1-screen v1 order creation adapted over printing_records + payments.
 * - Accepts freely negotiated total_amount (never blocks if lower/higher than reference rate).
 * - Optional size string (never blocks entry).
 * - Auto-calculates balance/remaining amount as Total - Advance.
 * - Optionally records initial advance payment transaction and writes activity_logs.
 */
async function createSimpleOrder({ payload, userId, ipAddress = null }) {
  const totalAmount = toDecimal(payload.total_amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (totalAmount.isNaN() || totalAmount.isNegative()) {
    throw AppError.badRequest('Please enter a valid total amount (0 or greater).', 'INVALID_AMOUNT');
  }

  const advancePaid = toDecimal(payload.advance_paid ?? payload.amount_paid ?? 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (advancePaid.isNaN() || advancePaid.isNegative()) {
    throw AppError.badRequest('Advance paid cannot be negative.', 'INVALID_PAYMENT');
  }
  if (advancePaid.gt(totalAmount.plus(new Decimal('0.01')))) {
    throw AppError.badRequest(
      `Advance paid (₹${advancePaid.toFixed(2)}) cannot be greater than total amount (₹${totalAmount.toFixed(2)}).`,
      'OVERPAYMENT_NOT_ALLOWED'
    );
  }

  const orderCode = await nextPrintingCode();
  const maybeCustCode = !payload.customer_id && payload.customer_phone ? await nextCustomerCode() : null;
  const moduleCfg = await getModuleConfig();
  const refRate = toDecimal(moduleCfg.reference_rate_per_sqft ?? 10);

  return withTransaction(async (session) => {
    const orderDate = payload.order_date ? new Date(payload.order_date) : new Date();
    const dueDate = payload.due_date ? new Date(payload.due_date) : null;
    const customerName = String(payload.customer_name || 'Walk-in Customer').trim() || 'Walk-in Customer';
    const customerPhone = String(payload.customer_phone || '').trim();

    let customerId = payload.customer_id || null;
    if (!customerId && customerPhone) {
      let existingCustomer = await Customer.findOne({ phone: customerPhone }).session(session);
      if (!existingCustomer && maybeCustCode) {
        const [createdCust] = await Customer.create(
          [
            {
              customer_code: maybeCustCode,
              customer_name: customerName,
              phone: customerPhone,
            },
          ],
          { session }
        );
        existingCustomer = createdCust;
      }
      customerId = existingCustomer?._id || null;
    }

    const defaultRollType = String(payload.roll_type || 'White Roll (Normal)').trim();
    const multi = normalizeBanners(payload.banners, defaultRollType);
    const hasMulti = multi.banners.length > 0;
    const parsedSize = hasMulti
      ? {
          size_text: multi.summary_text,
          width_in: 0,
          length_in: 0,
          area_sqft: multi.total_area_sqft,
        }
      : parseOptionalSizeText(payload.size_text || payload.size_display || '');
    const summary = computePaymentSummary(totalAmount, advancePaid);

    const [record] = await PrintingRecord.create(
      [
        {
          printing_code: orderCode,
          customer_id: customerId,
          customer_name_snapshot: customerName,
          customer_phone_snapshot: customerPhone,
          printing_date: orderDate,
          due_date: dueDate,
          job_description: String(payload.job_note || payload.job_description || '').trim(),
          is_simple_order: true,
          size_text: parsedSize.size_text,
          banners: multi.banners,
          required_width_in: toInches128(parsedSize.width_in),
          required_length_in: toInches128(parsedSize.length_in),
          measurement_unit: 'feet',
          material_type_id: null,
          quality_category_id: null,
          material_type_name_snapshot: defaultRollType,
          quality_category_name_snapshot:
            defaultRollType.toLowerCase().includes('black') ? 'Premium' : 'Normal',
          printing_mode: payload.printing_mode || 'Colour',
          custom_fields:
            payload.custom_fields && typeof payload.custom_fields === 'object'
              ? payload.custom_fields
              : {},
          machine_id: null,
          material_source_type: MATERIAL_SOURCE_TYPE.SIMPLE_ORDER,
          pricing_method: PRICING_METHOD.CUSTOM,
          rate_snapshot: toMoney128(refRate),
          total_area_sqft: toDecimal128(parsedSize.area_sqft, 4),
          running_feet: toDecimal128(parsedSize.length_in / 12, 4),
          total_amount: toMoney128(summary.total_amount),
          amount_paid: toMoney128(summary.amount_paid),
          pending_amount: toMoney128(summary.pending_amount),
          payment_status: summary.payment_status,
          status: PRINTING_STATUS.COMPLETED,
          notes: String(payload.notes || '').trim(),
          created_by: userId,
        },
      ],
      { session }
    );

    if (advancePaid.gt(0)) {
      await Payment.create(
        [
          {
            printing_record_id: record._id,
            customer_id: customerId,
            amount: toMoney128(advancePaid),
            payment_date: orderDate,
            payment_method: payload.payment_method || 'Cash',
            transaction_reference: payload.transaction_reference || '',
            notes: `Advance paid for ${orderCode}`,
            status: PAYMENT_RECORD_STATUS.COMPLETED,
            created_by: userId,
          },
        ],
        { session }
      );
    }

    const formatted = formatSimpleOrder(record);
    await logActivity(
      {
        userId,
        action: 'SIMPLE_ORDER_CREATED',
        entityType: 'printing_record',
        entityId: record._id,
        newValues: formatted,
        ipAddress,
      },
      session
    );

    return formatted;
  });
}

/**
 * List orders & Pending Balances / Dues Recovery Ledger with date presets,
 * customer name/phone search, and summary KPIs.
 */
async function listOrders(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { status: { $ne: PRINTING_STATUS.CANCELLED } };

  if (query.only_dues === 'true' || query.only_dues === true) {
    filter.payment_status = { $in: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.PARTIALLY_PAID] };
  } else if (query.payment_status) {
    filter.payment_status = query.payment_status;
  }

  const dateField = query.date_field === 'due_date' ? 'due_date' : 'printing_date';
  const range = buildDatePresetRange({
    preset: query.preset,
    fromDate: query.from_date,
    toDate: query.to_date,
  });
  if (range && (range.start || range.end)) {
    filter[dateField] = {};
    if (range.start) filter[dateField].$gte = range.start;
    if (range.end) filter[dateField].$lte = range.end;
  }

  if (query.search && String(query.search).trim()) {
    const escaped = String(query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [
      { printing_code: rx },
      { customer_name_snapshot: rx },
      { customer_phone_snapshot: rx },
      { job_description: rx },
    ];
  }

  const SORT_MAP = {
    order_code: 'printing_code',
    printing_code: 'printing_code',
    order_date: 'printing_date',
    printing_date: 'printing_date',
    due_date: 'due_date',
    customer_name: 'customer_name_snapshot',
    roll_type: 'material_type_name_snapshot',
    total_amount: 'total_amount',
    amount_paid: 'amount_paid',
    pending_amount: 'pending_amount',
    payment_status: 'payment_status',
    created_at: 'created_at',
  };
  const sortKey = SORT_MAP[query.sort_by] || dateField;
  const sortDir = String(query.sort_order || 'desc').toLowerCase() === 'asc' ? 1 : -1;

  const [docs, total, allMatching] = await Promise.all([
    PrintingRecord.find(filter)
      .populate('created_by', 'full_name email')
      .sort({ [sortKey]: sortDir, created_at: sortDir })
      .skip(skip)
      .limit(limit)
      .lean(),
    PrintingRecord.countDocuments(filter),
    PrintingRecord.find(filter).select('total_amount amount_paid pending_amount payment_status').lean(),
  ]);

  let totalBilled = new Decimal(0);
  let totalCollected = new Decimal(0);
  let totalPending = new Decimal(0);
  let pendingCount = 0;

  for (const row of allMatching) {
    totalBilled = totalBilled.plus(toDecimal(row.total_amount));
    totalCollected = totalCollected.plus(toDecimal(row.amount_paid));
    totalPending = totalPending.plus(toDecimal(row.pending_amount));
    if (row.payment_status !== PAYMENT_STATUS.PAID) pendingCount += 1;
  }

  return {
    ...buildPaginatedResult(docs.map(formatSimpleOrder), total, page, limit),
    summary: {
      total_orders: allMatching.length,
      pending_orders_count: pendingCount,
      total_billed: Number(totalBilled.toFixed(2)),
      total_collected: Number(totalCollected.toFixed(2)),
      total_pending: Number(totalPending.toFixed(2)),
    },
  };
}

async function getOrderDetails(orderId) {
  const record = await PrintingRecord.findById(orderId)
    .populate('created_by', 'full_name email')
    .lean();
  if (!record) {
    throw AppError.notFound('Order not found.', 'ORDER_NOT_FOUND');
  }
  const payments = await Payment.find({ printing_record_id: record._id })
    .populate('created_by', 'full_name email')
    .sort({ payment_date: -1, created_at: -1 })
    .lean();

  return {
    order: formatSimpleOrder(record),
    payments: payments.map((p) => ({
      id: String(p._id),
      amount: Number(toDecimal(p.amount).toFixed(2)),
      payment_date: p.payment_date,
      payment_method: p.payment_method,
      transaction_reference: p.transaction_reference || '',
      notes: p.notes || '',
      status: p.status,
      collected_by: p.created_by?.full_name || 'Staff',
      created_at: p.created_at,
    })),
  };
}

/**
 * One-click "Collect Remaining Amount" (or partial payment) endpoint.
 * Records a Payment transaction, updates order balance & status atomically,
 * and logs who collected it and when in activity_logs.
 */
async function collectOrderBalance({ orderId, payload, userId, userName = 'Staff', ipAddress = null }) {
  return withTransaction(async (session) => {
    const order = await PrintingRecord.findById(orderId).session(session);
    if (!order) {
      throw AppError.notFound('Order not found.', 'ORDER_NOT_FOUND');
    }
    if (order.status === PRINTING_STATUS.CANCELLED) {
      throw AppError.conflict('Cannot collect payment for a cancelled order.', 'ORDER_CANCELLED');
    }

    const currentPending = toDecimal(order.pending_amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (currentPending.lte(0)) {
      throw AppError.conflict('This order is already fully paid.', 'ALREADY_PAID');
    }

    const amount =
      payload.amount !== undefined && payload.amount !== null && payload.amount !== ''
        ? toDecimal(payload.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : currentPending;

    if (amount.isNaN() || amount.lte(0)) {
      throw AppError.badRequest('Please enter a valid payment amount.', 'INVALID_PAYMENT');
    }
    if (amount.gt(currentPending.plus(new Decimal('0.01')))) {
      throw AppError.badRequest(
        `Amount (₹${amount.toFixed(2)}) exceeds remaining balance (₹${currentPending.toFixed(2)}).`,
        'OVERPAYMENT_NOT_ALLOWED'
      );
    }

    const paymentDate = payload.payment_date ? new Date(payload.payment_date) : new Date();
    const [payment] = await Payment.create(
      [
        {
          printing_record_id: order._id,
          customer_id: order.customer_id || null,
          amount: toMoney128(amount),
          payment_date: paymentDate,
          payment_method: payload.payment_method || 'Cash',
          transaction_reference: payload.transaction_reference || '',
          notes: payload.notes || `Balance collected for ${order.printing_code} by ${userName}`,
          status: PAYMENT_RECORD_STATUS.COMPLETED,
          created_by: userId,
        },
      ],
      { session }
    );

    await syncPrintingRecordPaymentTotals(order._id, session);
    const updatedOrder = await PrintingRecord.findById(order._id).session(session).lean();

    await logActivity(
      {
        userId,
        action: 'BALANCE_COLLECTED',
        entityType: 'payment',
        entityId: payment._id,
        oldValues: {
          order_code: order.printing_code,
          pending_amount: Number(currentPending.toFixed(2)),
          payment_status: order.payment_status,
        },
        newValues: {
          order_code: order.printing_code,
          collected_amount: Number(amount.toFixed(2)),
          collected_by: userName,
          collected_at: paymentDate,
          payment_method: payment.payment_method,
          pending_amount: Number(toDecimal(updatedOrder.pending_amount).toFixed(2)),
          payment_status: updatedOrder.payment_status,
        },
        ipAddress,
      },
      session
    );

    return {
      order: formatSimpleOrder(updatedOrder),
      payment: {
        id: String(payment._id),
        amount: Number(amount.toFixed(2)),
        payment_date: paymentDate,
        payment_method: payment.payment_method,
        collected_by: userName,
      },
    };
  });
}

/**
 * Update a simple order's editable metadata (customer name, phone, job note, size, due date,
 * and optional authorized total adjustment).
 */
async function updateSimpleOrder({ orderId, payload, userId, canAdjustTotal = false, ipAddress = null }) {
  return withTransaction(async (session) => {
    const order = await PrintingRecord.findById(orderId).session(session);
    if (!order) throw AppError.notFound('Order not found.', 'ORDER_NOT_FOUND');

    const oldSnap = formatSimpleOrder(order);

    if (payload.customer_name !== undefined) order.customer_name_snapshot = String(payload.customer_name).trim();
    if (payload.customer_phone !== undefined) order.customer_phone_snapshot = String(payload.customer_phone).trim();
    if (payload.job_note !== undefined) order.job_description = String(payload.job_note).trim();
    if (payload.roll_type !== undefined) {
      order.material_type_name_snapshot = String(payload.roll_type).trim();
      order.quality_category_name_snapshot = String(payload.roll_type).toLowerCase().includes('black')
        ? 'Premium'
        : 'Normal';
    }
    if (payload.order_date !== undefined && payload.order_date) {
      order.printing_date = new Date(payload.order_date);
    }
    if (payload.custom_fields && typeof payload.custom_fields === 'object') {
      order.custom_fields = { ...(order.custom_fields || {}), ...payload.custom_fields };
    }
    if (payload.notes !== undefined) order.notes = String(payload.notes).trim();
    if (payload.due_date !== undefined) order.due_date = payload.due_date ? new Date(payload.due_date) : null;
    if (Array.isArray(payload.banners)) {
      const multi = normalizeBanners(payload.banners, order.material_type_name_snapshot);
      order.banners = multi.banners;
      if (multi.banners.length > 0) {
        order.size_text = multi.summary_text;
        order.required_width_in = toInches128(0);
        order.required_length_in = toInches128(0);
        order.total_area_sqft = toDecimal128(multi.total_area_sqft, 4);
      } else if (payload.size_text !== undefined) {
        const parsed = parseOptionalSizeText(payload.size_text);
        order.size_text = parsed.size_text;
        order.required_width_in = toInches128(parsed.width_in);
        order.required_length_in = toInches128(parsed.length_in);
        order.total_area_sqft = toDecimal128(parsed.area_sqft, 4);
      }
    } else if (payload.size_text !== undefined) {
      const parsed = parseOptionalSizeText(payload.size_text);
      order.size_text = parsed.size_text;
      order.required_width_in = toInches128(parsed.width_in);
      order.required_length_in = toInches128(parsed.length_in);
      order.total_area_sqft = toDecimal128(parsed.area_sqft, 4);
    }

    if (payload.total_amount !== undefined) {
      if (!canAdjustTotal) {
        throw AppError.forbidden('You do not have permission to edit the order total.', 'FORBIDDEN');
      }
      const nextTotal = toDecimal(payload.total_amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      if (nextTotal.isNegative()) {
        throw AppError.badRequest('Total amount cannot be negative.', 'INVALID_AMOUNT');
      }
      order.total_amount = toMoney128(nextTotal);
      const summary = computePaymentSummary(nextTotal, order.amount_paid);
      order.pending_amount = toMoney128(summary.pending_amount);
      order.payment_status = summary.payment_status;
    }

    order.updated_by = userId;
    await order.save({ session });

    const newSnap = formatSimpleOrder(order);
    await logActivity(
      {
        userId,
        action: 'SIMPLE_ORDER_UPDATED',
        entityType: 'printing_record',
        entityId: order._id,
        oldValues: oldSnap,
        newValues: newSnap,
        reason: payload.reason || null,
        ipAddress,
      },
      session
    );

    return newSnap;
  });
}

/**
 * ADMIN-ONLY: Permanently delete a customer order and its linked payment records.
 * Writes an ORDER_DELETED_BY_ADMIN audit snapshot so deletion itself stays traceable.
 */
async function deleteOrderByAdmin({ orderId, reason = 'Deleted by admin', userId, ipAddress = null }) {
  return withTransaction(async (session) => {
    const order = await PrintingRecord.findById(orderId).session(session);
    if (!order) {
      throw AppError.notFound('Order not found.', 'ORDER_NOT_FOUND');
    }

    const snapshot = formatSimpleOrder(order);
    const payments = await Payment.find({ printing_record_id: order._id }).session(session).lean();

    await Payment.deleteMany({ printing_record_id: order._id }, { session });
    await PrintingRecord.deleteOne({ _id: order._id }, { session });

    await logActivity(
      {
        userId,
        action: 'ORDER_DELETED_BY_ADMIN',
        entityType: 'printing_record',
        entityId: order._id,
        oldValues: { ...snapshot, deleted_payments_count: payments.length },
        newValues: null,
        reason: String(reason || 'Deleted by admin').trim(),
        ipAddress,
      },
      session
    );

    return {
      deleted_order_code: snapshot.order_code,
      deleted_payments_count: payments.length,
    };
  });
}

module.exports = {
  parseOptionalSizeText,
  normalizeBanners,
  formatSimpleOrder,
  createSimpleOrder,
  listOrders,
  getOrderDetails,
  collectOrderBalance,
  updateSimpleOrder,
  deleteOrderByAdmin,
};
