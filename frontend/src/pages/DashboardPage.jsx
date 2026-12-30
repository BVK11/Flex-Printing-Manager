import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Cylinder,
  Scissors,
  Printer,
  Cpu,
  Users,
  IndianRupee,
  Wallet,
  AlertTriangle,
  PlusCircle,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { dashboardApi, ordersApi, paymentsApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { PERMISSIONS } from '../constants/permissions';
import { StatCard, Card, CardHeader, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { AlertBanner, PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, formatINR, toNum, formatApiError } from '../utils/format';
import { formatDimPair, formatInches } from '../utils/units';

export function DashboardPage() {
  const { isAdminPortal, hasPermission, isModuleEnabled } = useAuth();
  const [data, setData] = useState(null);
  const [duesSummary, setDuesSummary] = useState(null);
  const [paySummary, setPaySummary] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const simpleMode =
    isModuleEnabled('v1_simple_billing') &&
    !isModuleEnabled('rolls_inventory_module') &&
    !isModuleEnabled('leftover_bits_module');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (simpleMode) {
          const [ordersRes, payRes] = await Promise.all([
            ordersApi.list({ limit: 8 }),
            hasPermission(PERMISSIONS.PAYMENTS_VIEW)
              ? paymentsApi.list({ preset: 'today', limit: 1 })
              : Promise.resolve(null),
          ]);
          if (active) {
            setDuesSummary(ordersRes.summary || {});
            setRecentOrders(ordersRes.items || []);
            if (payRes?.summary) setPaySummary(payRes.summary);
          }
        } else {
          const res = await dashboardApi.get();
          if (active) setData(res);
        }
      } catch (err) {
        if (active) setError(formatApiError(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [simpleMode]);

  if (loading) return <PageLoader label="Loading dashboard..." />;
  if (error) return <AlertBanner type="error">{error}</AlertBanner>;

  // ── Radical Simplicity v1 Dashboard (zero roll/leftover clutter!) ──────────
  if (simpleMode) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {isAdminPortal ? 'FlexPrint Manager — Home' : 'Welcome! Simple Billing Home'}
            </h1>
            <p className="text-sm text-slate-500">Create customer orders and collect pending balances quickly.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdminPortal && hasPermission(PERMISSIONS.SETTINGS_MANAGE) && (
              <Link to="/admin/modules" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <SlidersHorizontal className="h-4 w-4" /> Modules &amp; Features
              </Link>
            )}
            {isModuleEnabled('balance_dues_module') && (
              <Link to="/dues" className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3.5 py-2 text-sm font-medium text-orange-800 hover:bg-orange-100">
                <IndianRupee className="h-4 w-4" /> Pending Balances
              </Link>
            )}
            {hasPermission(PERMISSIONS.PRINTING_CREATE) && (
              <Link to="/orders/new" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                <PlusCircle className="h-4 w-4" /> New Order / Billing
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-4 border-green-200 bg-green-50/40">
            <p className="text-xs font-semibold text-green-800 uppercase tracking-wide">Total Received Today</p>
            <p className="mt-1 text-2xl font-bold text-green-900">
              {formatINR(paySummary?.today_received ?? 0)}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-1 text-[11px]">
              <span className="rounded bg-green-100 text-green-800 px-1.5 py-0.5 font-medium">
                Cash: {formatINR(paySummary?.today_by_method?.Cash ?? 0)}
              </span>
              <span className="rounded bg-blue-100 text-blue-800 px-1.5 py-0.5 font-medium">
                UPI: {formatINR(paySummary?.today_by_method?.UPI ?? 0)}
              </span>
            </div>
            {hasPermission(PERMISSIONS.PAYMENTS_VIEW) && (
              <Link to="/payments" className="inline-block mt-1.5 text-xs font-medium text-blue-700 hover:underline">
                Check any date →
              </Link>
            )}
          </Card>
          <StatCard label="Pending Balance to Receive" value={formatINR(duesSummary?.total_pending)} helper={`${duesSummary?.pending_orders_count ?? 0} unpaid / partial order(s)`} icon={IndianRupee} tone="orange" />
          <StatCard label="Total Collected (All)" value={formatINR(duesSummary?.total_collected)} icon={Wallet} tone="green" />
          <StatCard label="Total Orders" value={duesSummary?.total_orders ?? 0} helper={`Billed: ${formatINR(duesSummary?.total_billed)}`} icon={Printer} tone="blue" />
        </div>

        <Card>
          <CardHeader
            title="Recent Orders"
            action={<Link to="/dues" className="text-xs font-medium text-blue-600 hover:underline">Open Balance Ledger</Link>}
          />
          <ResponsiveTable
            emptyMessage="No orders recorded yet. Click 'New Order / Billing' to start."
            columns={[
              { key: 'order_code', header: 'Order #', render: (r) => <span className="font-semibold text-slate-900">{r.order_code}</span> },
              { key: 'order_date', header: 'Date', render: (r) => formatDate(r.order_date) },
              { key: 'customer_name', header: 'Customer' },
              { key: 'roll_type', header: 'Roll', render: (r) => <Badge variant={String(r.roll_type || '').toLowerCase().includes('black') ? 'gray' : 'blue'}>{r.roll_type || 'White Roll (Normal)'}</Badge> },
              { key: 'size_display', header: 'Size', render: (r) => r.size_display || '—' },
              { key: 'total_amount', header: 'Total', render: (r) => formatINR(r.total_amount) },
              { key: 'pending_amount', header: 'Balance Due', render: (r) => <strong className={r.pending_amount > 0 ? 'text-orange-600' : 'text-green-700'}>{formatINR(r.pending_amount)}</strong> },
              { key: 'payment_status', header: 'Status', render: (r) => <Badge>{r.payment_status}</Badge> },
              {
                key: 'action',
                header: '',
                render: (r) =>
                  r.pending_amount > 0 && isModuleEnabled('balance_dues_module') ? (
                    <Link to="/dues" className="inline-flex items-center rounded-lg bg-green-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-green-700 whitespace-nowrap">
                      Collect Remaining
                    </Link>
                  ) : null,
              },
            ]}
            rows={recentOrders}
          />
        </Card>

        {!isModuleEnabled('profit_calculations_module') && (
          <p className="text-xs text-slate-500">
            Roll-cost profit calculations are currently OFF (deferred to v3). An admin can turn on v2/v3 modules anytime under <strong>Modules &amp; Features</strong>.
          </p>
        )}
      </div>
    );
  }

  // ── Full v2/v3 Dashboard (shown when Rolls / Leftovers modules are enabled) ─
  const cards = data?.cards || {};
  const financial = data?.financial || null;
  const inventoryChartData = [
    { name: 'Active Rolls', value: cards.active_rolls || 0 },
    { name: 'Completed Rolls', value: cards.completed_rolls || 0 },
    { name: 'Available Leftovers', value: cards.total_reusable_leftover_pieces || 0 },
    { name: 'Today Jobs', value: cards.jobs_completed_today || 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isAdminPortal ? 'Admin Dashboard' : 'Employee Dashboard'}</h1>
          <p className="text-sm text-slate-500">Overview of rolls, reusable leftover stock, and printing operations.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isModuleEnabled('leftover_bits_module') && hasPermission(PERMISSIONS.LEFTOVERS_VIEW) && (
            <Link to="/leftovers" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Search className="h-4 w-4" /> Search Leftover Flex
            </Link>
          )}
          {hasPermission(PERMISSIONS.PRINTING_CREATE) && (
            <Link to="/printing-jobs/new" className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700">
              <PlusCircle className="h-4 w-4" /> Add Printing Job
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Active Rolls" value={cards.active_rolls ?? 0} helper={`${cards.total_rolls_purchased ?? 0} purchased · ${cards.completed_rolls ?? 0} completed`} icon={Cylinder} tone="blue" />
        <StatCard label="Reusable Leftover Pieces" value={cards.total_reusable_leftover_pieces ?? 0} helper={`${toNum(cards.total_available_leftover_area_sqft)} sq ft available`} icon={Scissors} tone="green" />
        <StatCard label="Printing Jobs" value={cards.total_printing_jobs ?? 0} helper={`${cards.jobs_completed_today ?? 0} completed today`} icon={Printer} tone="blue" />
        <StatCard label="Machines & Active Staff" value={cards.total_machines ?? 0} helper={`${cards.active_employees ?? 0} active employees`} icon={isAdminPortal ? Users : Cpu} tone="slate" />
      </div>

      {financial && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Today's Printing Revenue" value={formatINR(financial.today_printing_revenue)} icon={IndianRupee} tone="green" />
            <StatCard label="Monthly Printing Revenue" value={formatINR(financial.monthly_printing_revenue)} icon={IndianRupee} tone="blue" />
            <StatCard label="Pending Customer Payments" value={formatINR(financial.pending_customer_payments)} icon={AlertTriangle} tone="orange" />
            <StatCard label="Material Purchase Expenses" value={formatINR(financial.material_purchase_expenses)} helper={`Recorded this month: ${formatINR(financial.monthly_recorded_expenses)}`} icon={Wallet} tone="red" />
          </div>
        </div>
      )}

      {(data?.low_stock_alerts || []).length > 0 && (
        <AlertBanner type="warning" title="Low-Stock Roll Alerts">
          <div className="flex flex-wrap gap-2 mt-1">
            {data.low_stock_alerts.map((a) => (
              <Badge key={a.roll_code} variant="orange">
                {a.roll_code}: {formatInches(a.remaining_length_in, 'feet')} left of {formatInches(a.original_length_in, 'feet')}
              </Badge>
            ))}
          </div>
        </AlertBanner>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Inventory & Daily Snapshot" />
          <CardBody className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={inventoryChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recently Updated Leftover Pieces" action={<Link to="/leftovers" className="text-xs font-medium text-blue-600 hover:underline">View all</Link>} />
          <ResponsiveTable
            emptyMessage="No reusable leftover pieces yet."
            columns={[
              { key: 'piece_code', header: 'Piece ID', render: (r) => <span className="font-semibold text-slate-900">{r.piece_code}</span> },
              { key: 'size', header: 'Size', render: (r) => formatDimPair(toNum(r.width_in), toNum(r.length_in), 'feet') },
              { key: 'status', header: 'Status', render: (r) => <Badge>{r.status}</Badge> },
            ]}
            rows={data?.recent_leftovers || []}
          />
        </Card>
      </div>
    </div>
  );
}
