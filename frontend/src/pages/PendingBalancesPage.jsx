import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, IndianRupee, Search, CheckCircle2, Eye, Edit3, Trash2, ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react';
import { ordersApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, StatCard } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, formatDateTime, formatINR, formatApiError, toInputDate } from '../utils/format';

const PRESETS = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'last_7', label: 'Last 7 Days' },
  { key: 'last_10', label: 'Last 10 Days' },
  { key: 'last_30', label: 'Last 30 Days' },
  { key: 'custom', label: 'Custom Range' },
];

export function PendingBalancesPage() {
  const { hasPermission, isAdminPortal, orderFields } = useAuth();
  const toast = useToast();

  const canCollect = hasPermission(PERMISSIONS.PAYMENTS_CREATE) || hasPermission(PERMISSIONS.PRINTING_CREATE);
  const canEditOrder = isAdminPortal || hasPermission(PERMISSIONS.SETTINGS_MANAGE) || hasPermission(PERMISSIONS.PRINTING_EDIT);
  const canDeleteAdmin = isAdminPortal || hasPermission(PERMISSIONS.SETTINGS_MANAGE);

  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({ total_orders: 0, pending_orders_count: 0, total_billed: 0, total_collected: 0, total_pending: 0 });
  const [loading, setLoading] = useState(true);

  const [preset, setPreset] = useState('last_30');
  const [dateField, setDateField] = useState('order_date');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [onlyDues, setOnlyDues] = useState(true);
  const [sortBy, setSortBy] = useState('order_date');
  const [sortOrder, setSortOrder] = useState('desc');

  // Collect Remaining modal
  const [collectTarget, setCollectTarget] = useState(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('Cash');
  const [collectRef, setCollectRef] = useState('');
  const [collectError, setCollectError] = useState('');
  const [collecting, setCollecting] = useState(false);

  // Edit Order modal (Admin privilege)
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Admin-only Delete Order modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Detail modal
  const [detail, setDetail] = useState(null);

  const rollOptions = useMemo(() => {
    const f = (orderFields || []).find((x) => x.key === 'roll_type');
    return Array.isArray(f?.options) && f.options.length > 0 ? f.options : ['White Roll (Normal)', 'Black Roll (Premium)'];
  }, [orderFields]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ordersApi.list({
        preset: preset === 'all' ? '' : preset,
        date_field: dateField,
        from_date: preset === 'custom' ? fromDate : '',
        to_date: preset === 'custom' ? toDate : '',
        search,
        only_dues: onlyDues ? 'true' : 'false',
        sort_by: sortBy,
        sort_order: sortOrder,
        limit: 100,
      });
      setOrders(res.items || []);
      if (res.summary) setSummary(res.summary);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }, [preset, dateField, fromDate, toDate, search, onlyDues, sortBy, sortOrder, toast]);

  useEffect(() => { load(); }, [load]);

  const openCollect = (order) => {
    setCollectTarget(order);
    setCollectAmount(String(order.pending_amount));
    setCollectMethod('Cash');
    setCollectRef('');
    setCollectError('');
  };

  const handleCollect = async (e) => {
    e.preventDefault();
    setCollectError('');
    setCollecting(true);
    try {
      const res = await ordersApi.collect(collectTarget.id, {
        amount: Number(collectAmount),
        payment_method: collectMethod,
        transaction_reference: collectRef,
      });
      toast.success(
        `Collected ${formatINR(res.payment.amount)} for ${res.order.order_code}. New balance: ${formatINR(res.order.pending_amount)}`
      );
      setCollectTarget(null);
      load();
    } catch (err) {
      setCollectError(formatApiError(err));
    } finally {
      setCollecting(false);
    }
  };

  const openEdit = (order) => {
    setEditTarget(order);
    setEditForm({
      customer_name: order.customer_name || '',
      customer_phone: order.customer_phone || '',
      job_note: order.job_note || '',
      roll_type: order.roll_type || rollOptions[0],
      size_text: order.size_display || '',
      banners: Array.isArray(order.banners) && order.banners.length > 0 ? order.banners : [],
      order_date: toInputDate(order.order_date),
      due_date: order.due_date ? toInputDate(order.due_date) : '',
      total_amount: String(order.total_amount ?? 0),
    });
    setEditError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setEditError('');
    setSavingEdit(true);
    try {
      await ordersApi.update(editTarget.id, {
        ...editForm,
        due_date: editForm.due_date || null,
        total_amount: Number(editForm.total_amount),
      });
      toast.success(`Updated order ${editTarget.order_code}.`);
      setEditTarget(null);
      load();
    } catch (err) {
      setEditError(formatApiError(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteOrder = async (e) => {
    e.preventDefault();
    setDeleting(true);
    try {
      await ordersApi.remove(deleteTarget.id, deleteReason || 'Deleted by admin');
      toast.success(`Deleted order ${deleteTarget.order_code} and its payment records.`);
      setDeleteTarget(null);
      setDeleteReason('');
      load();
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setDeleting(false);
    }
  };

  const openDetail = async (id) => {
    try {
      setDetail(await ordersApi.get(id));
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const columns = useMemo(() => {
    const renderers = {
      order_code: (r) => <span className="font-semibold text-slate-900">{r.order_code}</span>,
      order_date: (r) => formatDate(r.order_date),
      due_date: (r) => formatDate(r.due_date),
      customer_name: (r) => <span className="font-medium text-slate-900">{r.customer_name}</span>,
      customer_phone: (r) => r.customer_phone || '—',
      job_note: (r) => r.job_note || '—',
      roll_type: (r) => (
        <Badge variant={String(r.roll_type || '').toLowerCase().includes('black') ? 'gray' : 'blue'}>
          {r.roll_type || 'White Roll (Normal)'}
        </Badge>
      ),
      size_display: (r) => (
        <div className="text-xs">
          <span>{r.size_display || '—'}</span>
          {Array.isArray(r.banners) && r.banners.length > 1 && (
            <Badge variant="blue" className="ml-1.5">{r.banners.length} banners</Badge>
          )}
        </div>
      ),
      total_amount: (r) => formatINR(r.total_amount),
      amount_paid: (r) => <span className="text-green-700 font-medium">{formatINR(r.amount_paid)}</span>,
      pending_amount: (r) => (
        <span className={r.pending_amount > 0 ? 'font-bold text-orange-600' : 'text-green-700 font-medium'}>
          {formatINR(r.pending_amount)}
        </span>
      ),
      payment_status: (r) => <Badge>{r.payment_status}</Badge>,
    };

    const baseFields =
      orderFields && orderFields.length > 0
        ? [...orderFields].sort((a, b) => (a.order || 0) - (b.order || 0)).filter((f) => f.visible)
        : [
            { key: 'order_date', label: 'Order Date' },
            { key: 'customer_name', label: 'Customer Name' },
            { key: 'customer_phone', label: 'Phone Number' },
            { key: 'job_note', label: 'Banner / Job Note' },
            { key: 'roll_type', label: 'Roll Type' },
            { key: 'size_display', label: 'Size (ft)' },
            { key: 'total_amount', label: 'Total Amount' },
            { key: 'amount_paid', label: 'Advance / Paid' },
            { key: 'pending_amount', label: 'Balance Due' },
            { key: 'payment_status', label: 'Status' },
          ];

    return [
      ...baseFields.map((f) => ({
        key: f.key,
        header: f.label,
        render: f.is_custom
          ? (r) => r.custom_fields?.[f.key] ?? '—'
          : renderers[f.key] || ((r) => r[f.key] ?? '—'),
      })),
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            {r.pending_amount > 0 && canCollect && (
              <Button size="sm" variant="success" onClick={() => openCollect(r)}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Collect Remaining
              </Button>
            )}
            {canEditOrder && (
              <Button size="sm" variant="ghost" onClick={() => openEdit(r)} title="Edit Order">
                <Edit3 className="h-4 w-4 text-blue-600" />
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => openDetail(r.id)} title="View Payment History">
              <Eye className="h-4 w-4 text-slate-600" />
            </Button>
            {canDeleteAdmin && (
              <Button size="sm" variant="ghost" onClick={() => { setDeleteTarget(r); setDeleteReason(''); }} title="Delete Order (Admin Only)">
                <Trash2 className="h-4 w-4 text-red-600" />
              </Button>
            )}
          </div>
        ),
      },
    ];
  }, [orderFields, canCollect, canEditOrder, canDeleteAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Pending Balances / Dues</h1>
          <p className="text-sm text-slate-500">Find customers with pending balances, sort top-to-bottom or bottom-to-top, and collect remaining amounts in one click.</p>
        </div>
        {hasPermission(PERMISSIONS.PRINTING_CREATE) && (
          <Link to="/orders/new" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            <PlusCircle className="h-4 w-4" /> New Order / Billing
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Pending Balance to Collect" value={formatINR(summary.total_pending)} helper={`${summary.pending_orders_count} unpaid / partial order(s)`} icon={IndianRupee} tone="orange" />
        <StatCard label="Collected in Filter" value={formatINR(summary.total_collected)} icon={CheckCircle2} tone="green" />
        <StatCard label="Total Billed in Filter" value={formatINR(summary.total_billed)} helper={`${summary.total_orders} order(s)`} icon={IndianRupee} tone="blue" />
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPreset(p.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    preset === p.key ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Sort orders by"
                className="form-input w-auto text-xs py-1.5"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
              >
                <option value="order_date">Sort by Order Date</option>
                <option value="order_code">Sort by Order ID</option>
                <option value="customer_name">Sort by Customer Name</option>
                <option value="due_date">Sort by Due Date</option>
                <option value="roll_type">Sort by Roll Type</option>
                <option value="total_amount">Sort by Total Amount</option>
                <option value="pending_amount">Sort by Balance Due</option>
                <option value="payment_status">Sort by Status</option>
              </select>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                title="Toggle Top to Bottom / Bottom to Top"
              >
                {sortOrder === 'desc' ? (
                  <><ArrowDownWideNarrow className="h-3.5 w-3.5 text-blue-600" /> Top to Bottom</>
                ) : (
                  <><ArrowUpNarrowWide className="h-3.5 w-3.5 text-blue-600" /> Bottom to Top</>
                )}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
            <div className="relative lg:col-span-2">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search customer name, phone, or order ID..."
                className="form-input pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select className="form-input" value={dateField} onChange={(e) => setDateField(e.target.value)}>
              <option value="order_date">By Order Date</option>
              <option value="due_date">By Follow-up / Due Date</option>
            </select>

            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={onlyDues} onChange={(e) => setOnlyDues(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-blue-600" />
              Show pending only
            </label>
          </div>

          {preset === 'custom' && (
            <div className="flex flex-wrap gap-3">
              <div><label className="form-label text-xs">From Date</label><input type="date" className="form-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></div>
              <div><label className="form-label text-xs">To Date</label><input type="date" className="form-input" value={toDate} onChange={(e) => setToDate(e.target.value)} /></div>
            </div>
          )}
        </div>

        {loading ? (
          <PageLoader />
        ) : (
          <ResponsiveTable
            emptyMessage={onlyDues ? 'Great news — no pending balances in this period!' : 'No orders match your filters.'}
            columns={columns}
            rows={orders}
          />
        )}
      </Card>

      {/* Collect Remaining Modal */}
      <Modal open={Boolean(collectTarget)} onClose={() => setCollectTarget(null)} title={`Collect Balance — ${collectTarget?.customer_name || ''}`} subtitle={`${collectTarget?.order_code || ''} · Remaining due: ${formatINR(collectTarget?.pending_amount)}`}>
        <form onSubmit={handleCollect} className="space-y-4">
          {collectError && <AlertBanner type="error">{collectError}</AlertBanner>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="form-label">Amount to Collect (₹) *</label><input type="number" min="0.01" step="0.01" required className="form-input text-lg font-bold" value={collectAmount} onChange={(e) => setCollectAmount(e.target.value)} /></div>
            <div><label className="form-label">Payment Method</label><select className="form-input py-2.5" value={collectMethod} onChange={(e) => setCollectMethod(e.target.value)}><option value="Cash">Cash</option><option value="UPI">UPI</option><option value="Bank transfer">Bank transfer</option></select></div>
          </div>
          <div><label className="form-label">Reference / Note (Optional)</label><input className="form-input" placeholder="UPI ref / Receipt note" value={collectRef} onChange={(e) => setCollectRef(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setCollectTarget(null)}>Cancel</Button><Button type="submit" variant="success" loading={collecting}>Confirm Collection</Button></div>
        </form>
      </Modal>

      {/* Admin Edit Order Modal */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Order — ${editTarget?.order_code || ''}`} size="lg">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          {editError && <AlertBanner type="error">{editError}</AlertBanner>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="form-label">Customer Name *</label><input required className="form-input" value={editForm.customer_name || ''} onChange={(e) => setEditForm((p) => ({ ...p, customer_name: e.target.value }))} /></div>
            <div><label className="form-label">Phone Number</label><input className="form-input" value={editForm.customer_phone || ''} onChange={(e) => setEditForm((p) => ({ ...p, customer_phone: e.target.value }))} /></div>
            <div><label className="form-label">Banner / Job Note</label><input className="form-input" value={editForm.job_note || ''} onChange={(e) => setEditForm((p) => ({ ...p, job_note: e.target.value }))} /></div>
            <div><label className="form-label">Roll Type</label><select className="form-input" value={editForm.roll_type || ''} onChange={(e) => setEditForm((p) => ({ ...p, roll_type: e.target.value }))}>{rollOptions.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
            <div><label className="form-label">Size</label><input className="form-input" value={editForm.size_text || ''} onChange={(e) => setEditForm((p) => ({ ...p, size_text: e.target.value }))} /></div>
            <div><label className="form-label">Total Amount (₹) *</label><input type="number" min="0" step="0.01" required className="form-input font-bold" value={editForm.total_amount ?? ''} onChange={(e) => setEditForm((p) => ({ ...p, total_amount: e.target.value }))} /></div>
            <div><label className="form-label">Order Date</label><input type="date" className="form-input" value={editForm.order_date || ''} onChange={(e) => setEditForm((p) => ({ ...p, order_date: e.target.value }))} /></div>
            <div><label className="form-label">Due Date</label><input type="date" className="form-input" value={editForm.due_date || ''} onChange={(e) => setEditForm((p) => ({ ...p, due_date: e.target.value }))} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button><Button type="submit" loading={savingEdit}>Save Changes</Button></div>
        </form>
      </Modal>

      {/* Admin-Only Delete Order Modal */}
      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title={`Delete Order — ${deleteTarget?.order_code || ''}`} subtitle="Admin only: permanently removes this order and its linked payment records.">
        <form onSubmit={handleDeleteOrder} className="space-y-3">
          <AlertBanner type="error">
            Customer: <strong>{deleteTarget?.customer_name}</strong> · Total: <strong>{formatINR(deleteTarget?.total_amount)}</strong>. This action cannot be undone.
          </AlertBanner>
          <div>
            <label className="form-label">Reason (Optional)</label>
            <input className="form-input" placeholder="e.g. Duplicate entry" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button type="submit" variant="danger" loading={deleting}>Permanently Delete</Button>
          </div>
        </form>
      </Modal>

      {/* Order Payment History Modal */}
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={`Order Details — ${detail?.order?.order_code || ''}`} size="lg">
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-lg p-3">
              <div><p className="text-xs text-slate-500">Customer</p><p className="font-semibold">{detail.order.customer_name}</p></div>
              <div><p className="text-xs text-slate-500">Roll Type</p><p className="font-semibold">{detail.order.roll_type}</p></div>
              <div><p className="text-xs text-slate-500">Paid So Far</p><p className="font-semibold text-green-700">{formatINR(detail.order.amount_paid)}</p></div>
              <div><p className="text-xs text-slate-500">Balance Due</p><p className="font-bold text-orange-600">{formatINR(detail.order.pending_amount)}</p></div>
            </div>
            {Array.isArray(detail.order.banners) && detail.order.banners.length > 0 && (
              <div>
                <h4 className="font-semibold mb-1.5">Banners in this Order ({detail.order.banners.length})</h4>
                <div className="space-y-1">
                  {detail.order.banners.map((b, i) => (
                    <div key={i} className="rounded-lg border px-3 py-1.5 text-xs flex justify-between gap-2">
                      <span><strong>#{i + 1}: {b.size_text || '—'}</strong> (Qty: {b.qty || 1}) {b.note ? `· ${b.note}` : ''}</span>
                      <span className="text-slate-500">{b.area_sqft ? `${b.area_sqft} sq.ft` : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div>
              <h4 className="font-semibold mb-1.5">Collection History ({detail.payments?.length || 0})</h4>
              {(detail.payments || []).length === 0 ? (
                <p className="text-xs text-slate-500">No payments collected yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {detail.payments.map((p) => (
                    <div key={p.id} className="rounded-lg border px-3 py-2 text-xs flex flex-wrap justify-between gap-2">
                      <span><strong>{formatINR(p.amount)}</strong> via {p.payment_method} · Collected by <strong>{p.collected_by}</strong></span>
                      <span className="text-slate-500">{formatDateTime(p.payment_date)} · <Badge>{p.status}</Badge></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
