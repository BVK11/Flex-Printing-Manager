import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Shield, KeyRound, Edit3 } from 'lucide-react';
import { usersApi, rolesApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { getId, formatApiError } from '../utils/format';

export function EmployeesPage() {
  const { hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(PERMISSIONS.USERS_MANAGE);
  const rolesModuleOn = isModuleEnabled('roles_module');
  const canRoles = rolesModuleOn && hasPermission(PERMISSIONS.ROLES_MANAGE);

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [allPerms, setAllPerms] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ full_name: '', email: '', username: '', phone: '', password: '', role_id: '' });

  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideMap, setOverrideMap] = useState({});
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ full_name: '', username: '', phone: '', role_id: '' });
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, rRes, pRes] = await Promise.all([
        usersApi.list({ limit: 100 }),
        usersApi.listRoleOptions(),
        rolesModuleOn && hasPermission(PERMISSIONS.ROLES_VIEW) ? rolesApi.listPermissions() : Promise.resolve([]),
      ]);
      setUsers(uRes.items || []);
      setRoles(rRes || []);
      setAllPerms(pRes || []);
      setForm((p) => (!p.role_id && rRes?.length ? { ...p, role_id: getId(rRes[0]) } : p));
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [hasPermission, rolesModuleOn, toast]);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        role_id: form.role_id,
      };
      if (form.username && form.username.trim().length > 0) {
        payload.username = form.username.trim();
      }
      await usersApi.create(payload);
      toast.success('Employee account created.');
      setShowAdd(false);
      setForm({ full_name: '', email: '', username: '', phone: '', password: '', role_id: getId(roles[0]) });
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  const toggleStatus = async (u) => {
    const nextStatus = u.account_status === 'Active' ? 'Inactive' : 'Active';
    try {
      await usersApi.update(u.id, { account_status: nextStatus, reason: `Account set to ${nextStatus} by admin` });
      toast.success(`${u.full_name} is now ${nextStatus}.`);
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  const openOverrides = (u) => {
    const map = {};
    (u.permissions || []).forEach((k) => { map[k] = true; });
    setOverrideMap(map);
    setOverrideTarget(u);
  };

  const saveOverrides = async () => {
    try {
      const overrides = allPerms.map((p) => ({
        permission_key: p.permission_key,
        allowed: Boolean(overrideMap[p.permission_key]),
      }));
      await usersApi.setPermissions(overrideTarget.id, { overrides, reason: 'Admin updated per-user permission overrides' });
      toast.success(`Updated permissions for ${overrideTarget.full_name}.`);
      setOverrideTarget(null);
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  const openEdit = (u) => {
    setEditTarget(u);
    setEditForm({
      full_name: u.full_name || '',
      username: u.username || '',
      phone: u.phone || '',
      role_id: u.role_id || getId(roles[0]),
    });
  };

  const handleEditUser = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        full_name: editForm.full_name.trim(),
        phone: editForm.phone.trim(),
        role_id: editForm.role_id,
      };
      if (editForm.username.trim()) payload.username = editForm.username.trim();
      await usersApi.update(editTarget.id, payload);
      toast.success(`Updated account for ${editForm.full_name}.`);
      setEditTarget(null);
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  const handleAdminReset = async (e) => {
    e.preventDefault();
    try {
      await usersApi.resetPassword(resetTarget.id, { new_password: newPassword });
      toast.success(`Password reset for ${resetTarget.full_name}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) { toast.error(formatApiError(err)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Employees &amp; User Accounts</h1><p className="text-sm text-slate-500">Create accounts, deactivate staff, reset passwords, and apply per-user permission overrides.</p></div>
        {canManage && <Button onClick={() => setShowAdd(true)}><Plus className="h-4 w-4" /> Add Employee</Button>}
      </div>
      <Card>
        {loading ? <PageLoader /> : (
          <ResponsiveTable
            columns={[
              { key: 'full_name', header: 'Name', render: (r) => <span className="font-semibold text-slate-900">{r.full_name}</span> },
              { key: 'username', header: 'Username', render: (r) => r.username ? <span className="font-mono text-xs text-slate-800">{r.username}</span> : <span className="text-xs text-slate-400">Not set</span> },
              { key: 'email', header: 'Email' },
              { key: 'role_name', header: 'Role', render: (r) => <Badge variant="blue">{r.role_name}</Badge> },
              { key: 'perms', header: 'Effective Permissions', render: (r) => <span className="text-xs text-slate-600">{(r.permissions || []).length} granted</span> },
              { key: 'account_status', header: 'Status', render: (r) => <Badge>{r.account_status}</Badge> },
              {
                key: 'actions',
                header: 'Actions',
                render: (r) => (
                  <div className="flex items-center gap-1">
                    {canManage && <Button size="sm" variant="ghost" onClick={() => openEdit(r)} title="Edit User / Set Username"><Edit3 className="h-4 w-4 text-slate-600" /></Button>}
                    {canRoles && <Button size="sm" variant="ghost" onClick={() => openOverrides(r)} title="Permission Overrides"><Shield className="h-4 w-4 text-blue-600" /></Button>}
                    {canManage && <Button size="sm" variant="ghost" onClick={() => { setResetTarget(r); setNewPassword(''); }} title="Reset Password"><KeyRound className="h-4 w-4 text-orange-600" /></Button>}
                    {canManage && <Button size="sm" variant="secondary" onClick={() => toggleStatus(r)}>{r.account_status === 'Active' ? 'Deactivate' : 'Activate'}</Button>}
                  </div>
                ),
              },
            ]}
            rows={users}
          />
        )}
      </Card>

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Create User Account">
        <form onSubmit={handleAdd} className="space-y-3">
          <div><label className="form-label">Full Name *</label><input required className="form-input" value={form.full_name} onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Username (for login)</label><input minLength={3} className="form-input" placeholder="e.g. karthik" value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))} /></div>
            <div><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} /></div>
          </div>
          <div><label className="form-label">Email *</label><input type="email" required className="form-input" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Role *</label><select className="form-input" value={form.role_id} onChange={(e) => setForm((p) => ({ ...p, role_id: e.target.value }))}>{roles.map((r) => <option key={getId(r)} value={getId(r)}>{r.role_name}</option>)}</select></div>
            <div><label className="form-label">Initial Password *</label><input type="password" minLength={6} required className="form-input" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} /></div>
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button><Button type="submit">Create Account</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(overrideTarget)} onClose={() => setOverrideTarget(null)} title={`Per-User Permission Overrides — ${overrideTarget?.full_name || ''}`} size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-96 overflow-y-auto p-1">
            {allPerms.map((p) => (
              <label key={p.permission_key} className="flex items-start gap-2 rounded-lg border p-2 text-xs cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={Boolean(overrideMap[p.permission_key])}
                  onChange={(e) => setOverrideMap((prev) => ({ ...prev, [p.permission_key]: e.target.checked }))}
                  className="mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <span><strong>{p.permission_key}</strong><br /><span className="text-slate-500">{p.description}</span></span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOverrideTarget(null)}>Cancel</Button><Button onClick={saveOverrides}>Save Overrides</Button></div>
        </div>
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit User — ${editTarget?.full_name || ''}`}>
        <form onSubmit={handleEditUser} className="space-y-3">
          <div><label className="form-label">Full Name *</label><input required className="form-input" value={editForm.full_name} onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Username (for login)</label><input minLength={3} className="form-input" placeholder="e.g. karthik" value={editForm.username} onChange={(e) => setEditForm((p) => ({ ...p, username: e.target.value }))} /></div>
            <div><label className="form-label">Phone</label><input className="form-input" value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} /></div>
          </div>
          <div><label className="form-label">Role *</label><select className="form-input" value={editForm.role_id} onChange={(e) => setEditForm((p) => ({ ...p, role_id: e.target.value }))}>{roles.map((r) => <option key={getId(r)} value={getId(r)}>{r.role_name}</option>)}</select></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button><Button type="submit">Save Changes</Button></div>
        </form>
      </Modal>

      <Modal open={Boolean(resetTarget)} onClose={() => setResetTarget(null)} title={`Reset Password — ${resetTarget?.full_name || ''}`}>
        <form onSubmit={handleAdminReset} className="space-y-3">
          <div><label className="form-label">New Password *</label><input type="password" minLength={6} required className="form-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setResetTarget(null)}>Cancel</Button><Button type="submit" variant="warning">Reset Password</Button></div>
        </form>
      </Modal>
    </div>
  );
}
