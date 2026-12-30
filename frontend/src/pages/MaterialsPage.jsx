import React, { useEffect, useState, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { materialsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, CardHeader } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { getId, formatApiError } from '../utils/format';

export function MaterialsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(PERMISSIONS.MATERIALS_MANAGE);

  const [qualities, setQualities] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showQ, setShowQ] = useState(false);
  const [showM, setShowM] = useState(false);
  const [qForm, setQForm] = useState({ name: '', description: '' });
  const [mForm, setMForm] = useState({ name: '', description: '', quality_category_id: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [q, m] = await Promise.all([materialsApi.listQualities(), materialsApi.listMaterials()]);
      setQualities(q || []);
      setMaterials(m || []);
      if (!mForm.quality_category_id && q?.length) {
        setMForm((p) => ({ ...p, quality_category_id: getId(q[0]) }));
      }
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [toast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const handleCreateQ = async (e) => {
    e.preventDefault();
    try { await materialsApi.createQuality(qForm); toast.success('Quality category created.'); setShowQ(false); setQForm({ name: '', description: '' }); load(); } catch (err) { toast.error(formatApiError(err)); }
  };

  const handleCreateM = async (e) => {
    e.preventDefault();
    try { await materialsApi.createMaterial(mForm); toast.success('Material type created.'); setShowM(false); setMForm({ name: '', description: '', quality_category_id: getId(qualities[0]) }); load(); } catch (err) { toast.error(formatApiError(err)); }
  };

  const toggleActive = async (type, item) => {
    try {
      if (type === 'quality') await materialsApi.updateQuality(getId(item), { active: !item.active });
      else await materialsApi.updateMaterial(getId(item), { active: !item.active });
      toast.success('Updated status. Historical jobs retain their saved snapshots.');
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold text-slate-900">Material Types &amp; Quality</h1><p className="text-sm text-slate-500">100% database-driven configuration — kept separate from printing modes.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Quality Categories" action={canManage && <Button size="sm" onClick={() => setShowQ(true)}><Plus className="h-3.5 w-3.5" /> Add Quality</Button>} />
          <ResponsiveTable
            columns={[
              { key: 'name', header: 'Name', render: (r) => <span className="font-semibold">{r.name}</span> },
              { key: 'description', header: 'Description' },
              { key: 'active', header: 'Status', render: (r) => <Badge variant={r.active ? 'green' : 'gray'}>{r.active ? 'Active' : 'Inactive'}</Badge> },
              ...(canManage ? [{ key: 'toggle', header: '', render: (r) => <Button size="sm" variant="ghost" onClick={() => toggleActive('quality', r)}>{r.active ? 'Deactivate' : 'Activate'}</Button> }] : []),
            ]}
            rows={qualities}
          />
        </Card>
        <Card>
          <CardHeader title="Material Types" action={canManage && <Button size="sm" onClick={() => setShowM(true)}><Plus className="h-3.5 w-3.5" /> Add Material</Button>} />
          <ResponsiveTable
            columns={[
              { key: 'name', header: 'Material', render: (r) => <span className="font-semibold">{r.name}</span> },
              { key: 'quality', header: 'Quality', render: (r) => r.quality_category_id?.name || '—' },
              { key: 'active', header: 'Status', render: (r) => <Badge variant={r.active ? 'green' : 'gray'}>{r.active ? 'Active' : 'Inactive'}</Badge> },
              ...(canManage ? [{ key: 'toggle', header: '', render: (r) => <Button size="sm" variant="ghost" onClick={() => toggleActive('material', r)}>{r.active ? 'Deactivate' : 'Activate'}</Button> }] : []),
            ]}
            rows={materials}
          />
        </Card>
      </div>
      <Modal open={showQ} onClose={() => setShowQ(false)} title="Add Quality Category">
        <form onSubmit={handleCreateQ} className="space-y-3">
          <div><label className="form-label">Name *</label><input required className="form-input" value={qForm.name} onChange={(e) => setQForm((p) => ({ ...p, name: e.target.value }))} /></div>
          <div><label className="form-label">Description</label><input className="form-input" value={qForm.description} onChange={(e) => setQForm((p) => ({ ...p, description: e.target.value }))} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowQ(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>
      <Modal open={showM} onClose={() => setShowM(false)} title="Add Material Type">
        <form onSubmit={handleCreateM} className="space-y-3">
          <div><label className="form-label">Material Name *</label><input required className="form-input" value={mForm.name} onChange={(e) => setMForm((p) => ({ ...p, name: e.target.value }))} /></div>
          <div><label className="form-label">Quality Category *</label><select required className="form-input" value={mForm.quality_category_id} onChange={(e) => setMForm((p) => ({ ...p, quality_category_id: e.target.value }))}>{qualities.map((q) => <option key={getId(q)} value={getId(q)}>{q.name}</option>)}</select></div>
          <div><label className="form-label">Description</label><input className="form-input" value={mForm.description} onChange={(e) => setMForm((p) => ({ ...p, description: e.target.value }))} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowM(false)}>Cancel</Button><Button type="submit">Save</Button></div>
        </form>
      </Modal>
    </div>
  );
}
