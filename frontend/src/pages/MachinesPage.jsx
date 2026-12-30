import React, { useEffect, useState, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { machinesApi, materialsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { getId, formatApiError } from '../utils/format';
import { inchesToFeet } from '../utils/units';

export function MachinesPage() {
  const { hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const [machines, setMachines] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ machine_name: '', model: '', maximum_roll_width: '10', allow_rotation: true, status: 'Active', supported_material_type_ids: [] });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [machs, mats] = await Promise.all([
        machinesApi.list(),
        isModuleEnabled('materials_pricing_module') ? materialsApi.listMaterials() : Promise.resolve([]),
      ]);
      setMachines(machs || []);
      setMaterials(mats || []);
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const toggleMat = (id) => {
    setForm((p) => ({
      ...p,
      supported_material_type_ids: p.supported_material_type_ids.includes(id)
        ? p.supported_material_type_ids.filter((x) => x !== id)
        : [...p.supported_material_type_ids, id],
    }));
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await machinesApi.create({ ...form, maximum_roll_width: Number(form.maximum_roll_width), measurement_unit: 'feet' });
      toast.success('Machine added.');
      setShowAdd(false);
      setForm({ machine_name: '', model: '', maximum_roll_width: '10', allow_rotation: true, status: 'Active', supported_material_type_ids: [] });
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  const handleStatusChange = async (machine, status) => {
    try {
      await machinesApi.update(machine.id, { status });
      toast.success(`${machine.machine_code} marked ${status}.`);
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Machines</h1><p className="text-sm text-slate-500">Configure supported materials, max roll width, rotation, and maintenance status.</p></div>
        {hasPermission(PERMISSIONS.MACHINES_MANAGE) && <Button onClick={() => setShowAdd(true)}><Plus className="h-4 w-4" /> Add Machine</Button>}
      </div>
      <Card>
        {loading ? <PageLoader /> : (
          <ResponsiveTable
            emptyMessage="No machines configured."
            columns={[
              { key: 'machine_code', header: 'ID', render: (r) => <span className="font-semibold">{r.machine_code}</span> },
              { key: 'machine_name', header: 'Name' },
              { key: 'max_width', header: 'Max Width', render: (r) => `${inchesToFeet(r.maximum_roll_width_in)} ft` },
              { key: 'materials', header: 'Supported Materials', render: (r) => <div className="flex flex-wrap gap-1">{(r.supported_material_types || []).map((m) => <Badge key={getId(m)} variant="blue">{m.name}</Badge>)}</div> },
              { key: 'allow_rotation', header: 'Rotation', render: (r) => r.allow_rotation ? 'Allowed' : 'No' },
              { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
              ...(hasPermission(PERMISSIONS.MACHINES_MANAGE) ? [{
                key: 'actions',
                header: 'Status Control',
                render: (r) => (
                  <select className="rounded border border-slate-300 px-2 py-1 text-xs" value={r.status} onChange={(e) => handleStatusChange(r, e.target.value)}>
                    <option value="Active">Active</option><option value="Maintenance">Maintenance</option><option value="Inactive">Inactive</option>
                  </select>
                ),
              }] : []),
            ]}
            rows={machines}
          />
        )}
      </Card>
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Printing Machine">
        <form onSubmit={handleAdd} className="space-y-3">
          <div><label className="form-label">Machine Name *</label><input required className="form-input" value={form.machine_name} onChange={(e) => setForm((p) => ({ ...p, machine_name: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Model</label><input className="form-input" value={form.model} onChange={(e) => setForm((p) => ({ ...p, model: e.target.value }))} /></div>
            <div><label className="form-label">Max Roll Width (ft) *</label><input type="number" min="0.1" step="any" required className="form-input" value={form.maximum_roll_width} onChange={(e) => setForm((p) => ({ ...p, maximum_roll_width: e.target.value }))} /></div>
          </div>
          <div>
            <label className="form-label">Supported Material Types</label>
            <div className="flex flex-wrap gap-2">
              {materials.map((m) => {
                const id = getId(m);
                return (
                  <label key={id} className="inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs cursor-pointer">
                    <input type="checkbox" checked={form.supported_material_type_ids.includes(id)} onChange={() => toggleMat(id)} />
                    {m.name}
                  </label>
                );
              })}
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={form.allow_rotation} onChange={(e) => setForm((p) => ({ ...p, allow_rotation: e.target.checked }))} /> Allow rotated cutting</label>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button><Button type="submit">Save Machine</Button></div>
        </form>
      </Modal>
    </div>
  );
}
