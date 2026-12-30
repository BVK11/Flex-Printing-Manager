import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react';
import { customersApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, formatINR, formatApiError } from '../utils/format';

export function CustomersPage() {
  const { hasPermission, isAdminPortal } = useAuth();
  const canDeleteAdmin = isAdminPortal || hasPermission(PERMISSIONS.SETTINGS_MANAGE);
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc'); // desc = top-to-bottom (newest/highest first), asc = bottom-to-top
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ customer_name: '', phone: '', address: '', notes: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteOrdersToo, setDeleteOrdersToo] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await customersApi.list({
        search,
        sort_by: sortBy,
        sort_order: sortOrder,
        limit: 100,
      });
      setCustomers(res.items || []);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }, [search, sortBy, sortOrder, toast]);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await customersApi.create(form);
      toast.success('Customer added.');
      setShowAdd(false);
      setForm({ customer_name: '', phone: '', address: '', notes: '' });
      load();
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const handleDeleteCustomer = async () => {
    setDeleting(true);
    try {
      const res = await customersApi.remove(deleteTarget.id, { deleteOrders: deleteOrdersToo });
      toast.success(`Deleted ${res.deleted_customer}${deleteOrdersToo ? ` (${res.deleted_orders} order(s) removed)` : ''}.`);
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
          <p className="text-sm text-slate-500">Track repeat orders, total billed, paid, and pending balances. Sort top-to-bottom or bottom-to-top.</p>
        </div>
        {hasPermission(PERMISSIONS.CUSTOMERS_MANAGE) && (
          <Button onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4" /> Add Customer
          </Button>
        )}
      </div>
      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            className="form-input sm:max-w-xs"
            placeholder="Search name, phone, ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <select
              aria-label="Sort customers by"
              className="form-input w-auto text-sm"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="created_at">Sort by Date Added</option>
              <option value="customer_code">Sort by Customer ID</option>
              <option value="customer_name">Sort by Name</option>
              <option value="phone">Sort by Phone</option>
              <option value="total_jobs">Sort by Jobs Count</option>
              <option value="total_billed_amount">Sort by Total Billed</option>
              <option value="total_paid_amount">Sort by Total Paid</option>
              <option value="pending_amount">Sort by Pending Balance</option>
            </select>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              title="Toggle Top to Bottom / Bottom to Top"
            >
              {sortOrder === 'desc' ? (
                <>
                  <ArrowDownWideNarrow className="h-4 w-4 text-blue-600" /> Top to Bottom
                </>
              ) : (
                <>
                  <ArrowUpNarrowWide className="h-4 w-4 text-blue-600" /> Bottom to Top
                </>
              )}
            </Button>
          </div>
        </div>
        {loading ? <PageLoader /> : (
          <ResponsiveTable
            emptyMessage="No customers found."
            columns={[
              { key: 'customer_code', header: 'ID', render: (r) => <span className="font-semibold">{r.customer_code}</span> },
              { key: 'created_at', header: 'Added Date', render: (r) => formatDate(r.created_at) },
              { key: 'customer_name', header: 'Name' },
              { key: 'phone', header: 'Phone' },
              { key: 'total_jobs', header: 'Jobs' },
              { key: 'total_billed_amount', header: 'Billed', render: (r) => formatINR(r.total_billed_amount) },
              { key: 'total_paid_amount', header: 'Paid', render: (r) => <span className="text-green-700 font-medium">{formatINR(r.total_paid_amount)}</span> },
              { key: 'pending_amount', header: 'Pending', render: (r) => <span className={r.pending_amount > 0 ? 'text-orange-700 font-semibold' : 'text-slate-500'}>{formatINR(r.pending_amount)}</span> },
              ...(canDeleteAdmin
                ? [{
                    key: 'actions',
                    header: 'Admin',
                    render: (r) => (
                      <Button size="sm" variant="ghost" onClick={() => { setDeleteTarget(r); setDeleteOrdersToo(true); }} title="Delete Customer (Admin Only)">
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    ),
                  }]
                : []),
            ]}
            rows={customers}
          />
        )}
      </Card>
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Customer">
        <form onSubmit={handleAdd} className="space-y-3">
          <div><label className="form-label">Name *</label><input required className="form-input" value={form.customer_name} onChange={(e) => setForm((p) => ({ ...p, customer_name: e.target.value }))} /></div>
          <div><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} /></div>
          <div><label className="form-label">Address</label><input className="form-input" value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} /></div>
          <div><label className="form-label">Notes</label><textarea rows={2} className="form-input" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button><Button type="submit">Save Customer</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title={`Delete Customer — ${deleteTarget?.customer_name || ''}`} subtitle="Admin only action">
        <div className="space-y-4">
          <AlertBanner type="error">
            Deleting <strong>{deleteTarget?.customer_name}</strong> ({deleteTarget?.total_jobs || 0} order(s)) cannot be undone.
          </AlertBanner>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={deleteOrdersToo} onChange={(e) => setDeleteOrdersToo(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-red-600" />
            Also permanently delete all orders &amp; payment history for this customer
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={deleting} onClick={handleDeleteCustomer}>Permanently Delete</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
