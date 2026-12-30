import React, { useEffect, useState, useCallback } from 'react';
import { rolesApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, CardHeader, CardBody } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageLoader } from '../components/ui/Feedback';
import { formatApiError } from '../utils/format';

export function RolesPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(PERMISSIONS.ROLES_MANAGE);

  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [draftKeys, setDraftKeys] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, p] = await Promise.all([rolesApi.list(), rolesApi.listPermissions()]);
      setRoles(r || []);
      setPermissions(p || []);
      if (r?.length) {
        const pick = r.find((x) => x.id === selectedRoleId) || r[0];
        setSelectedRoleId(pick.id);
        setDraftKeys(new Set(pick.permissions || []));
      }
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [selectedRoleId, toast]);

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectRole = (role) => {
    setSelectedRoleId(role.id);
    setDraftKeys(new Set(role.permissions || []));
  };

  const toggleKey = (key) => {
    setDraftKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const saveRole = async () => {
    setSaving(true);
    try {
      await rolesApi.update(selectedRoleId, { permission_keys: Array.from(draftKeys) });
      toast.success('Role permissions updated on backend.');
      load();
    } catch (err) { toast.error(formatApiError(err)); } finally { setSaving(false); }
  };

  if (loading) return <PageLoader />;
  const currentRole = roles.find((r) => r.id === selectedRoleId);

  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-bold text-slate-900">Roles &amp; Permissions Matrix</h1><p className="text-sm text-slate-500">All permission checks are enforced strictly on the Express backend.</p></div>
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        <Card className="lg:col-span-1">
          <CardHeader title="Roles" />
          <CardBody className="space-y-2">
            {roles.map((r) => (
              <button
                type="button"
                key={r.id}
                onClick={() => selectRole(r)}
                className={`w-full text-left rounded-lg border px-3 py-2.5 text-sm transition-colors ${selectedRoleId === r.id ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold' : 'border-slate-200 hover:bg-slate-50'}`}
              >
                <div className="flex items-center justify-between">
                  <span>{r.role_name}</span>
                  <Badge variant="gray">{(r.permissions || []).length}</Badge>
                </div>
              </button>
            ))}
          </CardBody>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader
            title={currentRole ? `${currentRole.role_name} Permissions` : 'Permissions'}
            action={canManage && <Button onClick={saveRole} loading={saving}>Save Matrix</Button>}
          />
          <CardBody className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {permissions.map((p) => (
              <label key={p.permission_key} className="flex items-start gap-2 rounded-lg border p-2.5 text-xs cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={draftKeys.has(p.permission_key)}
                  onChange={() => toggleKey(p.permission_key)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <span><strong>{p.permission_key}</strong><br /><span className="text-slate-500">{p.description}</span></span>
              </label>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
