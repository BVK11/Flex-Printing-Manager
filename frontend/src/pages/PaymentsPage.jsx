import React, { useEffect, useState, useCallback } from 'react';
import {
  Ban,
  Edit3,
  IndianRupee,
  Wallet,
  Banknote,
  Smartphone,
  Building2,
  Search,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
} from 'lucide-react';
import { paymentsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, StatCard } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDateTime, formatINR, formatApiError, toInputDate } from '../utils/format';

const PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'single', label: 'Pick Any Date' },
  { key: 'last_7', label: 'Last 7 Days' },
  { key: 'last_10', label: 'Last 10 Days' },
  { key: 'last_30', label: 'Last 30 Days' },
  { key: 'custom', label: 'Custom Range' },
  { key: 'all', label: 'All Time' },
];

const METHOD_BADGE = {
  Cash: { variant: 'green', icon: Banknote },
  UPI: { variant: 'blue', icon: Smartphone },
  'Bank transfer': { variant: 'gray', icon: Building2 },
};

function MethodBreakdown({ byMethod }) {
  const cash = byMethod?.Cash ?? 0;
  const upi = byMethod?.UPI ?? 0;
  const bank = byMethod?.['Bank transfer'] ?? 0;
  return (
    <div className="flex flex-wrap gap-1.5 mt-1.5 text-[11px]">
      <span className="inline-flex items-center gap-1 rounded bg-green-100 text-green-800 px-1.5 py-0.5 font-medium">
        Cash: {formatINR(cash)}
      </span>
      <span className="inline-flex items-center gap-1 rounded bg-blue-100 text-blue-800 px-1.5 py-0.5 font-medium">
        UPI: {formatINR(upi)}
      </span>
      {bank > 0 && (
        <span className="inline-flex items-center gap-1 rounded bg-slate-200 text-slate-700 px-1.5 py-0.5 font-medium">
          Bank: {formatINR(bank)}
        </span>
      )}
    </div>
  );
}

