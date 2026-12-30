import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Eye, SlidersHorizontal } from 'lucide-react';
import { rollsApi, materialsApi, suppliersApi, machinesApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { DimensionInput } from '../components/ui/DimensionInput';
import { StockAdjustmentModal } from '../components/modals/StockAdjustmentModal';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, formatINR, getId, toInputDate, toNum, formatApiError } from '../utils/format';
import { buildDimensionPayload, formatInches } from '../utils/units';

export function RollsPage() {
  const { hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();

  const [rolls, setRolls] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [qualities, setQualities] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [detail, setDetail] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);

  const [formUnit, setFormUnit] = useState('feet');
  const [widthDim, setWidthDim] = useState({ value: '10', feet: '10', inches: '0' });
  const [lenDim, setLenDim] = useState({ value: '100', feet: '100', inches: '0' });
  const [form, setForm] = useState({
    roll_name: '',
    material_type_id: '',
    quality_category_id: '',
    purchase_date: toInputDate(),
    purchase_price: '',
    supplier_id: '',
    assigned_machine_id: '',
    notes: '',
    record_expense: true,
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rollsRes, mats, quals, sups, machs] = await Promise.all([
        rollsApi.list({ status: statusFilter, limit: 100 }),
        isModuleEnabled('materials_pricing_module') ? materialsApi.listMaterials() : Promise.resolve([]),
        isModuleEnabled('materials_pricing_module') ? materialsApi.listQualities() : Promise.resolve([]),
        isModuleEnabled('suppliers_expenses_module') && hasPermission(PERMISSIONS.SUPPLIERS_VIEW) ? suppliersApi.list() : Promise.resolve([]),
        isModuleEnabled('machines_module') ? machinesApi.list() : Promise.resolve([]),
      ]);
      setRolls(rollsRes.items || []);
      setMaterials(mats || []);
      setQualities(quals || []);
      setSuppliers(sups || []);
      setMachines(machs || []);
      if (!form.material_type_id && mats?.length) {
        setForm((p) => ({
          ...p,
          material_type_id: getId(mats[0]),
          quality_category_id: getId(mats[0].quality_category_id),
        }));
      }
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, hasPermission, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const handleCreateRoll = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        supplier_id: form.supplier_id || null,
        assigned_machine_id: form.assigned_machine_id || null,
        measurement_unit: formUnit,
        purchase_price: Number(form.purchase_price),
        ...buildDimensionPayload('width', { unit: formUnit, ...widthDim }),
        ...buildDimensionPayload('length', { unit: formUnit, ...lenDim }),
      };
      if (formUnit === 'feet') {
        payload.total_length = Number(lenDim.value);
      } else if (formUnit === 'inches') {
        payload.original_length_in = Number(lenDim.value);
      }
      const created = await rollsApi.create(payload);
      toast.success(`Added roll ${created.roll_code} (first-use date remains blank until first job).`);
      setShowAdd(false);
      load();
    } catch (err) {
      setFormError(formatApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const openDetails = async (id) => {
    try {
      setDetail(await rollsApi.get(id));
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const handleAdjust = async (rollId, payload) => {
    await rollsApi.adjustStock(rollId, payload);
    toast.success('Roll stock adjusted and logged in activity history.');
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Flex Rolls</h1>
          <p className="text-sm text-slate-500">Purchase date and first-use date are tracked separately on every roll.</p>
        </div>
        {hasPermission(PERMISSIONS.ROLLS_CREATE) && (
          <Button onClick={() => { setFormError(''); setShowAdd(true); }}>
            <Plus className="h-4 w-4" /> Add New Roll
          </Button>
        )}
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-wrap gap-3">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input max-w-xs">
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Completed">Completed</option>
            <option value="Inactive">Inactive</option>
            <option value="Damaged">Damaged</option>
          </select>
        </div>

        {loading ? (
          <PageLoader />
        ) : (
          <ResponsiveTable
            emptyMessage="No flex rolls found."
            columns={[
              { key: 'roll_code', header: 'Roll ID', render: (r) => <span className="font-semibold text-slate-900">{r.roll_code}</span> },
              { key: 'material', header: 'Material / Quality', render: (r) => `${r.material_type_id?.name || ''} (${r.quality_category_id?.name || ''})` },
              { key: 'width', header: 'Width', render: (r) => formatInches(r.width_in, r.measurement_unit) },
              { key: 'remaining', header: 'Remaining / Total', render: (r) => <span><strong>{formatInches(r.remaining_length_in, r.measurement_unit)}</strong> / {formatInches(r.original_length_in, r.measurement_unit)}</span> },
              { key: 'purchase_date', header: 'Purchase Date', render: (r) => formatDate(r.purchase_date) },
              { key: 'first_use_date', header: 'First Use Date', render: (r) => r.first_use_date ? formatDate(r.first_use_date) : <span className="text-slate-400">Unused</span> },
              { key: 'purchase_price', header: 'Cost', render: (r) => formatINR(r.purchase_price) },
              { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => openDetails(r.id)} title="View Roll Details"><Eye className="h-4 w-4" /></Button>
                    {hasPermission(PERMISSIONS.ROLLS_ADJUST_STOCK) && (
                      <Button size="sm" variant="ghost" onClick={() => setAdjustTarget(r)} title="Adjust Stock">
                        <SlidersHorizontal className="h-4 w-4 text-orange-600" />
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
            rows={rolls}
          />
        )}
      </Card>

      {/* Add Roll Modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add New Flex Roll" size="lg">
        <form onSubmit={handleCreateRoll} className="space-y-4">
          {formError && <AlertBanner type="error">{formError}</AlertBanner>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="form-label">Roll Name (Optional)</label><input className="form-input" value={form.roll_name} onChange={(e) => setForm((p) => ({ ...p, roll_name: e.target.value }))} placeholder="Batch A White" /></div>
            <div><label className="form-label">Measurement Unit</label><select className="form-input" value={formUnit} onChange={(e) => setFormUnit(e.target.value)}><option value="feet">Feet</option><option value="inches">Inches</option><option value="mixed">Mixed (ft + in)</option></select></div>
            <div>
              <label className="form-label">Material Type *</label>
              <select
                className="form-input"
                value={form.material_type_id}
                onChange={(e) => {
                  const mat = materials.find((m) => getId(m) === e.target.value);
                  setForm((p) => ({ ...p, material_type_id: e.target.value, quality_category_id: getId(mat?.quality_category_id) || p.quality_category_id }));
                }}
              >
                {materials.filter((m) => m.active).map((m) => <option key={getId(m)} value={getId(m)}>{m.name}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Quality Category *</label>
              <select className="form-input" value={form.quality_category_id} onChange={(e) => setForm((p) => ({ ...p, quality_category_id: e.target.value }))}>
                {qualities.filter((q) => q.active).map((q) => <option key={getId(q)} value={getId(q)}>{q.name}</option>)}
              </select>
            </div>
            <DimensionInput label="Roll Width" unit={formUnit} {...widthDim} onChange={(n) => setWidthDim((p) => ({ ...p, ...n }))} idPrefix="roll-w" required />
            <DimensionInput label="Total Roll Length" unit={formUnit} {...lenDim} onChange={(n) => setLenDim((p) => ({ ...p, ...n }))} idPrefix="roll-l" required />
            <div><label className="form-label">Purchase Date *</label><input type="date" required className="form-input" value={form.purchase_date} onChange={(e) => setForm((p) => ({ ...p, purchase_date: e.target.value }))} /></div>
            <div><label className="form-label">Purchase Price (INR) *</label><input type="number" min="0" step="0.01" required className="form-input" value={form.purchase_price} onChange={(e) => setForm((p) => ({ ...p, purchase_price: e.target.value }))} /></div>
            <div><label className="form-label">Supplier</label><select className="form-input" value={form.supplier_id} onChange={(e) => setForm((p) => ({ ...p, supplier_id: e.target.value }))}><option value="">None</option>{suppliers.map((s) => <option key={getId(s)} value={getId(s)}>{s.supplier_name}</option>)}</select></div>
            <div><label className="form-label">Assigned Machine</label><select className="form-input" value={form.assigned_machine_id} onChange={(e) => setForm((p) => ({ ...p, assigned_machine_id: e.target.value }))}><option value="">Any compatible</option>{machines.map((m) => <option key={getId(m)} value={getId(m)}>{m.machine_code} — {m.machine_name}</option>)}</select></div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.record_expense} onChange={(e) => setForm((p) => ({ ...p, record_expense: e.target.checked }))} className="rounded border-slate-300 text-blue-600" />
            Also record purchase as a Flex Roll Purchase expense
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save Roll</Button>
          </div>
        </form>
      </Modal>

      {/* Roll Details Modal */}
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={`Roll Details — ${detail?.roll?.roll_code || ''}`} size="lg">
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-lg p-3">
              <div><p className="text-xs text-slate-500">Purchase Date</p><p className="font-semibold">{formatDate(detail.roll.purchase_date)}</p></div>
              <div><p className="text-xs text-slate-500">First-Use Date</p><p className="font-semibold">{detail.roll.first_use_date ? formatDate(detail.roll.first_use_date) : 'Unused'}</p></div>
              <div><p className="text-xs text-slate-500">Width × Remaining</p><p className="font-semibold">{formatInches(detail.roll.width_in, 'feet')} × {formatInches(detail.roll.remaining_length_in, 'feet')}</p></div>
              <div><p className="text-xs text-slate-500">Purchase Price</p><p className="font-semibold">{formatINR(detail.roll.purchase_price)}</p></div>
            </div>
            <div>
              <h4 className="font-semibold mb-1.5">Leftover Pieces Created ({detail.leftover_pieces?.length || 0})</h4>
              <div className="flex flex-wrap gap-2">
                {(detail.leftover_pieces || []).map((p) => (
                  <Badge key={p._id || p.id} variant={p.status}>
                    {p.piece_code}: {formatInches(toNum(p.width_in), 'feet')}×{formatInches(toNum(p.length_in), 'feet')} ({p.status})
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-semibold mb-1.5">Stock Transaction History ({detail.transactions?.length || 0})</h4>
              <div className="space-y-1 max-h-56 overflow-y-auto">
                {(detail.transactions || []).map((t) => (
                  <div key={t._id || t.id} className="rounded border px-3 py-1.5 text-xs flex justify-between gap-2">
                    <span><strong>{t.transaction_type}</strong> — {t.reason}</span>
                    <span className="text-slate-500 whitespace-nowrap">{formatDate(t.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <StockAdjustmentModal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        roll={adjustTarget}
        onSubmit={handleAdjust}
      />
    </div>
  );
}
