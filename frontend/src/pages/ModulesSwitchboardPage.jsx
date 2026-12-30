import React, { useEffect, useState, useCallback } from 'react';
import { Eye, EyeOff, ArrowUp, ArrowDown, Save, ShieldCheck, Plus, Trash2 } from 'lucide-react';
import { modulesApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Card, CardHeader, CardBody } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { AlertBanner, PageLoader } from '../components/ui/Feedback';
import { formatApiError } from '../utils/format';

const MODULE_GROUPS = [
  { key: 'v1_simple_billing', title: 'Simple Order & Billing', desc: '1-screen register replacement for customer orders, sizes, roll types, and negotiated totals.', stage: 'v1 Core' },
  { key: 'balance_dues_module', title: 'Pending Balances & Dues Recovery', desc: 'Date-filtered pending balance list with one-click balance collection.', stage: 'v1 Core' },
  { key: 'rolls_inventory_module', title: 'Flex Rolls Inventory', desc: 'Track roll purchases, widths, lengths, first-use dates, and stock corrections.', stage: 'v2' },
  { key: 'leftover_bits_module', title: 'Leftover Bits & Cutting Engine', desc: 'Track reusable cut pieces, rotation matching, and scrap separation.', stage: 'v2' },
  { key: 'machines_module', title: 'Machines Management', desc: 'Configure printing machines, compatibility, and maintenance status.', stage: 'v2' },
  { key: 'roles_module', title: 'Advanced Roles & Permissions Matrix', desc: 'Custom role definitions and granular permission checkboxes.', stage: 'v2' },
  { key: 'materials_pricing_module', title: 'Material Types & Pricing Rules', desc: 'Database-driven material categories and automated pricing rule engine.', stage: 'v2' },
  { key: 'suppliers_expenses_module', title: 'Suppliers & Expenses', desc: 'Vendor management and shop expense recording.', stage: 'v2/v3' },
  { key: 'reports_module', title: 'Full Analytics & Exports', desc: 'Daily/weekly/monthly charts and CSV/Excel exports.', stage: 'v2/v3' },
  { key: 'profit_calculations_module', title: 'Roll-Cost Profit Calculations', desc: 'Deferred to v3 — clearly labeled off / coming later.', stage: 'v3 (Later)', lockedOffNote: true },
];

