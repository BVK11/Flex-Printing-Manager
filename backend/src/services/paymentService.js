'use strict';

const { Payment, PrintingRecord } = require('../models');
const {
  PAYMENT_STATUS,
  PAYMENT_RECORD_STATUS,
  PRD_MESSAGES,
} = require('../config/constants');
const { Decimal, toDecimal, toMoney128 } = require('../utils/decimal');
const { withTransaction } = require('../utils/transaction');
const { parsePagination, buildPaginatedResult } = require('../utils/pagination');
const { logActivity } = require('./auditService');
const AppError = require('../utils/AppError');

/**
 * Compute payment_status and pending_amount accurately from total and paid.
 */
function computePaymentSummary(totalAmount, amountPaid) {
  const total = toDecimal(totalAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const paid = toDecimal(amountPaid).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const pending = total.minus(paid).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  let status = PAYMENT_STATUS.PENDING;
  if (paid.gte(total) && total.gt(0)) {
    status = PAYMENT_STATUS.PAID;
  } else if (paid.gt(0)) {
    status = PAYMENT_STATUS.PARTIALLY_PAID;
  } else if (total.eq(0)) {
    status = PAYMENT_STATUS.PAID;
  }

  return {
    total_amount: total,
    amount_paid: paid,
    pending_amount: pending.isNegative() ? new Decimal(0) : pending,
    payment_status: status,
  };
}

/**
 * Re-aggregate all Completed payments for a printing record and update its roll-up fields.
 */
async function syncPrintingRecordPaymentTotals(printingRecordId, session = null) {
  const recQuery = PrintingRecord.findById(printingRecordId);
  const payQuery = Payment.find({
    printing_record_id: printingRecordId,
    status: PAYMENT_RECORD_STATUS.COMPLETED,
  });
  if (session) {
    recQuery.session(session);
    payQuery.session(session);
  }
  const [record, payments] = await Promise.all([recQuery, payQuery.lean()]);
  if (!record) return null;

  const totalPaid = payments.reduce(
    (sum, p) => sum.plus(toDecimal(p.amount)),
    new Decimal(0)
  );
  const summary = computePaymentSummary(record.total_amount, totalPaid);

  record.amount_paid = toMoney128(summary.amount_paid);
  record.pending_amount = toMoney128(summary.pending_amount);
  record.payment_status = summary.payment_status;
  await record.save({ session });
  return summary;
}

async function recordPayment({ payload, userId, ipAddress = null }) {
  const amount = toDecimal(payload.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  if (amount.isNaN() || amount.lte(0)) {
    throw AppError.badRequest(PRD_MESSAGES.INVALID_PAYMENT, 'INVALID_PAYMENT');
  }

  return withTransaction(async (session) => {
    const job = await PrintingRecord.findById(payload.printing_record_id).session(session);
    if (!job) {
      throw AppError.notFound('Printing record not found.', 'PRINTING_RECORD_NOT_FOUND');
    }

    const currentPending = toDecimal(job.pending_amount);
    if (payload.allow_overpayment !== true && amount.gt(currentPending.plus(new Decimal('0.01')))) {
      throw AppError.badRequest(
        `Payment amount (₹${amount.toFixed(2)}) exceeds pending balance (₹${currentPending.toFixed(2)}).`,
        'OVERPAYMENT_NOT_ALLOWED'
      );
    }

    const [payment] = await Payment.create(
      [
        {
          printing_record_id: job._id,
          customer_id: payload.customer_id || job.customer_id || null,
          amount: toMoney128(amount),
          payment_date: payload.payment_date ? new Date(payload.payment_date) : new Date(),
          payment_method: payload.payment_method || 'Cash',
          transaction_reference: payload.transaction_reference || '',
          notes: payload.notes || '',
          status: PAYMENT_RECORD_STATUS.COMPLETED,
          created_by: userId,
        },
      ],
      { session }
    );

    const summary = await syncPrintingRecordPaymentTotals(job._id, session);

    await logActivity(
      {
        userId,
        action: 'PAYMENT_RECORDED',
        entityType: 'payment',
        entityId: payment._id,
        newValues: {
          printing_record_id: String(job._id),
          amount: Number(amount.toFixed(2)),
          payment_method: payment.payment_method,
          payment_status: summary.payment_status,
          pending_amount: Number(summary.pending_amount.toFixed(2)),
        },
        ipAddress,
      },
      session
    );

    return {
      payment: payment.toJSON(),
      job_payment_summary: {
        total_amount: Number(summary.total_amount.toFixed(2)),
        amount_paid: Number(summary.amount_paid.toFixed(2)),
        pending_amount: Number(summary.pending_amount.toFixed(2)),
        payment_status: summary.payment_status,
      },
    };
  });
}

async function voidPayment({ paymentId, reason, userId, ipAddress = null }) {
  if (!reason || !String(reason).trim()) {
    throw AppError.badRequest('A reason is required to void a payment.', 'REASON_REQUIRED');
  }

  return withTransaction(async (session) => {
    const payment = await Payment.findById(paymentId).session(session);
    if (!payment) {
      throw AppError.notFound('Payment record not found.', 'PAYMENT_NOT_FOUND');
    }
    if (payment.status !== PAYMENT_RECORD_STATUS.COMPLETED) {
      throw AppError.conflict('Payment has already been voided or refunded.', 'PAYMENT_ALREADY_VOIDED');
    }

    const oldStatus = payment.status;
    payment.status = PAYMENT_RECORD_STATUS.VOIDED;
    payment.void_reason = String(reason).trim();
    await payment.save({ session });

    const summary = await syncPrintingRecordPaymentTotals(payment.printing_record_id, session);

    await logActivity(
      {
        userId,
        action: 'PAYMENT_VOIDED',
        entityType: 'payment',
        entityId: payment._id,
        oldValues: { status: oldStatus, amount: Number(toDecimal(payment.amount).toFixed(2)) },
        newValues: {
          status: payment.status,
          job_pending_amount: Number(summary.pending_amount.toFixed(2)),
          job_payment_status: summary.payment_status,
        },
        reason: String(reason).trim(),
        ipAddress,
      },
      session
    );

    return { payment: payment.toJSON(), job_payment_summary: summary };
  });
}

async function updatePayment({ paymentId, payload, userId, ipAddress = null }) {
  return withTransaction(async (session) => {
    const payment = await Payment.findById(paymentId).session(session);
    if (!payment) {
      throw AppError.notFound('Payment record not found.', 'PAYMENT_NOT_FOUND');
    }
    if (payment.status !== PAYMENT_RECORD_STATUS.COMPLETED) {
      throw AppError.conflict('Only completed payments can be edited.', 'PAYMENT_NOT_EDITABLE');
    }

    const oldValues = {
      amount: Number(toDecimal(payment.amount).toFixed(2)),
      payment_method: payment.payment_method,
      payment_date: payment.payment_date,
      transaction_reference: payment.transaction_reference,
      notes: payment.notes,
    };

    if (payload.amount !== undefined) {
      const nextAmt = toDecimal(payload.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      if (nextAmt.isNaN() || nextAmt.lte(0)) {
        throw AppError.badRequest(PRD_MESSAGES.INVALID_PAYMENT, 'INVALID_PAYMENT');
      }
      payment.amount = toMoney128(nextAmt);
    }
    if (payload.payment_method !== undefined) payment.payment_method = String(payload.payment_method).trim();
    if (payload.payment_date !== undefined && payload.payment_date) {
      payment.payment_date = new Date(payload.payment_date);
    }
    if (payload.transaction_reference !== undefined) {
      payment.transaction_reference = String(payload.transaction_reference).trim();
    }
    if (payload.notes !== undefined) payment.notes = String(payload.notes).trim();

    await payment.save({ session });
    const summary = await syncPrintingRecordPaymentTotals(payment.printing_record_id, session);

    await logActivity(
      {
        userId,
        action: 'PAYMENT_EDITED',
        entityType: 'payment',
        entityId: payment._id,
        oldValues,
        newValues: {
          amount: Number(toDecimal(payment.amount).toFixed(2)),
          payment_method: payment.payment_method,
          payment_date: payment.payment_date,
          transaction_reference: payment.transaction_reference,
          notes: payment.notes,
          job_pending_amount: Number(summary.pending_amount.toFixed(2)),
          job_payment_status: summary.payment_status,
        },
        reason: payload.reason || 'Payment updated by admin',
        ipAddress,
      },
      session
    );

    return {
      payment: {
        ...payment.toJSON(),
        amount: Number(toDecimal(payment.amount).toFixed(2)),
      },
      job_payment_summary: {
        total_amount: Number(summary.total_amount.toFixed(2)),
        amount_paid: Number(summary.amount_paid.toFixed(2)),
        pending_amount: Number(summary.pending_amount.toFixed(2)),
        payment_status: summary.payment_status,
      },
    };
  });
}

function resolvePaymentDateRange({ preset, date, from_date, to_date }) {
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (date) {
    const picked = new Date(date);
    if (!Number.isNaN(picked.getTime())) {
      return { start: startOfDay(picked), end: endOfDay(picked) };
    }
  }
  if (preset === 'today') return { start: startOfDay(now), end: endOfDay(now) };
  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return { start: startOfDay(y), end: endOfDay(y) };
  }
  if (preset === 'last_7') {
    const s = startOfDay(now);
    s.setDate(s.getDate() - 6);
    return { start: s, end: endOfDay(now) };
  }
  if (preset === 'last_10') {
    const s = startOfDay(now);
    s.setDate(s.getDate() - 9);
    return { start: s, end: endOfDay(now) };
  }
  if (preset === 'last_30') {
    const s = startOfDay(now);
    s.setDate(s.getDate() - 29);
    return { start: s, end: endOfDay(now) };
  }
  if (from_date || to_date) {
    const range = {};
    if (from_date) range.start = startOfDay(new Date(from_date));
    if (to_date) range.end = endOfDay(new Date(to_date));
    return range;
  }
  return null;
}

function summarizeByMethod(docs) {
  let total = new Decimal(0);
  const byMethod = { Cash: new Decimal(0), UPI: new Decimal(0), 'Bank transfer': new Decimal(0) };
  let count = 0;

  for (const p of docs) {
    if (p.status !== PAYMENT_RECORD_STATUS.COMPLETED) continue;
    const amt = toDecimal(p.amount);
    total = total.plus(amt);
    count += 1;
    const method = p.payment_method || 'Other';
    if (!byMethod[method]) byMethod[method] = new Decimal(0);
    byMethod[method] = byMethod[method].plus(amt);
  }

  return {
    total: Number(total.toFixed(2)),
    count,
    by_method: Object.fromEntries(
      Object.entries(byMethod).map(([k, v]) => [k, Number(v.toFixed(2))])
    ),
  };
}

async function listPayments(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.printing_record_id) filter.printing_record_id = query.printing_record_id;
  if (query.customer_id) filter.customer_id = query.customer_id;
  if (query.payment_method) filter.payment_method = query.payment_method;
  if (query.status) filter.status = query.status;

  const range = resolvePaymentDateRange(query);
  if (range && (range.start || range.end)) {
    filter.payment_date = {};
    if (range.start) filter.payment_date.$gte = range.start;
    if (range.end) filter.payment_date.$lte = range.end;
  }

  const sortField = ['payment_date', 'amount', 'payment_method', 'created_at'].includes(query.sort_by)
    ? query.sort_by
    : 'payment_date';
  const sortOrder = String(query.sort_order || 'desc').toLowerCase() === 'asc' ? 1 : -1;

  const todayRange = resolvePaymentDateRange({ preset: 'today' });

  const [allInFilter, todayPayments, allPendingOrders] = await Promise.all([
    Payment.find(filter)
      .populate('printing_record_id', 'printing_code customer_name_snapshot customer_phone_snapshot total_amount pending_amount payment_status')
      .populate('customer_id', 'customer_code customer_name phone')
      .populate('created_by', 'full_name email')
      .sort({ [sortField]: sortOrder, created_at: sortOrder })
      .lean(),
    Payment.find({
      status: PAYMENT_RECORD_STATUS.COMPLETED,
      payment_date: { $gte: todayRange.start, $lte: todayRange.end },
    }).select('amount payment_method status').lean(),
    PrintingRecord.find({
      status: { $ne: 'Cancelled' },
      pending_amount: { $gt: 0 },
    }).select('pending_amount printing_date').lean(),
  ]);

  // Optional search across customer name, phone, order ID, or transaction reference
  const searchStr = String(query.search || '').trim().toLowerCase();
  const filteredDocs = searchStr
    ? allInFilter.filter((p) => {
        const hay = [
          p.printing_record_id?.printing_code,
          p.printing_record_id?.customer_name_snapshot,
          p.printing_record_id?.customer_phone_snapshot,
          p.customer_id?.customer_name,
          p.customer_id?.phone,
          p.transaction_reference,
          p.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(searchStr);
      })
    : allInFilter;

  const periodStats = summarizeByMethod(filteredDocs);
  const todayStats = summarizeByMethod(todayPayments);

  const totalBalanceToReceive = allPendingOrders.reduce(
    (s, o) => s.plus(toDecimal(o.pending_amount)),
    new Decimal(0)
  );
  const periodPendingOrders = range
    ? allPendingOrders.filter((o) => {
        const d = new Date(o.printing_date);
        if (range.start && d < range.start) return false;
        if (range.end && d > range.end) return false;
        return true;
      })
    : allPendingOrders;
  const periodBalanceToReceive = periodPendingOrders.reduce(
    (s, o) => s.plus(toDecimal(o.pending_amount)),
    new Decimal(0)
  );

  const total = filteredDocs.length;
  const paged = filteredDocs.slice(skip, skip + limit);

  return {
    ...buildPaginatedResult(
      paged.map((p) => ({
        ...p,
        id: String(p._id),
        amount: Number(toDecimal(p.amount).toFixed(2)),
        collected_by_name: p.created_by?.full_name || 'Staff',
        customer_display_name:
          p.customer_id?.customer_name ||
          p.printing_record_id?.customer_name_snapshot ||
          'Walk-in Customer',
        customer_display_phone:
          p.customer_id?.phone || p.printing_record_id?.customer_phone_snapshot || '',
      })),
      total,
      page,
      limit
    ),
    summary: {
      total_received: periodStats.total,
      payments_count: periodStats.count,
      by_method: periodStats.by_method,
      today_received: todayStats.total,
      today_count: todayStats.count,
      today_by_method: todayStats.by_method,
      total_balance_to_receive: Number(totalBalanceToReceive.toFixed(2)),
      pending_orders_count: allPendingOrders.length,
      period_balance_to_receive: Number(periodBalanceToReceive.toFixed(2)),
    },
  };
}

module.exports = {
  computePaymentSummary,
  syncPrintingRecordPaymentTotals,
  recordPayment,
  updatePayment,
  voidPayment,
  listPayments,
};
