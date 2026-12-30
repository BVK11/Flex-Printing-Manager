import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, Eye, Edit3, XCircle, IndianRupee } from 'lucide-react';
import { printingApi, paymentsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, formatINR, toNum, formatApiError } from '../utils/format';
import { formatDimPair, inchesToFeet } from '../utils/units';

export function PrintingRecordsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ search: '', payment_status: '', status: '', from_date: '', to_date: '' });

  const [detail, setDetail] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [editTarget, setEditTarget] = useState(null);
  const [editWidth, setEditWidth] = useState('');
  const [editLength, setEditLength] = useState('');
  const [editReason, setEditReason] = useState('');
  const [payTarget, setPayTarget] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [modalError, setModalError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await printingApi.list({ ...filters, limit: 100 });
      setRecords(res.items || []);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }, [filters, toast]);

  useEffect(() => { load(); }, [load]);

  const openDetails = async (id) => {
    try {
      setDetail(await printingApi.get(id));
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const handleCancelJob = async (e) => {
    e.preventDefault();
    setModalError('');
    try {
      await printingApi.cancel(cancelTarget.id, { reason: cancelReason || 'Job cancelled' });
      toast.success(`Cancelled ${cancelTarget.printing_code} and restored stock safely.`);
      setCancelTarget(null);
      setCancelReason('');
      load();
    } catch (err) {
      setModalError(formatApiError(err));
    }
  };

  const handleEditJob = async (e) => {
    e.preventDefault();
    setModalError('');
    try {
      await printingApi.edit(editTarget.id, {
        required_width: Number(editWidth),
        required_length: Number(editLength),
        measurement_unit: 'feet',
        reason: editReason || 'Job dimensions updated',
      });
      toast.success(`Updated ${editTarget.printing_code}: prior stock reversed & re-applied.`);
      setEditTarget(null);
      load();
    } catch (err) {
      setModalError(formatApiError(err));
    }
  };

  const handleAddPayment = async (e) => {
    e.preventDefault();
    setModalError('');
    try {
      await paymentsApi.create({
        printing_record_id: payTarget.id,
        amount: Number(payAmount),
        payment_method: payMethod,
      });
      toast.success(`Payment recorded for ${payTarget.printing_code}.`);
      setPayTarget(null);
      setPayAmount('');
      load();
    } catch (err) {
      setModalError(formatApiError(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Printing Records</h1>
          <p className="text-sm text-slate-500">Frozen material, quality, and rate snapshots preserved permanently.</p>
        </div>
        {hasPermission(PERMISSIONS.PRINTING_CREATE) && (
          <Link to="/printing-jobs/new" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            <PlusCircle className="h-4 w-4" /> Add Printing Job
          </Link>
        )}
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            placeholder="Search ID, customer..."
            value={filters.search}
            onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
            className="form-input"
          />
          <select value={filters.payment_status} onChange={(e) => setFilters((p) => ({ ...p, payment_status: e.target.value }))} className="form-input">
            <option value="">All Payment Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Pending">Pending</option>
          </select>
          <select value={filters.status} onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))} className="form-input">
            <option value="">All Job Statuses</option>
            <option value="Completed">Completed</option>
            <option value="Reserved">Reserved</option>
            <option value="Cancelled">Cancelled</option>
          </select>
          <input type="date" value={filters.from_date} onChange={(e) => setFilters((p) => ({ ...p, from_date: e.target.value }))} className="form-input" />
          <input type="date" value={filters.to_date} onChange={(e) => setFilters((p) => ({ ...p, to_date: e.target.value }))} className="form-input" />
        </div>

        {loading ? (
          <PageLoader />
        ) : (
          <ResponsiveTable
            emptyMessage="No printing records match your filters."
            columns={[
              { key: 'printing_code', header: 'Printing ID', render: (r) => <span className="font-semibold text-slate-900">{r.printing_code}</span> },
              { key: 'printing_date', header: 'Date', render: (r) => formatDate(r.printing_date) },
              { key: 'customer_name_snapshot', header: 'Customer' },
              {
                key: 'material',
                header: 'Material / Mode',
                render: (r) => (
                  <div className="text-xs">
                    <span className="font-medium text-slate-900">{r.material_type_name_snapshot} ({r.quality_category_name_snapshot})</span>
                    <br />
                    <span className="text-slate-500">{r.printing_mode}</span>
                  </div>
                ),
              },
              { key: 'dims', header: 'Size', render: (r) => formatDimPair(r.required_width_in, r.required_length_in, r.measurement_unit) },
              { key: 'source', header: 'Source', render: (r) => r.source_roll_id?.roll_code || r.source_piece_id?.piece_code || r.material_source_type },
              { key: 'total_amount', header: 'Total / Pending', render: (r) => <div className="text-xs"><strong>{formatINR(r.total_amount)}</strong>{toNum(r.pending_amount) > 0 && <div className="text-orange-700">Due: {formatINR(r.pending_amount)}</div>}</div> },
              { key: 'payment_status', header: 'Payment', render: (r) => <Badge>{r.payment_status}</Badge> },
              { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => openDetails(r.id)} title="Details"><Eye className="h-4 w-4" /></Button>
                    {r.status !== 'Cancelled' && hasPermission(PERMISSIONS.PAYMENTS_CREATE) && toNum(r.pending_amount) > 0 && (
                      <Button size="sm" variant="ghost" onClick={() => { setPayTarget(r); setPayAmount(String(toNum(r.pending_amount))); setModalError(''); }} title="Record Payment">
                        <IndianRupee className="h-4 w-4 text-green-700" />
                      </Button>
                    )}
                    {r.status !== 'Cancelled' && hasPermission(PERMISSIONS.PRINTING_EDIT) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditTarget(r);
                          setEditWidth(String(inchesToFeet(r.required_width_in)));
                          setEditLength(String(inchesToFeet(r.required_length_in)));
                          setEditReason('');
                          setModalError('');
                        }}
                        title="Edit Job"
                      >
                        <Edit3 className="h-4 w-4 text-blue-600" />
                      </Button>
                    )}
                    {r.status !== 'Cancelled' && hasPermission(PERMISSIONS.PRINTING_CANCEL) && (
                      <Button size="sm" variant="ghost" onClick={() => { setCancelTarget(r); setCancelReason(''); setModalError(''); }} title="Cancel Job">
                        <XCircle className="h-4 w-4 text-red-600" />
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
            rows={records}
          />
        )}
      </Card>

      {/* Details Modal */}
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={`Job Details — ${detail?.printing_record?.printing_code || ''}`} size="lg">
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg">
              <div><p className="text-xs text-slate-500">Material Snapshot</p><p className="font-semibold">{detail.printing_record.material_type_name_snapshot} ({detail.printing_record.quality_category_name_snapshot})</p></div>
              <div><p className="text-xs text-slate-500">Rate Snapshot</p><p className="font-semibold">{formatINR(detail.printing_record.rate_snapshot)} / {detail.printing_record.pricing_method}</p></div>
              <div><p className="text-xs text-slate-500">Total Billed</p><p className="font-semibold">{formatINR(detail.printing_record.total_amount)}</p></div>
              <div><p className="text-xs text-slate-500">Status</p><Badge>{detail.printing_record.status}</Badge></div>
            </div>
            <div>
              <h4 className="font-semibold mb-1.5">Payments ({detail.payments?.length || 0})</h4>
              {(detail.payments || []).length === 0 ? (
                <p className="text-xs text-slate-500">No payments recorded yet.</p>
              ) : (
                <div className="space-y-1">
                  {detail.payments.map((p) => (
                    <div key={p.id} className="flex justify-between rounded border px-3 py-1.5 text-xs">
                      <span>{formatDate(p.payment_date)} · {p.payment_method} {p.transaction_reference && `(${p.transaction_reference})`}</span>
                      <span className="font-semibold">{formatINR(p.amount)} · <Badge>{p.status}</Badge></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="font-semibold mb-1.5">Material Transactions ({detail.transactions?.length || 0})</h4>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {(detail.transactions || []).map((t) => (
                  <div key={t._id || t.id} className="rounded bg-slate-50 border px-3 py-1.5 text-xs flex justify-between gap-2">
                    <span><strong>{t.transaction_type}</strong> — {t.reason}</span>
                    <span className="text-slate-500 whitespace-nowrap">{formatDate(t.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Job — ${editTarget?.printing_code || ''}`} subtitle="Reverses previous stock/leftovers safely and re-applies the updated cut.">
        <form onSubmit={handleEditJob} className="space-y-4">
          {modalError && <AlertBanner type="warning">{modalError}</AlertBanner>}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">New Width (ft)</label><input type="number" step="any" min="0.01" required className="form-input" value={editWidth} onChange={(e) => setEditWidth(e.target.value)} /></div>
            <div><label className="form-label">New Length (ft)</label><input type="number" step="any" min="0.01" required className="form-input" value={editLength} onChange={(e) => setEditLength(e.target.value)} /></div>
          </div>
          <div><label className="form-label">Reason for Edit</label><input type="text" required className="form-input" value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="Customer updated banner dimensions" /></div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditTarget(null)}>Close</Button>
            <Button type="submit">Reverse &amp; Re-Apply</Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Modal */}
      <Modal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title={`Cancel Job — ${cancelTarget?.printing_code || ''}`} subtitle="Restores source stock, reverses child leftovers, and preserves full audit history.">
        <form onSubmit={handleCancelJob} className="space-y-4">
          {modalError && <AlertBanner type="warning">{modalError}</AlertBanner>}
          <div><label className="form-label">Cancellation Reason *</label><textarea rows={3} required className="form-input" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} /></div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>Keep Job</Button>
            <Button type="submit" variant="danger">Cancel Job &amp; Restore Stock</Button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Record Payment — ${payTarget?.printing_code || ''}`}>
        <form onSubmit={handleAddPayment} className="space-y-4">
          {modalError && <AlertBanner type="error">{modalError}</AlertBanner>}
          <p className="text-xs text-slate-600">Pending balance: <strong>{formatINR(payTarget?.pending_amount)}</strong></p>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Amount (INR) *</label><input type="number" min="0.01" step="0.01" required className="form-input" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></div>
            <div><label className="form-label">Method</label><select className="form-input" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}><option value="Cash">Cash</option><option value="UPI">UPI</option><option value="Bank transfer">Bank transfer</option></select></div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPayTarget(null)}>Close</Button>
            <Button type="submit" variant="success">Save Payment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
