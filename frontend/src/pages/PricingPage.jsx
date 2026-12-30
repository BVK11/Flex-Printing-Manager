import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Edit3 } from 'lucide-react';
import { pricingApi, materialsApi, machinesApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, formatINR, getId, formatApiError } from '../utils/format';

export function PricingPage() {
  const { hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(PERMISSIONS.PRICING_MANAGE);

  const [rules, setRules] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [qualities, setQualities] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editRate, setEditRate] = useState('');
  const [form, setForm] = useState({ material_type_id: '', quality_category_id: '', machine_id: '', printing_mode: '', pricing_method: 'per_square_foot', rate: '', description: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, m, q, mc] = await Promise.all([
        pricingApi.list(),
        materialsApi.listMaterials(),
        materialsApi.listQualities(),
        isModuleEnabled('machines_module') ? machinesApi.list() : Promise.resolve([]),
      ]);
      setRules(r || []);
      setMaterials(m || []);
      setQualities(q || []);
      setMachines(mc || []);
      if (!form.material_type_id && m?.length) {
        setForm((p) => ({ ...p, material_type_id: getId(m[0]), quality_category_id: getId(m[0].quality_category_id) }));
      }
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [toast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await pricingApi.create({ ...form, machine_id: form.machine_id || null, printing_mode: form.printing_mode || null, rate: Number(form.rate) });
      toast.success('Pricing rule added. Old jobs retain their saved rates.');
      setShowAdd(false);
      load();
    } catch (err) { setError(formatApiError(err)); }
  };

  const handleEditRate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await pricingApi.update(editTarget.id, { rate: Number(editRate) });
      toast.success('Pricing rule updated. Historical printing jobs keep their original rate snapshot.');
      setEditTarget(null);
      load();
    } catch (err) { setError(formatApiError(err)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Pricing Management</h1><p className="text-sm text-slate-500">Changing a pricing rule affects only new jobs — existing jobs retain their frozen rate.</p></div>
        {canManage && <Button onClick={() => { setError(''); setShowAdd(true); }}><Plus className="h-4 w-4" /> Add Pricing Rule</Button>}
      </div>
      {error && <AlertBanner type="error">{error}</AlertBanner>}
      <Card>
        {loading ? <PageLoader /> : (
          <ResponsiveTable
            emptyMessage="No pricing rules configured."
            columns={[
              { key: 'material', header: 'Material', render: (r) => r.material_type_id?.name || '—' },
              { key: 'quality', header: 'Quality', render: (r) => r.quality_category_id?.name || '—' },
              { key: 'machine', header: 'Machine', render: (r) => r.machine_id?.machine_code || 'All' },
              { key: 'printing_mode', header: 'Mode', render: (r) => r.printing_mode || 'All' },
              { key: 'pricing_method', header: 'Method', render: (r) => <Badge variant="blue">{r.pricing_method}</Badge> },
              { key: 'rate', header: 'Rate (INR)', render: (r) => <strong>{formatINR(r.rate)}</strong> },
              { key: 'effective_from', header: 'Effective From', render: (r) => formatDate(r.effective_from) },
              { key: 'active', header: 'Status', render: (r) => <Badge variant={r.active ? 'green' : 'gray'}>{r.active ? 'Active' : 'Disabled'}</Badge> },
              ...(canManage ? [{
                key: 'actions',
                header: '',
                render: (r) => (
                  <Button size="sm" variant="ghost" onClick={() => { setEditTarget(r); setEditRate(String(r.rate)); setError(''); }} title="Update Rate">
                    <Edit3 className="h-4 w-4 text-blue-600" />
                  </Button>
                ),
              }] : []),
            ]}
            rows={rules}
          />
        )}
      </Card>
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Pricing Rule">
        <form onSubmit={handleAdd} className="space-y-3">
          {error && <AlertBanner type="error">{error}</AlertBanner>}
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Material *</label><select className="form-input" value={form.material_type_id} onChange={(e) => { const m = materials.find((x) => getId(x) === e.target.value); setForm((p) => ({ ...p, material_type_id: e.target.value, quality_category_id: getId(m?.quality_category_id) || p.quality_category_id })); }}>{materials.map((m) => <option key={getId(m)} value={getId(m)}>{m.name}</option>)}</select></div>
            <div><label className="form-label">Quality *</label><select className="form-input" value={form.quality_category_id} onChange={(e) => setForm((p) => ({ ...p, quality_category_id: e.target.value }))}>{qualities.map((q) => <option key={getId(q)} value={getId(q)}>{q.name}</option>)}</select></div>
            <div><label className="form-label">Method *</label><select className="form-input" value={form.pricing_method} onChange={(e) => setForm((p) => ({ ...p, pricing_method: e.target.value }))}><option value="per_square_foot">Per square foot</option><option value="per_running_foot">Per running foot</option><option value="fixed">Fixed price</option></select></div>
            <div><label className="form-label">Rate (INR) *</label><input type="number" min="0" step="0.01" required className="form-input" value={form.rate} onChange={(e) => setForm((p) => ({ ...p, rate: e.target.value }))} /></div>
            <div><label className="form-label">Machine (Optional)</label><select className="form-input" value={form.machine_id} onChange={(e) => setForm((p) => ({ ...p, machine_id: e.target.value }))}><option value="">All machines</option>{machines.map((m) => <option key={getId(m)} value={getId(m)}>{m.machine_code}</option>)}</select></div>
            <div><label className="form-label">Printing Mode (Optional)</label><input className="form-input" placeholder="All modes" value={form.printing_mode} onChange={(e) => setForm((p) => ({ ...p, printing_mode: e.target.value }))} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button><Button type="submit">Save Rule</Button></div>
        </form>
      </Modal>
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="Update Pricing Rate">
        <form onSubmit={handleEditRate} className="space-y-3">
          {error && <AlertBanner type="error">{error}</AlertBanner>}
          <p className="text-xs text-slate-600">Only future printing jobs will use the new rate.</p>
          <div><label className="form-label">New Rate (INR) *</label><input type="number" min="0" step="0.01" required className="form-input" value={editRate} onChange={(e) => setEditRate(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button><Button type="submit">Update Rate</Button></div>
        </form>
      </Modal>
    </div>
  );
}
