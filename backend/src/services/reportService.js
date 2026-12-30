'use strict';

const {
  FlexRoll,
  LeftoverPiece,
  PrintingRecord,
  Payment,
  Expense,
  Machine,
  User,
  MaterialTransaction,
  Customer,
} = require('../models');
const {
  ROLL_STATUS,
  LEFTOVER_STATUS,
  PRINTING_STATUS,
  PAYMENT_RECORD_STATUS,
  ACCOUNT_STATUS,
  TRANSACTION_TYPE,
} = require('../config/constants');
const { Decimal, toDecimal } = require('../utils/decimal');
const { calcAreaSqFt, inchesToFeet } = require('../utils/units');

function getPeriodRange({ type, date, fromDate, toDate }) {
  if (fromDate && toDate) {
    const start = new Date(fromDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(toDate);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  const base = date ? new Date(date) : new Date();
  if (type === 'daily') {
    const start = new Date(base);
    start.setHours(0, 0, 0, 0);
    const end = new Date(base);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  if (type === 'weekly') {
    const start = new Date(base);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 6);
    const end = new Date(base);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  // monthly
  const start = new Date(base.getFullYear(), base.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(base.getFullYear(), base.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

async function getDashboardSummary({ includeFinancial = false } = {}) {
  const now = new Date();
  const todayRange = getPeriodRange({ type: 'daily', date: now });
  const monthRange = getPeriodRange({ type: 'monthly', date: now });

  const [
    totalRolls,
    activeRolls,
    completedRolls,
    availableLeftovers,
    totalJobs,
    todayJobs,
    totalMachines,
    activeEmployees,
    recentJobs,
    activeRollsList,
    recentLeftovers,
    lowStockRolls,
  ] = await Promise.all([
    FlexRoll.countDocuments(),
    FlexRoll.countDocuments({ status: ROLL_STATUS.ACTIVE }),
    FlexRoll.countDocuments({ status: ROLL_STATUS.COMPLETED }),
    LeftoverPiece.find({ status: LEFTOVER_STATUS.AVAILABLE, is_scrap: false }).select('area_sqft').lean(),
    PrintingRecord.countDocuments({ status: { $ne: PRINTING_STATUS.CANCELLED } }),
    PrintingRecord.countDocuments({
      status: { $ne: PRINTING_STATUS.CANCELLED },
      printing_date: { $gte: todayRange.start, $lte: todayRange.end },
    }),
    Machine.countDocuments(),
    User.countDocuments({ account_status: ACCOUNT_STATUS.ACTIVE }),
    PrintingRecord.find({ status: { $ne: PRINTING_STATUS.CANCELLED } })
      .sort({ printing_date: -1, created_at: -1 })
      .limit(10)
      .select('printing_code customer_name_snapshot material_type_name_snapshot total_area_sqft total_amount payment_status printing_date status')
      .lean(),
    FlexRoll.find({ status: ROLL_STATUS.ACTIVE })
      .populate('material_type_id', 'name')
      .populate('quality_category_id', 'name')
      .sort({ updated_at: -1 })
      .limit(10)
      .lean(),
    LeftoverPiece.find({ is_scrap: false })
      .sort({ updated_at: -1 })
      .limit(10)
      .select('piece_code width_in length_in area_sqft status updated_at')
      .lean(),
    FlexRoll.find({ status: ROLL_STATUS.ACTIVE }).select('roll_code original_length_in remaining_length_in width_in').lean(),
  ]);

  const availableLeftoverAreaSqFt = availableLeftovers.reduce(
    (sum, p) => sum.plus(toDecimal(p.area_sqft)),
    new Decimal(0)
  );

  const lowStockAlerts = lowStockRolls
    .filter((r) => {
      const orig = toDecimal(r.original_length_in);
      const rem = toDecimal(r.remaining_length_in);
      return orig.gt(0) && rem.dividedBy(orig).lte(new Decimal('0.2'));
    })
    .map((r) => ({
      roll_code: r.roll_code,
      remaining_length_in: Number(toDecimal(r.remaining_length_in).toFixed(4)),
      original_length_in: Number(toDecimal(r.original_length_in).toFixed(4)),
    }));

  const result = {
    cards: {
      total_rolls_purchased: totalRolls,
      active_rolls: activeRolls,
      completed_rolls: completedRolls,
      total_reusable_leftover_pieces: availableLeftovers.length,
      total_available_leftover_area_sqft: Number(availableLeftoverAreaSqFt.toFixed(4)),
      total_printing_jobs: totalJobs,
      jobs_completed_today: todayJobs,
      total_machines: totalMachines,
      active_employees: activeEmployees,
    },
    low_stock_alerts: lowStockAlerts,
    active_rolls: activeRollsList,
    recent_leftovers: recentLeftovers,
    recent_printing_jobs: recentJobs,
  };

  if (includeFinancial) {
    const [todayJobsDocs, monthJobsDocs, allPendingJobs, purchaseExpenses, allExpenses] = await Promise.all([
      PrintingRecord.find({
        status: { $ne: PRINTING_STATUS.CANCELLED },
        printing_date: { $gte: todayRange.start, $lte: todayRange.end },
      }).select('total_amount').lean(),
      PrintingRecord.find({
        status: { $ne: PRINTING_STATUS.CANCELLED },
        printing_date: { $gte: monthRange.start, $lte: monthRange.end },
      }).select('total_amount').lean(),
      PrintingRecord.find({
        status: { $ne: PRINTING_STATUS.CANCELLED },
        pending_amount: { $gt: 0 },
      }).select('pending_amount').lean(),
      FlexRoll.find().select('purchase_price').lean(),
      Expense.find({ expense_date: { $gte: monthRange.start, $lte: monthRange.end } }).select('amount').lean(),
    ]);

    const todayRevenue = todayJobsDocs.reduce((s, j) => s.plus(toDecimal(j.total_amount)), new Decimal(0));
    const monthlyRevenue = monthJobsDocs.reduce((s, j) => s.plus(toDecimal(j.total_amount)), new Decimal(0));
    const pendingPayments = allPendingJobs.reduce((s, j) => s.plus(toDecimal(j.pending_amount)), new Decimal(0));
    const materialPurchaseExpenses = purchaseExpenses.reduce((s, r) => s.plus(toDecimal(r.purchase_price)), new Decimal(0));
    const monthlyExpenses = allExpenses.reduce((s, e) => s.plus(toDecimal(e.amount)), new Decimal(0));

    result.financial = {
      today_printing_revenue: Number(todayRevenue.toFixed(2)),
      monthly_printing_revenue: Number(monthlyRevenue.toFixed(2)),
      pending_customer_payments: Number(pendingPayments.toFixed(2)),
      material_purchase_expenses: Number(materialPurchaseExpenses.toFixed(2)),
      monthly_recorded_expenses: Number(monthlyExpenses.toFixed(2)),
      estimated_monthly_net_cash_label:
        'Estimate only (Monthly printing revenue minus recorded expenses in the period; excludes unrecorded overheads).',
      estimated_monthly_revenue_minus_expenses: Number(monthlyRevenue.minus(monthlyExpenses).toFixed(2)),
    };
  }

  return result;
}

async function generatePeriodReport({ type = 'daily', date, fromDate, toDate, includeFinancial = true }) {
  const { start, end } = getPeriodRange({ type, date, fromDate, toDate });

  const [jobs, payments, rollsPurchased, leftoversCreated, scrapTxs, expenses, availableLeftovers] =
    await Promise.all([
      PrintingRecord.find({
        status: { $ne: PRINTING_STATUS.CANCELLED },
        printing_date: { $gte: start, $lte: end },
      })
        .populate('machine_id', 'machine_code machine_name')
        .lean(),
      Payment.find({
        status: PAYMENT_RECORD_STATUS.COMPLETED,
        payment_date: { $gte: start, $lte: end },
      }).lean(),
      FlexRoll.find({ purchase_date: { $gte: start, $lte: end } }).lean(),
      LeftoverPiece.find({
        is_scrap: false,
        status: { $ne: LEFTOVER_STATUS.REVERSED },
        created_date: { $gte: start, $lte: end },
      }).lean(),
      MaterialTransaction.find({
        transaction_type: TRANSACTION_TYPE.SCRAP,
        created_at: { $gte: start, $lte: end },
      }).lean(),
      Expense.find({ expense_date: { $gte: start, $lte: end } }).lean(),
      LeftoverPiece.find({ status: LEFTOVER_STATUS.AVAILABLE, is_scrap: false }).lean(),
    ]);

  let totalAreaSqFt = new Decimal(0);
  let totalBilled = new Decimal(0);
  let totalPendingOnJobs = new Decimal(0);
  const byMaterial = {};
  const byPrintingMode = {};
  const byMachine = {};

  for (const job of jobs) {
    const area = toDecimal(job.total_area_sqft);
    const amount = toDecimal(job.total_amount);
    const pending = toDecimal(job.pending_amount);
    totalAreaSqFt = totalAreaSqFt.plus(area);
    totalBilled = totalBilled.plus(amount);
    totalPendingOnJobs = totalPendingOnJobs.plus(pending);

    const matName = job.material_type_name_snapshot || 'Unknown';
    if (!byMaterial[matName]) {
      byMaterial[matName] = { jobs: 0, area_sqft: new Decimal(0), billed: new Decimal(0) };
    }
    byMaterial[matName].jobs += 1;
    byMaterial[matName].area_sqft = byMaterial[matName].area_sqft.plus(area);
    byMaterial[matName].billed = byMaterial[matName].billed.plus(amount);

    const mode = job.printing_mode || 'Unspecified';
    byPrintingMode[mode] = (byPrintingMode[mode] || 0) + 1;

    const machKey = job.machine_id?.machine_code || String(job.machine_id || 'Unassigned');
    if (!byMachine[machKey]) {
      byMachine[machKey] = {
        machine_code: machKey,
        machine_name: job.machine_id?.machine_name || machKey,
        jobs: 0,
        area_sqft: new Decimal(0),
        revenue: new Decimal(0),
      };
    }
    byMachine[machKey].jobs += 1;
    byMachine[machKey].area_sqft = byMachine[machKey].area_sqft.plus(area);
    byMachine[machKey].revenue = byMachine[machKey].revenue.plus(amount);
  }

  const totalCollected = payments.reduce((s, p) => s.plus(toDecimal(p.amount)), new Decimal(0));
  const totalRollPurchasedCost = rollsPurchased.reduce((s, r) => s.plus(toDecimal(r.purchase_price)), new Decimal(0));
  const totalRollPurchasedAreaSqFt = rollsPurchased.reduce(
    (s, r) => s.plus(calcAreaSqFt(r.width_in, r.original_length_in)),
    new Decimal(0)
  );
  const totalScrapAreaSqFt = scrapTxs.reduce(
    (s, tx) => s.plus(toDecimal(tx.quantity_or_dimensions?.area_sqft || 0)),
    new Decimal(0)
  );
  const totalRecordedExpenses = expenses.reduce((s, e) => s.plus(toDecimal(e.amount)), new Decimal(0));
  const totalReusableStockAreaSqFt = availableLeftovers.reduce(
    (s, p) => s.plus(toDecimal(p.area_sqft)),
    new Decimal(0)
  );

  const report = {
    period: { type, start_date: start, end_date: end },
    totals: {
      total_jobs: jobs.length,
      total_material_used_sqft: Number(totalAreaSqFt.toFixed(4)),
      total_material_purchased_sqft: Number(totalRollPurchasedAreaSqFt.toFixed(4)),
      total_rolls_purchased: rollsPurchased.length,
      leftover_pieces_created: leftoversCreated.length,
      total_reusable_leftover_stock_sqft: Number(totalReusableStockAreaSqFt.toFixed(4)),
      total_scrap_area_sqft: Number(totalScrapAreaSqFt.toFixed(4)),
    },
    printing_mode_breakdown: byPrintingMode,
    material_usage: Object.fromEntries(
      Object.entries(byMaterial).map(([k, v]) => [
        k,
        {
          jobs: v.jobs,
          area_sqft: Number(v.area_sqft.toFixed(4)),
          ...(includeFinancial ? { billed_amount: Number(v.billed.toFixed(2)) } : {}),
        },
      ])
    ),
    machine_activity: Object.values(byMachine).map((m) => ({
      machine_code: m.machine_code,
      machine_name: m.machine_name,
      jobs: m.jobs,
      area_sqft: Number(m.area_sqft.toFixed(4)),
      ...(includeFinancial ? { revenue: Number(m.revenue.toFixed(2)) } : {}),
    })),
  };

  if (includeFinancial) {
    report.financials = {
      total_billed_amount: Number(totalBilled.toFixed(2)),
      total_payments_collected: Number(totalCollected.toFixed(2)),
      pending_payments_on_period_jobs: Number(totalPendingOnJobs.toFixed(2)),
      material_purchase_expenses: Number(totalRollPurchasedCost.toFixed(2)),
      total_recorded_expenses: Number(totalRecordedExpenses.toFixed(2)),
      revenue_minus_expenses_estimate: Number(totalBilled.minus(totalRecordedExpenses).toFixed(2)),
      note: 'Total printing charges are NOT profit. revenue_minus_expenses_estimate is an estimate only based on recorded expenses.',
    };
  }

  return report;
}

async function generateRollUsageReport() {
  const rolls = await FlexRoll.find()
    .populate('material_type_id', 'name')
    .populate('quality_category_id', 'name')
    .sort({ purchase_date: -1 })
    .lean();

  const rows = [];
  for (const r of rolls) {
    const [jobCount, leftoverCount] = await Promise.all([
      PrintingRecord.countDocuments({ source_roll_id: r._id, status: { $ne: PRINTING_STATUS.CANCELLED } }),
      LeftoverPiece.countDocuments({ original_roll_id: r._id, is_scrap: false, status: { $ne: LEFTOVER_STATUS.REVERSED } }),
    ]);
    const widthIn = toDecimal(r.width_in);
    const origLenIn = toDecimal(r.original_length_in);
    const remLenIn = toDecimal(r.remaining_length_in);
    const usedLenIn = origLenIn.minus(remLenIn);
    rows.push({
      id: String(r._id),
      roll_code: r.roll_code,
      material_type: r.material_type_id?.name || '',
      quality_category: r.quality_category_id?.name || '',
      purchase_date: r.purchase_date,
      first_use_date: r.first_use_date,
      completion_date: r.completion_date,
      original_width_ft: Number(inchesToFeet(widthIn).toFixed(2)),
      original_length_ft: Number(inchesToFeet(origLenIn).toFixed(2)),
      used_material_sqft: Number(calcAreaSqFt(widthIn, usedLenIn).toFixed(4)),
      remaining_material_sqft: Number(calcAreaSqFt(widthIn, remLenIn).toFixed(4)),
      remaining_length_ft: Number(inchesToFeet(remLenIn).toFixed(2)),
      number_of_jobs: jobCount,
      leftover_pieces_created: leftoverCount,
      purchase_cost: Number(toDecimal(r.purchase_price).toFixed(2)),
      status: r.status,
    });
  }
  return rows;
}

async function generateLeftoverReport() {
  const pieces = await LeftoverPiece.find({ status: { $ne: LEFTOVER_STATUS.REVERSED } })
    .populate('material_type_id', 'name')
    .populate('quality_category_id', 'name')
    .lean();

  const byStatus = {};
  const byMaterial = {};
  const byQuality = {};
  const bySize = {};
  let availableAreaSqFt = new Decimal(0);
  let totalAvailable = 0;

  for (const p of pieces) {
    byStatus[p.status] = (byStatus[p.status] || 0) + 1;

    const matName = p.material_type_id?.name || 'Unknown';
    byMaterial[matName] = (byMaterial[matName] || 0) + 1;

    const qualName = p.quality_category_id?.name || 'Unknown';
    byQuality[qualName] = (byQuality[qualName] || 0) + 1;

    if (p.status === LEFTOVER_STATUS.AVAILABLE && !p.is_scrap) {
      totalAvailable += 1;
      availableAreaSqFt = availableAreaSqFt.plus(toDecimal(p.area_sqft));
      const sizeKey = `${inchesToFeet(p.width_in).toDecimalPlaces(2)}x${inchesToFeet(p.length_in).toDecimalPlaces(2)} ft`;
      bySize[sizeKey] = (bySize[sizeKey] || 0) + 1;
    }
  }

  return {
    total_available_pieces: totalAvailable,
    reusable_material_saved_sqft: Number(availableAreaSqFt.toFixed(4)),
    pieces_by_status: byStatus,
    pieces_by_material: byMaterial,
    pieces_by_quality: byQuality,
    available_pieces_by_size: bySize,
  };
}

async function generateMachineReport({ includeFinancial = false } = {}) {
  const machines = await Machine.find().lean();
  const rows = [];
  for (const m of machines) {
    const jobs = await PrintingRecord.find({
      machine_id: m._id,
      status: { $ne: PRINTING_STATUS.CANCELLED },
    }).lean();

    const totalArea = jobs.reduce((s, j) => s.plus(toDecimal(j.total_area_sqft)), new Decimal(0));
    const totalRevenue = jobs.reduce((s, j) => s.plus(toDecimal(j.total_amount)), new Decimal(0));
    const materialBreakdown = {};
    const employeeActivity = {};

    for (const j of jobs) {
      const mat = j.material_type_name_snapshot || 'Unknown';
      materialBreakdown[mat] = Number(
        toDecimal(materialBreakdown[mat] || 0).plus(toDecimal(j.total_area_sqft)).toFixed(4)
      );
      const empId = String(j.created_by);
      employeeActivity[empId] = (employeeActivity[empId] || 0) + 1;
    }

    rows.push({
      id: String(m._id),
      machine_code: m.machine_code,
      machine_name: m.machine_name,
      status: m.status,
      maximum_roll_width_ft: Number(inchesToFeet(m.maximum_roll_width_in).toFixed(2)),
      jobs_count: jobs.length,
      total_material_used_sqft: Number(totalArea.toFixed(4)),
      material_breakdown_sqft: materialBreakdown,
      employee_activity_counts: employeeActivity,
      ...(includeFinancial ? { revenue: Number(totalRevenue.toFixed(2)) } : {}),
    });
  }
  return rows;
}

async function getExportDataset(entity) {
  switch (entity) {
    case 'printing_records': {
      const docs = await PrintingRecord.find().populate('machine_id', 'machine_code').sort({ printing_date: -1 }).lean();
      return {
        sheetName: 'Printing Records',
        columns: [
          { header: 'Printing ID', key: 'printing_code', width: 15 },
          { header: 'Date', key: 'printing_date', width: 15 },
          { header: 'Customer', key: 'customer_name', width: 22 },
          { header: 'Material', key: 'material', width: 14 },
          { header: 'Quality', key: 'quality', width: 14 },
          { header: 'Mode', key: 'printing_mode', width: 12 },
          { header: 'Machine', key: 'machine', width: 12 },
          { header: 'Width (in)', key: 'width_in', width: 12 },
          { header: 'Length (in)', key: 'length_in', width: 12 },
          { header: 'Area (sqft)', key: 'area_sqft', width: 14 },
          { header: 'Pricing Method', key: 'pricing_method', width: 18 },
          { header: 'Rate', key: 'rate', width: 12 },
          { header: 'Total (INR)', key: 'total_amount', width: 14 },
          { header: 'Paid (INR)', key: 'amount_paid', width: 14 },
          { header: 'Pending (INR)', key: 'pending_amount', width: 14 },
          { header: 'Payment Status', key: 'payment_status', width: 16 },
          { header: 'Job Status', key: 'status', width: 14 },
        ],
        rows: docs.map((d) => ({
          printing_code: d.printing_code,
          printing_date: d.printing_date ? new Date(d.printing_date).toISOString().slice(0, 10) : '',
          customer_name: d.customer_name_snapshot,
          material: d.material_type_name_snapshot,
          quality: d.quality_category_name_snapshot,
          printing_mode: d.printing_mode,
          machine: d.machine_id?.machine_code || '',
          width_in: Number(toDecimal(d.required_width_in).toFixed(2)),
          length_in: Number(toDecimal(d.required_length_in).toFixed(2)),
          area_sqft: Number(toDecimal(d.total_area_sqft).toFixed(2)),
          pricing_method: d.pricing_method,
          rate: Number(toDecimal(d.rate_snapshot).toFixed(2)),
          total_amount: Number(toDecimal(d.total_amount).toFixed(2)),
          amount_paid: Number(toDecimal(d.amount_paid).toFixed(2)),
          pending_amount: Number(toDecimal(d.pending_amount).toFixed(2)),
          payment_status: d.payment_status,
          status: d.status,
        })),
      };
    }
    case 'rolls': {
      const rows = await generateRollUsageReport();
      return {
        sheetName: 'Flex Rolls',
        columns: [
          { header: 'Roll ID', key: 'roll_code', width: 14 },
          { header: 'Material', key: 'material_type', width: 14 },
          { header: 'Quality', key: 'quality_category', width: 14 },
          { header: 'Purchase Date', key: 'purchase_date', width: 15 },
          { header: 'First Use Date', key: 'first_use_date', width: 15 },
          { header: 'Width (ft)', key: 'original_width_ft', width: 12 },
          { header: 'Original Length (ft)', key: 'original_length_ft', width: 18 },
          { header: 'Remaining Length (ft)', key: 'remaining_length_ft', width: 20 },
          { header: 'Used Area (sqft)', key: 'used_material_sqft', width: 16 },
          { header: 'Purchase Cost (INR)', key: 'purchase_cost', width: 18 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows: rows.map((r) => ({
          ...r,
          purchase_date: r.purchase_date ? new Date(r.purchase_date).toISOString().slice(0, 10) : '',
          first_use_date: r.first_use_date ? new Date(r.first_use_date).toISOString().slice(0, 10) : '',
        })),
      };
    }
    case 'leftovers': {
      const docs = await LeftoverPiece.find()
        .populate('original_roll_id', 'roll_code')
        .populate('material_type_id', 'name')
        .populate('quality_category_id', 'name')
        .sort({ created_date: -1 })
        .lean();
      return {
        sheetName: 'Leftover Inventory',
        columns: [
          { header: 'Piece ID', key: 'piece_code', width: 14 },
          { header: 'Original Roll', key: 'roll_code', width: 14 },
          { header: 'Material', key: 'material', width: 14 },
          { header: 'Quality', key: 'quality', width: 14 },
          { header: 'Width (ft)', key: 'width_ft', width: 12 },
          { header: 'Length (ft)', key: 'length_ft', width: 12 },
          { header: 'Area (sqft)', key: 'area_sqft', width: 14 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Location', key: 'storage_location', width: 18 },
          { header: 'Created Date', key: 'created_date', width: 15 },
        ],
        rows: docs.map((p) => ({
          piece_code: p.piece_code,
          roll_code: p.original_roll_id?.roll_code || '',
          material: p.material_type_id?.name || '',
          quality: p.quality_category_id?.name || '',
          width_ft: Number(inchesToFeet(p.width_in).toFixed(2)),
          length_ft: Number(inchesToFeet(p.length_in).toFixed(2)),
          area_sqft: Number(toDecimal(p.area_sqft).toFixed(2)),
          status: p.status,
          storage_location: p.storage_location,
          created_date: p.created_date ? new Date(p.created_date).toISOString().slice(0, 10) : '',
        })),
      };
    }
    case 'customers': {
      const docs = await Customer.find().sort({ customer_name: 1 }).lean();
      return {
        sheetName: 'Customers',
        columns: [
          { header: 'Customer Code', key: 'customer_code', width: 14 },
          { header: 'Name', key: 'customer_name', width: 22 },
          { header: 'Phone', key: 'phone', width: 16 },
          { header: 'Address', key: 'address', width: 28 },
          { header: 'Notes', key: 'notes', width: 24 },
        ],
        rows: docs,
      };
    }
    case 'payments': {
      const docs = await Payment.find().populate('printing_record_id', 'printing_code').populate('customer_id', 'customer_name').sort({ payment_date: -1 }).lean();
      return {
        sheetName: 'Payments',
        columns: [
          { header: 'Printing ID', key: 'printing_code', width: 14 },
          { header: 'Customer', key: 'customer_name', width: 22 },
          { header: 'Amount (INR)', key: 'amount', width: 14 },
          { header: 'Date', key: 'payment_date', width: 15 },
          { header: 'Method', key: 'payment_method', width: 16 },
          { header: 'Reference', key: 'transaction_reference', width: 20 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows: docs.map((p) => ({
          printing_code: p.printing_record_id?.printing_code || '',
          customer_name: p.customer_id?.customer_name || 'Walk-in',
          amount: Number(toDecimal(p.amount).toFixed(2)),
          payment_date: p.payment_date ? new Date(p.payment_date).toISOString().slice(0, 10) : '',
          payment_method: p.payment_method,
          transaction_reference: p.transaction_reference,
          status: p.status,
        })),
      };
    }
    case 'expenses': {
      const docs = await Expense.find().populate('supplier_id', 'supplier_name').sort({ expense_date: -1 }).lean();
      return {
        sheetName: 'Expenses',
        columns: [
          { header: 'Expense ID', key: 'expense_code', width: 14 },
          { header: 'Date', key: 'expense_date', width: 15 },
          { header: 'Category', key: 'category', width: 20 },
          { header: 'Description', key: 'description', width: 30 },
          { header: 'Amount (INR)', key: 'amount', width: 14 },
          { header: 'Supplier', key: 'supplier', width: 20 },
          { header: 'Method', key: 'payment_method', width: 16 },
        ],
        rows: docs.map((e) => ({
          expense_code: e.expense_code,
          expense_date: e.expense_date ? new Date(e.expense_date).toISOString().slice(0, 10) : '',
          category: e.category,
          description: e.description,
          amount: Number(toDecimal(e.amount).toFixed(2)),
          supplier: e.supplier_id?.supplier_name || '',
          payment_method: e.payment_method,
        })),
      };
    }
    default:
      return null;
  }
}

module.exports = {
  getPeriodRange,
  getDashboardSummary,
  generatePeriodReport,
  generateRollUsageReport,
  generateLeftoverReport,
  generateMachineReport,
  getExportDataset,
};
