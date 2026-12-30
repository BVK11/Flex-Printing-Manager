import React, { useEffect, useState, useCallback } from 'react';
import { settingsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, CardHeader, CardBody } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { PageLoader } from '../components/ui/Feedback';
import { formatApiError } from '../utils/format';

export function SettingsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canManage = hasPermission(PERMISSIONS.SETTINGS_MANAGE);
  const [settings, setSettings] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const items = await settingsApi.list();
      setSettings(items || []);
      const d = {};
      (items || []).forEach((s) => {
        d[s.setting_key] = Array.isArray(s.setting_value) ? s.setting_value.join(', ') : String(s.setting_value ?? '');
      });
      setDrafts(d);
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (item) => {
    const raw = drafts[item.setting_key];
    const value = Array.isArray(item.setting_value) ? raw.split(',').map((s) => s.trim()).filter(Boolean) : raw;
    try {
      await settingsApi.upsert(item.setting_key, { setting_value: value, description: item.description });
      toast.success(`Saved setting "${item.setting_key}".`);
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-5 max-w-4xl">
      <div><h1 className="text-2xl font-bold text-slate-900">Shop Settings</h1><p className="text-sm text-slate-500">Configure shop details, printing modes, payment methods, and units without changing code.</p></div>
      <Card>
        <CardHeader title="Dynamic Configuration" />
        <CardBody className="divide-y divide-slate-100">
          {settings.map((s) => (
            <div key={s.setting_key} className="py-3 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="sm:w-60 shrink-0">
                <p className="text-sm font-semibold text-slate-900">{s.setting_key}</p>
                <p className="text-xs text-slate-500">{s.description}</p>
              </div>
              <input
                disabled={!canManage}
                className="form-input flex-1"
                value={drafts[s.setting_key] ?? ''}
                onChange={(e) => setDrafts((p) => ({ ...p, [s.setting_key]: e.target.value }))}
              />
              {canManage && <Button size="sm" onClick={() => handleSave(s)}>Save</Button>}
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
