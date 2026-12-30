import React, { useEffect, useState, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { expensesApi, suppliersApi } from '../api/services';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PERMISSIONS } from '../constants/permissions';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { PageLoader, ResponsiveTable } from '../components/ui/Feedback';
import { formatDate, formatINR, getId, toInputDate, formatApiError } from '../utils/format';

export function ExpensesPage() {
  const { hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const [expenses, setExpenses] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ expense_date: toInputDate(), category: 'Ink purchases', description: '', amount: '', supplier_id: '', payment_method: 'Cash', notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [expRes, sups] = await Promise.all([
        expensesApi.list({ limit: 100 }),
        isModuleEnabled('suppliers_expenses_module') && hasPermission(PERMISSIONS.SUPPLIERS_VIEW) ? suppliersApi.list() : Promise.resolve([]),
      ]);
      setExpenses(expRes.items || []);
      setSuppliers(sups || []);
    } catch (err) { toast.error(formatApiError(err)); } finally { setLoading(false); }
  }, [hasPermission, toast]);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await expensesApi.create({ ...form, amount: Number(form.amount), supplier_id: form.supplier_id || null });
      toast.success('Expense recorded.');
      setShowAdd(false);
      setForm({ expense_date: toInputDate(), category: 'Ink purchases', description: '', amount: '', supplier_id: '', payment_method: 'Cash', notes: '' });
      load();
    } catch (err) { toast.error(formatApiError(err)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Expenses</h1><p className="text-sm text-slate-500">Tracked separately from customer printing revenue.</p></div>
        {hasPermission(PERMISSIONS.EXPENSES_MANAGE) && <Button onClick={() => setShowAdd(true)}><Plus className="h-4 w-4" /> Record Expense</Button>}
      </div>
      <Card>
        {loading ? <PageLoader /> : (
          <ResponsiveTable
            emptyMessage="No expenses recorded."
            columns={[
              { key: 'expense_code', header: 'ID', render: (r) => <span className="font-semibold">{r.expense_code}</span> },
              { key: 'expense_date', header: 'Date', render: (r) => formatDate(r.expense_date) },
              { key: 'category', header: 'Category' },
              { key: 'description', header: 'Description' },
              { key: 'amount', header: 'Amount', render: (r) => <strong className="text-red-700">{formatINR(r.amount)}</strong> },
              { key: 'payment_method', header: 'Method' },
            ]}
            rows={expenses}
          />
        )}
      </Card>
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Record Business Expense">
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Date *</label><input type="date" required className="form-input" value={form.expense_date} onChange={(e) => setForm((p) => ({ ...p, expense_date: e.target.value }))} /></div>
            <div><label className="form-label">Category *</label><select className="form-input" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}><option>Flex roll purchases</option><option>Ink purchases</option><option>Machine maintenance</option><option>Electricity</option><option>Delivery</option><option>Other</option></select></div>
          </div>
          <div><label className="form-label">Description *</label><input required className="form-input" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="form-label">Amount (INR) *</label><input type="number" min="0.01" step="0.01" required className="form-input" value={form.amount} onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))} /></div>
            <div><label className="form-label">Payment Method</label><select className="form-input" value={form.payment_method} onChange={(e) => setForm((p) => ({ ...p, payment_method: e.target.value }))}><option>Cash</option><option>UPI</option><option>Bank transfer</option></select></div>
          </div>
          <div><label className="form-label">Supplier</label><select className="form-input" value={form.supplier_id} onChange={(e) => setForm((p) => ({ ...p, supplier_id: e.target.value }))}><option value="">None</option>{suppliers.map((s) => <option key={getId(s)} value={getId(s)}>{s.supplier_name}</option>)}</select></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setShowAdd(false)}>Cancel</Button><Button type="submit">Save Expense</Button></div>
        </form>
      </Modal>
    </div>
  );
}