export function ModulesSwitchboardPage() {
  const { reloadModules } = useAuth();
  const toast = useToast();
  const [modules, setModules] = useState(null);
  const [fields, setFields] = useState([]);
  const [refRate, setRefRate] = useState('10');
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');
  const [savingFields, setSavingFields] = useState(false);

  const [showAddField, setShowAddField] = useState(false);
  const [newField, setNewField] = useState({ label: '', type: 'text', options: '', required: false, placeholder: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await modulesApi.get();
      setModules(data.modules || {});
      setRefRate(String(data.modules?.reference_rate_per_sqft ?? 10));
      setFields(
        [...(data.order_fields || [])]
          .sort((a, b) => (a.order || 0) - (b.order || 0))
          .map((f) => ({
            ...f,
            optionsText: Array.isArray(f.options) ? f.options.join(', ') : '',
          }))
      );
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const toggleModule = async (key) => {
    const nextVal = !modules[key];
    setSavingKey(key);
    try {
      const res = await modulesApi.update({ [key]: nextVal });
      setModules(res.modules);
      await reloadModules();
      toast.success(`${MODULE_GROUPS.find((g) => g.key === key)?.title || key} turned ${nextVal ? 'ON' : 'OFF'}.`);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setSavingKey('');
    }
  };

  const saveReferenceRate = async () => {
    setSavingKey('reference_rate_per_sqft');
    try {
      const res = await modulesApi.update({ reference_rate_per_sqft: Number(refRate) || 0 });
      setModules(res.modules);
      await reloadModules();
      toast.success('Updated non-blocking reference rate helper hint.');
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setSavingKey('');
    }
  };

  const moveField = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= fields.length) return;
    const copy = [...fields];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setFields(copy.map((f, i) => ({ ...f, order: i + 1 })));
  };

  const handleAddCustomField = (e) => {
    e.preventDefault();
    const rawKey = newField.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!rawKey) return;
    const key = fields.some((f) => f.key === rawKey) ? `${rawKey}_${Date.now().toString().slice(-3)}` : rawKey;
    setFields((prev) => [
      ...prev,
      {
        key,
        label: newField.label.trim(),
        type: newField.type,
        optionsText: newField.options,
        placeholder: newField.placeholder,
        required: newField.required,
        visible: true,
        show_in_form: true,
        is_custom: true,
        order: prev.length + 1,
      },
    ]);
    setNewField({ label: '', type: 'text', options: '', required: false, placeholder: '' });
    setShowAddField(false);
    toast.success('Custom field added to draft — click "Save Form & Columns" to apply.');
  };

  const removeCustomField = (key) => {
    setFields((prev) => prev.filter((f) => f.key !== key).map((f, i) => ({ ...f, order: i + 1 })));
  };

  const saveFields = async () => {
    setSavingFields(true);
    try {
      const payload = fields.map((f, i) => ({
        key: f.key,
        label: f.label,
        type: f.type || 'text',
        ...(f.type === 'select' || f.key === 'roll_type'
          ? { options: (f.optionsText || '').split(',').map((o) => o.trim()).filter(Boolean) }
          : {}),
        placeholder: f.placeholder || '',
        required: Boolean(f.required),
        visible: Boolean(f.visible),
        show_in_form: Boolean(f.show_in_form),
        is_custom: Boolean(f.is_custom),
        order: i + 1,
      }));
      const updated = await modulesApi.updateOrderFields(payload);
      setFields(updated.map((f) => ({ ...f, optionsText: Array.isArray(f.options) ? f.options.join(', ') : '' })));
      await reloadModules();
      toast.success('Saved order form, roll options & table columns!');
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setSavingFields(false);
    }
  };

  if (loading || !modules) return <PageLoader label="Loading modules..." />;

  const activeList = MODULE_GROUPS.filter((g) => modules[g.key]);
  const hiddenList = MODULE_GROUPS.filter((g) => !modules[g.key]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Modules &amp; Features</h1>
        <p className="text-sm text-slate-500">
          Turn modules ON or OFF anytime, customize roll options (White Roll, Black Roll, etc.), and edit the employee order form with zero code changes.
        </p>
      </div>

      <AlertBanner type="info" title="Data Safety Guarantee">
        All historical rolls, leftover pieces, pricing rules, and reports remain safely stored in MongoDB even while hidden for v1.
      </AlertBanner>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title={`Currently Visible to Employees (${activeList.length})`} subtitle="Active screens & API endpoints" action={<Eye className="h-4 w-4 text-green-600" />} />
          <CardBody className="space-y-3">
            {activeList.map((m) => (
              <div key={m.key} className="flex items-start justify-between gap-3 rounded-lg border border-green-200 bg-green-50/50 p-3">
                <div>
                  <div className="flex items-center gap-2"><span className="text-sm font-semibold text-slate-900">{m.title}</span><Badge variant="green">{m.stage}</Badge></div>
                  <p className="text-xs text-slate-600 mt-0.5">{m.desc}</p>
                </div>
                <button type="button" disabled={savingKey === m.key} onClick={() => toggleModule(m.key)} className="shrink-0 rounded-full bg-green-600 px-3 py-1 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50" aria-label={`Turn off ${m.title}`}>ON</button>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`Hidden / Off for Now (${hiddenList.length})`} subtitle="Blocked on backend (403) & hidden from navigation" action={<EyeOff className="h-4 w-4 text-slate-500" />} />
          <CardBody className="space-y-3">
            {hiddenList.map((m) => (
              <div key={m.key} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap"><span className="text-sm font-semibold text-slate-700">{m.title}</span><Badge variant={m.lockedOffNote ? 'orange' : 'gray'}>{m.stage}</Badge></div>
                  <p className="text-xs text-slate-500 mt-0.5">{m.desc}</p>
                </div>
                <button type="button" disabled={savingKey === m.key} onClick={() => toggleModule(m.key)} className="shrink-0 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:border-blue-400 hover:text-blue-700 disabled:opacity-50" aria-label={`Turn on ${m.title}`}>OFF</button>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Non-Blocking Price Reference Hint" subtitle="Shown on the Simple Order screen as a guide without forcing exact math." />
        <CardBody className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="max-w-xs w-full">
            <label className="form-label">Reference Rate (₹ / sq.ft)</label>
            <input type="number" min="0" step="0.5" value={refRate} onChange={(e) => setRefRate(e.target.value)} className="form-input" />
          </div>
          <Button onClick={saveReferenceRate} loading={savingKey === 'reference_rate_per_sqft'}><Save className="h-4 w-4" /> Save Hint Rate</Button>
        </CardBody>
      </Card>

      {/* Full Admin Order Form & Table Builder */}
      <Card>
        <CardHeader
          title="Order Form & Table Builder (Admin Full Control)"
          subtitle="Rename labels, edit Roll Type dropdown options (comma-separated), mark fields required, reorder, or add custom fields — no code changes."
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setShowAddField(true)}><Plus className="h-4 w-4" /> Add Custom Field</Button>
              <Button onClick={saveFields} loading={savingFields}><ShieldCheck className="h-4 w-4" /> Save Form &amp; Columns</Button>
            </div>
          }
        />
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">Order</th>
                <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">Field / Key</th>
                <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">Display Label</th>
                <th className="px-3 py-2.5 text-left text-xs font-semibold text-slate-600">Dropdown Options (comma-separated)</th>
                <th className="px-3 py-2.5 text-center text-xs font-semibold text-slate-600">Table</th>
                <th className="px-3 py-2.5 text-center text-xs font-semibold text-slate-600">Form</th>
                <th className="px-3 py-2.5 text-center text-xs font-semibold text-slate-600">Req</th>
                <th className="px-3 py-2.5 text-center text-xs font-semibold text-slate-600" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {fields.map((f, idx) => (
                <tr key={f.key}>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div className="inline-flex items-center gap-0.5">
                      <button type="button" onClick={() => moveField(idx, -1)} disabled={idx === 0} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move ${f.key} up`}><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => moveField(idx, 1)} disabled={idx === fields.length - 1} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move ${f.key} down`}><ArrowDown className="h-3.5 w-3.5" /></button>
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-500">
                    {f.key} {f.is_custom && <Badge variant="blue" className="ml-1">custom</Badge>}
                  </td>
                  <td className="px-3 py-2">
                    <input className="form-input py-1.5 text-xs min-w-[140px]" value={f.label} onChange={(e) => setFields((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} />
                  </td>
                  <td className="px-3 py-2">
                    {f.type === 'select' || f.key === 'roll_type' ? (
                      <input
                        className="form-input py-1.5 text-xs min-w-[200px]"
                        placeholder="White Roll (Normal), Black Roll (Premium)"
                        value={f.optionsText ?? ''}
                        onChange={(e) => setFields((prev) => prev.map((x, i) => (i === idx ? { ...x, optionsText: e.target.value } : x)))}
                      />
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center"><input type="checkbox" checked={Boolean(f.visible)} onChange={(e) => setFields((prev) => prev.map((x, i) => (i === idx ? { ...x, visible: e.target.checked } : x)))} className="h-4 w-4 rounded border-slate-300 text-blue-600" /></td>
                  <td className="px-3 py-2 text-center"><input type="checkbox" checked={Boolean(f.show_in_form)} onChange={(e) => setFields((prev) => prev.map((x, i) => (i === idx ? { ...x, show_in_form: e.target.checked } : x)))} className="h-4 w-4 rounded border-slate-300 text-blue-600" /></td>
                  <td className="px-3 py-2 text-center"><input type="checkbox" checked={Boolean(f.required)} onChange={(e) => setFields((prev) => prev.map((x, i) => (i === idx ? { ...x, required: e.target.checked } : x)))} className="h-4 w-4 rounded border-slate-300 text-blue-600" /></td>
                  <td className="px-3 py-2 text-center">
                    {f.is_custom && (
                      <button type="button" onClick={() => removeCustomField(f.key)} className="rounded p-1 text-red-600 hover:bg-red-50" title="Remove custom field">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={showAddField} onClose={() => setShowAddField(false)} title="Add Custom Field to Order Form">
        <form onSubmit={handleAddCustomField} className="space-y-3">
          <div><label className="form-label">Field Label *</label><input required className="form-input" placeholder="e.g. Eyelets / Finishing, Designer Name" value={newField.label} onChange={(e) => setNewField((p) => ({ ...p, label: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Field Type</label>
              <select className="form-input" value={newField.type} onChange={(e) => setNewField((p) => ({ ...p, type: e.target.value }))}>
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="date">Date</option>
                <option value="tel">Phone</option>
                <option value="select">Dropdown List</option>
              </select>
            </div>
            <div><label className="form-label">Placeholder</label><input className="form-input" value={newField.placeholder} onChange={(e) => setNewField((p) => ({ ...p, placeholder: e.target.value }))} /></div>
          </div>
          {newField.type === 'select' && (
            <div><label className="form-label">Dropdown Options (comma-separated) *</label><input required className="form-input" placeholder="Option A, Option B, Option C" value={newField.options} onChange={(e) => setNewField((p) => ({ ...p, options: e.target.value }))} /></div>
          )}
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={newField.required} onChange={(e) => setNewField((p) => ({ ...p, required: e.target.checked }))} /> Required field</label>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowAddField(false)}>Cancel</Button><Button type="submit">Add Field</Button></div>
        </form>
      </Modal>
    </div>
  );
}
