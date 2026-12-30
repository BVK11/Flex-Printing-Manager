import React, { useEffect, useState, useCallback } from 'react';
import { Download } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { reportsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card, CardHeader, CardBody, StatCard } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatINR, toInputDate, formatApiError } from '../utils/format';

const COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#64748b', '#0ea5e9'];
const TABS = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'rolls', label: 'Roll Usage' },
  { key: 'leftovers', label: 'Leftovers' },
  { key: 'machines', label: 'Machines' },
];

export function ReportsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canExport = hasPermission(PERMISSIONS.REPORTS_EXPORT);

  const [tab, setTab] = useState('monthly');
  const [date, setDate] = useState(toInputDate());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      let res;
      if (tab === 'daily') res = await reportsApi.daily({ date });
      else if (tab === 'weekly') res = await reportsApi.weekly({ date });
      else if (tab === 'monthly') res = await reportsApi.monthly({ date });
      else if (tab === 'rolls') res = await reportsApi.rolls();
      else if (tab === 'leftovers') res = await reportsApi.leftovers();
      else res = await reportsApi.machines();
      setData(res);
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [tab, date, toast]);

  useEffect(() => { load(); }, [load]);

  const handleExport = async (entity, format) => {
    try {
      await reportsApi.export(entity, format);
      toast.success(`Exported ${entity}.${format}`);
    } catch (err) { toast.error(formatApiError(err)); }
  };

  const isPeriod = ['daily', 'weekly', 'monthly'].includes(tab);
  const materialChartData = isPeriod && data?.material_usage
    ? Object.entries(data.material_usage).map(([name, val]) => ({ name, area_sqft: val.area_sqft, jobs: val.jobs }))
    : [];
  const leftoverStatusData = tab === 'leftovers' && data?.pieces_by_status
    ? Object.entries(data.pieces_by_status).map(([name, value]) => ({ name, value }))
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Reports &amp; Analytics</h1><p className="text-sm text-slate-500">Live operational, inventory, machine, and financial reporting.</p></div>
        {canExport && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => handleExport('printing_records', 'csv')}><Download className="h-3.5 w-3.5" /> Jobs CSV</Button>
            <Button size="sm" variant="secondary" onClick={() => handleExport('printing_records', 'xlsx')}><Download className="h-3.5 w-3.5" /> Jobs Excel</Button>
            <Button size="sm" variant="secondary" onClick={() => handleExport('rolls', 'xlsx')}><Download className="h-3.5 w-3.5" /> Rolls Excel</Button>
            <Button size="sm" variant="secondary" onClick={() => handleExport('leftovers', 'csv')}><Download className="h-3.5 w-3.5" /> Leftovers CSV</Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1">
          {TABS.map((t) => (
            <button
              type="button"
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${tab === t.key ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {isPeriod && <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="form-input max-w-xs" />}
      </div>

      {loading ? <PageLoader /> : isPeriod && data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Total Printing Jobs" value={data.totals?.total_jobs ?? 0} tone="blue" />
            <StatCard label="Material Used (sq ft)" value={data.totals?.total_material_used_sqft ?? 0} tone="blue" />
            <StatCard label="Reusable Leftover Stock (sq ft)" value={data.totals?.total_reusable_leftover_stock_sqft ?? 0} tone="green" />
            <StatCard label="Scrap Recorded (sq ft)" value={data.totals?.total_scrap_area_sqft ?? 0} tone="red" />
          </div>

          {data.financials && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Total Billed Amount" value={formatINR(data.financials.total_billed_amount)} tone="blue" />
                <StatCard label="Payments Collected" value={formatINR(data.financials.total_payments_collected)} tone="green" />
                <StatCard label="Pending Payments" value={formatINR(data.financials.pending_payments_on_period_jobs)} tone="orange" />
                <StatCard label="Recorded Expenses" value={formatINR(data.financials.total_recorded_expenses)} helper={`Roll purchases: ${formatINR(data.financials.material_purchase_expenses)}`} tone="red" />
              </div>
              <AlertBanner type="info" title="Revenue-Minus-Expenses Estimate (Not Profit)">
                Estimated figure: <strong>{formatINR(data.financials.revenue_minus_expenses_estimate)}</strong>. {data.financials.note}
              </AlertBanner>
            </>
          )}

          <Card>
            <CardHeader title="Material-Wise Usage (sq ft)" />
            <CardBody className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={materialChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="area_sqft" fill="#2563eb" radius={[6, 6, 0, 0]} name="Area (sq ft)" />
                </BarChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>
        </div>
      ) : tab === 'rolls' ? (
        <Card>
          <ResponsiveTable
            columns={[
              { key: 'roll_code', header: 'Roll ID', render: (r) => <strong>{r.roll_code}</strong> },
              { key: 'material_type', header: 'Material' },
              { key: 'original_width_ft', header: 'Width (ft)' },
              { key: 'remaining_length_ft', header: 'Remaining (ft)' },
              { key: 'used_material_sqft', header: 'Used (sq ft)' },
              { key: 'number_of_jobs', header: 'Jobs' },
              { key: 'leftover_pieces_created', header: 'Leftovers' },
              { key: 'purchase_cost', header: 'Cost', render: (r) => formatINR(r.purchase_cost) },
              { key: 'status', header: 'Status' },
            ]}
            rows={Array.isArray(data) ? data : []}
          />
        </Card>
      ) : tab === 'leftovers' && data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <StatCard label="Total Available Pieces" value={data.total_available_pieces ?? 0} tone="green" />
            <StatCard label="Reusable Material Saved (sq ft)" value={data.reusable_material_saved_sqft ?? 0} tone="green" />
          </div>
          <Card>
            <CardHeader title="Leftover Pieces by Status" />
            <CardBody className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={leftoverStatusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                    {leftoverStatusData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>
        </div>
      ) : tab === 'machines' ? (
        <Card>
          <ResponsiveTable
            columns={[
              { key: 'machine_code', header: 'Machine ID', render: (r) => <strong>{r.machine_code}</strong> },
              { key: 'machine_name', header: 'Name' },
              { key: 'status', header: 'Status' },
              { key: 'maximum_roll_width_ft', header: 'Max Width (ft)' },
              { key: 'jobs_count', header: 'Jobs' },
              { key: 'total_material_used_sqft', header: 'Material Used (sq ft)' },
              ...(hasPermission(PERMISSIONS.REPORTS_FINANCIAL) ? [{ key: 'revenue', header: 'Revenue', render: (r) => formatINR(r.revenue) }] : []),
            ]}
            rows={Array.isArray(data) ? data : []}
          />
        </Card>
      ) : null}
    </div>
  );
}
