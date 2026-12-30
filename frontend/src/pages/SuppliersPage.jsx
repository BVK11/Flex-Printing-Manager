import React, { useEffect, useState, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { suppliersApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatApiError } from '../utils/format';

export function SuppliersPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ supplier_name: '', phone: '', address: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await suppliersApi.list()); } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await suppliersApi.create(form);
      toast.success('Supplier added.');
      setShowAdd(false);
      setForm({ supplier_name: '', phone: '', address: '', notes: '' });
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Suppliers</h1><p className="text-sm text-slate-500">Flex roll and ink vendors.</p></div>
        {hasPermission(PERMISSIONS.SUPPLIERS_MANAGE) && <Button onClick={() => setShowAdd(true)}><Plus className="h-4 w-4" /> Add Supplier</Button>}
      </div>
      <Card>
        {loading ? <PageLoader /> : (
          <ResponsiveTable
            emptyMessage="No suppliers found."
            columns={[
              { key: 'supplier_name', header: 'Supplier', render: (r) => <span className="font-semibold">{r.supplier_name}</span> },
              { key: 'phone', header: 'Phone' },
              { key: 'address', header: 'Address' },
              { key: 'active', header: 'Status', render: (r) => <Badge variant={r.active ? 'green' : 'gray'}>{r.active ? 'Active' : 'Inactive'}</Badge> },
            ]}
            rows={items}
          />
        )}
      </Card>
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Supplier">
        <form onSubmit={handleAdd} className="space-y-3">
          <div><label className="form-label">Supplier Name *</label><input required className="form-input" value={form.supplier_name} onChange={(e) => setForm((p) => ({ ...p, supplier_name: e.target.value }))} /></div>
          <div><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} /></div>
          <div><label className="form-label">Address</label><input className="form-input" value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))} /></div>
          <div><label className="form-label">Notes</label><textarea rows={2} className="form-input" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button><Button type="submit">Save Supplier</Button></div>
        </form>
      </Modal>
    </div>
  );
}