export function PaymentsPage() {
  const { hasPermission, isAdminPortal } = useAuth();
  const toast = useToast();
  const canControl = isAdminPortal || hasPermission(PERMISSIONS.PAYMENTS_VOID);

  const [payments, setPayments] = useState([]);
  const [summary, setSummary] = useState({
    total_received: 0,
    payments_count: 0,
    by_method: { Cash: 0, UPI: 0, 'Bank transfer': 0 },
    today_received: 0,
    today_count: 0,
    today_by_method: { Cash: 0, UPI: 0, 'Bank transfer': 0 },
    total_balance_to_receive: 0,
    pending_orders_count: 0,
    period_balance_to_receive: 0,
  });
  const [loading, setLoading] = useState(true);

  const [preset, setPreset] = useState('today');
  const [singleDate, setSingleDate] = useState(toInputDate());
  const [fromDate, setFromDate] = useState(toInputDate());
  const [toDate, setToDate] = useState(toInputDate());
  const [methodFilter, setMethodFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('payment_date');
  const [sortOrder, setSortOrder] = useState('desc');

  // Edit Payment modal (Admin full control)
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Void Payment modal
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        limit: 200,
        payment_method: methodFilter,
        search,
        sort_by: sortBy,
        sort_order: sortOrder,
      };
      if (preset === 'single') {
        params.date = singleDate;
      } else if (preset === 'custom') {
        params.from_date = fromDate;
        params.to_date = toDate;
      } else if (preset !== 'all') {
        params.preset = preset;
      }
      const res = await paymentsApi.list(params);
      setPayments(res.items || []);
      if (res.summary) setSummary(res.summary);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }, [preset, singleDate, fromDate, toDate, methodFilter, search, sortBy, sortOrder, toast]);

  useEffect(() => { load(); }, [load]);

  const openEdit = (p) => {
    setEditTarget(p);
    setEditForm({
      amount: String(p.amount),
      payment_method: p.payment_method || 'Cash',
      payment_date: toInputDate(p.payment_date),
      transaction_reference: p.transaction_reference || '',
      notes: p.notes || '',
      reason: '',
    });
    setEditError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setEditError('');
    setSavingEdit(true);
    try {
      await paymentsApi.update(editTarget.id, {
        ...editForm,
        amount: Number(editForm.amount),
      });
      toast.success('Payment updated and order balance re-synced.');
      setEditTarget(null);
      load();
    } catch (err) {
      setEditError(formatApiError(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleVoid = async (e) => {
    e.preventDefault();
    try {
      await paymentsApi.void(voidTarget.id, voidReason);
      toast.success('Payment voided and order balance updated.');
      setVoidTarget(null);
      setVoidReason('');
      load();
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const periodLabel =
    preset === 'today'
      ? 'Received Today'
      : preset === 'yesterday'
      ? 'Received Yesterday'
      : preset === 'single'
      ? `Received on ${singleDate}`
      : preset === 'all'
      ? 'Total Received (All Time)'
      : 'Received in Selected Period';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Payments &amp; Daily Collection</h1>
        <p className="text-sm text-slate-500">
          See total amount received today (Cash vs UPI vs Bank), total balance still pending, and inspect or edit payments for any date.
        </p>
      </div>

      {/* Owner Financial Control Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-green-200 bg-green-50/40">
          <p className="text-xs font-semibold text-green-800 uppercase tracking-wide">Total Received Today</p>
          <p className="mt-1 text-2xl font-bold text-green-900">{formatINR(summary.today_received)}</p>
          <p className="text-[11px] text-green-700">{summary.today_count} payment(s) today</p>
          <MethodBreakdown byMethod={summary.today_by_method} />
        </Card>

        <Card className="p-4 border-blue-200 bg-blue-50/40">
          <p className="text-xs font-semibold text-blue-800 uppercase tracking-wide">{periodLabel}</p>
          <p className="mt-1 text-2xl font-bold text-blue-900">{formatINR(summary.total_received)}</p>
          <p className="text-[11px] text-blue-700">{summary.payments_count} completed payment(s)</p>
          <MethodBreakdown byMethod={summary.by_method} />
        </Card>

        <StatCard
          label="Total Balance to Receive"
          value={formatINR(summary.total_balance_to_receive)}
          helper={`${summary.pending_orders_count} unpaid / partial order(s) overall`}
          icon={IndianRupee}
          tone="orange"
        />

        <StatCard
          label="Pending on Selected Date Orders"
          value={formatINR(summary.period_balance_to_receive)}
          helper="Balance due from orders dated in filter"
          icon={Wallet}
          tone="slate"
        />
      </div>

      <Card>
        {/* Date Presets, Single Date Picker, Method Filter & Search */}
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPreset(p.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    preset === p.key
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Sort payments by"
                className="form-input w-auto text-xs py-1.5"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="payment_date">Sort by Date</option>
                <option value="amount">Sort by Amount</option>
                <option value="payment_method">Sort by Method</option>
              </select>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              >
                {sortOrder === 'desc' ? (
                  <><ArrowDownWideNarrow className="h-3.5 w-3.5 text-blue-600" /> Top to Bottom</>
                ) : (
                  <><ArrowUpNarrowWide className="h-3.5 w-3.5 text-blue-600" /> Bottom to Top</>
                )}
              </Button>
            </div>
          </div>

          {preset === 'single' && (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="pay-single-date" className="form-label text-xs">Choose Date</label>
                <input
                  id="pay-single-date"
                  type="date"
                  className="form-input"
                  value={singleDate}
                  onChange={(e) => setSingleDate(e.target.value)}
                />
              </div>
            </div>
          )}

          {preset === 'custom' && (
            <div className="flex flex-wrap gap-3">
              <div><label className="form-label text-xs">From Date</label><input type="date" className="form-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></div>
              <div><label className="form-label text-xs">To Date</label><input type="date" className="form-input" value={toDate} onChange={(e) => setToDate(e.target.value)} /></div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search customer name, phone, order ID, or UPI ref..."
                className="form-input pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              aria-label="Filter by payment method"
              className="form-input"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
            >
              <option value="">All Payment Methods</option>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank transfer">Bank transfer</option>
            </select>
          </div>
        </div>

        {loading ? (
          <PageLoader />
        ) : (
          <ResponsiveTable
            emptyMessage="No payments found for this date/filter."
            columns={[
              { key: 'payment_date', header: 'Date & Time', render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTime(r.payment_date)}</span> },
              { key: 'job', header: 'Order #', render: (r) => <span className="font-semibold text-slate-900">{r.printing_record_id?.printing_code || '—'}</span> },
              {
                key: 'customer',
                header: 'Customer',
                render: (r) => (
                  <div className="text-xs">
                    <span className="font-medium text-slate-900">{r.customer_display_name || r.customer_id?.customer_name || 'Walk-in'}</span>
                    {r.customer_display_phone && <div className="text-slate-500">{r.customer_display_phone}</div>}
                  </div>
                ),
              },
              { key: 'amount', header: 'Amount', render: (r) => <strong className={r.status === 'Voided' ? 'line-through text-slate-400' : 'text-green-700'}>{formatINR(r.amount)}</strong> },
              {
                key: 'payment_method',
                header: 'Method',
                render: (r) => {
                  const cfg = METHOD_BADGE[r.payment_method] || { variant: 'gray', icon: Wallet };
                  const Icon = cfg.icon;
                  return (
                    <Badge variant={cfg.variant} className="gap-1">
                      <Icon className="h-3 w-3" /> {r.payment_method}
                    </Badge>
                  );
                },
              },
              { key: 'collected_by', header: 'Collected By', render: (r) => r.collected_by_name || r.created_by?.full_name || 'Staff' },
              { key: 'transaction_reference', header: 'Ref / Note', render: (r) => <span className="text-xs text-slate-600">{r.transaction_reference || r.notes || '—'}</span> },
              { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
              ...(canControl
                ? [{
                    key: 'actions',
                    header: 'Admin Control',
                    render: (r) =>
                      r.status === 'Completed' ? (
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(r)} title="Edit Payment (Method/Amount/Date)">
                            <Edit3 className="h-4 w-4 text-blue-600" />
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setVoidTarget(r); setVoidReason(''); }} title="Void Payment">
                            <Ban className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      ) : null,
                  }]
                : []),
            ]}
            rows={payments}
          />
        )}
      </Card>

      {/* Admin Edit Payment Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Payment — ${editTarget?.printing_record_id?.printing_code || ''}`}
        subtitle="Fix payment method (Cash / UPI / Bank), amount, date, or reference. Order balance updates automatically."
      >
        <form onSubmit={handleSaveEdit} className="space-y-3">
          {editError && <AlertBanner type="error">{editError}</AlertBanner>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="form-label">Amount (₹) *</label><input type="number" min="0.01" step="0.01" required className="form-input font-bold" value={editForm.amount || ''} onChange={(e) => setEditForm((p) => ({ ...p, amount: e.target.value }))} /></div>
            <div><label className="form-label">Payment Method *</label><select className="form-input" value={editForm.payment_method || 'Cash'} onChange={(e) => setEditForm((p) => ({ ...p, payment_method: e.target.value }))}><option value="Cash">Cash</option><option value="UPI">UPI</option><option value="Bank transfer">Bank transfer</option></select></div>
            <div><label className="form-label">Payment Date</label><input type="date" className="form-input" value={editForm.payment_date || ''} onChange={(e) => setEditForm((p) => ({ ...p, payment_date: e.target.value }))} /></div>
            <div><label className="form-label">UPI / Receipt Reference</label><input className="form-input" value={editForm.transaction_reference || ''} onChange={(e) => setEditForm((p) => ({ ...p, transaction_reference: e.target.value }))} /></div>
          </div>
          <div><label className="form-label">Reason for Edit (Logged in Audit)</label><input className="form-input" placeholder="e.g. Paid via UPI, not Cash" value={editForm.reason || ''} onChange={(e) => setEditForm((p) => ({ ...p, reason: e.target.value }))} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button><Button type="submit" loading={savingEdit}>Save Payment</Button></div>
        </form>
      </Modal>

      {/* Void Payment Modal */}
      <Modal open={Boolean(voidTarget)} onClose={() => setVoidTarget(null)} title="Void Payment Record">
        <form onSubmit={handleVoid} className="space-y-3">
          <p className="text-xs text-slate-600">Amount: <strong>{formatINR(voidTarget?.amount)}</strong> ({voidTarget?.payment_method})</p>
          <div><label className="form-label">Mandatory Reason *</label><textarea rows={3} required className="form-input" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setVoidTarget(null)}>Cancel</Button><Button type="submit" variant="danger">Void Payment</Button></div>
        </form>
      </Modal>
    </div>
  );
}
