import React, { useEffect, useState, useCallback } from 'react';
import { Eye, Trash2 } from 'lucide-react';
import { auditApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { JsonDiffViewer } from '../components/modals/JsonDiffViewer';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDateTime, formatApiError } from '../utils/format';

export function ActivityLogsPage() {
  const { isAdminPortal, hasPermission } = useAuth();
  const canClear = isAdminPortal || hasPermission(PERMISSIONS.SETTINGS_MANAGE);
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [showClear, setShowClear] = useState(false);
  const [beforeDate, setBeforeDate] = useState('');
  const [clearing, setClearing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await auditApi.list({ action: actionFilter, limit: 100 });
      setLogs(res.items || []);
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [actionFilter, toast]);

  useEffect(() => { load(); }, [load]);

  const handleClearLogs = async () => {
    setClearing(true);
    try {
      const res = await auditApi.clear(beforeDate);
      toast.success(`Cleared ${res.deleted_count} history log(s).`);
      setShowClear(false);
      setBeforeDate('');
      load();
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Activity Logs</h1><p className="text-sm text-slate-500">Full audit trail with previous/new values, user, timestamp, and mandatory adjustment reasons.</p></div>
        {canClear && (
          <Button variant="danger" onClick={() => setShowClear(true)}>
            <Trash2 className="h-4 w-4" /> Clear History Logs
          </Button>
        )}
      </div>
      <Card>
        <div className="p-4 border-b border-slate-100">
          <select className="form-input max-w-xs" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
            <option value="">All Actions</option>
            <option value="PRINTING_JOB_CREATED">PRINTING_JOB_CREATED</option>
            <option value="PRINTING_JOB_EDITED">PRINTING_JOB_EDITED</option>
            <option value="PRINTING_JOB_CANCELLED">PRINTING_JOB_CANCELLED</option>
            <option value="ROLL_ADDED">ROLL_ADDED</option>
            <option value="STOCK_ADJUSTED">STOCK_ADJUSTED</option>
            <option value="LEFTOVER_RESERVED">LEFTOVER_RESERVED</option>
            <option value="LEFTOVER_SCRAPPED">LEFTOVER_SCRAPPED</option>
            <option value="PRICING_CHANGED">PRICING_CHANGED</option>
            <option value="PERMISSION_CHANGED">PERMISSION_CHANGED</option>
            <option value="PAYMENT_RECORDED">PAYMENT_RECORDED</option>
            <option value="EMPLOYEE_DEACTIVATED">EMPLOYEE_DEACTIVATED</option>
          </select>
        </div>
        {loading ? <PageLoader /> : (
          <ResponsiveTable
            emptyMessage="No activity logs found."
            columns={[
              { key: 'created_at', header: 'Timestamp', render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTime(r.created_at)}</span> },
              { key: 'user', header: 'User', render: (r) => r.user_id?.full_name || 'System' },
              { key: 'action', header: 'Action', render: (r) => <Badge variant="blue">{r.action}</Badge> },
              { key: 'entity_type', header: 'Entity' },
              { key: 'reason', header: 'Reason', render: (r) => <span className="text-xs text-slate-600">{r.reason || '—'}</span> },
              { key: 'diff', header: 'Diff', render: (r) => <Button size="sm" variant="ghost" onClick={() => setSelected(r)}><Eye className="h-4 w-4 text-blue-600" /> View</Button> },
            ]}
            rows={logs}
          />
        )}
      </Card>
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={`Audit Diff — ${selected?.action || ''}`} subtitle={selected ? `${selected.entity_type} · ${formatDateTime(selected.created_at)}` : ''} size="xl">
        {selected && (
          <div className="space-y-3">
            {selected.reason && <p className="text-xs rounded bg-amber-50 border border-amber-200 px-3 py-2"><strong>Reason:</strong> {selected.reason}</p>}
            <JsonDiffViewer oldValues={selected.old_values} newValues={selected.new_values} />
          </div>
        )}
      </Modal>
      <Modal open={showClear} onClose={() => setShowClear(false)} title="Clear Activity History Logs" subtitle="Admin only: delete all logs or only logs before a chosen date.">
        <div className="space-y-3">
          <AlertBanner type="warning">Leave the date blank to clear ALL history logs, or pick a date to remove only older entries.</AlertBanner>
          <div><label className="form-label">Delete logs on or before (Optional)</label><input type="date" className="form-input" value={beforeDate} onChange={(e) => setBeforeDate(e.target.value)} /></div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowClear(false)}>Cancel</Button>
            <Button variant="danger" loading={clearing} onClick={handleClearLogs}>Delete Logs</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
