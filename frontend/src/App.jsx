import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { PERMISSIONS } from './constants/permissions';

import { LoginPage } from './pages/LoginPage';
import { PasswordResetPage } from './pages/PasswordResetPage';
import { DashboardPage } from './pages/DashboardPage';
import { SimpleOrderPage } from './pages/SimpleOrderPage';
import { PendingBalancesPage } from './pages/PendingBalancesPage';
import { ModulesSwitchboardPage } from './pages/ModulesSwitchboardPage';
import { AddPrintingJobPage } from './pages/AddPrintingJobPage';
import { PrintingRecordsPage } from './pages/PrintingRecordsPage';
import { RollsPage } from './pages/RollsPage';
import { LeftoversPage } from './pages/LeftoversPage';
import { CustomersPage } from './pages/CustomersPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { MachinesPage } from './pages/MachinesPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { RolesPage } from './pages/RolesPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { PricingPage } from './pages/PricingPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { ReportsPage } from './pages/ReportsPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { SettingsPage } from './pages/SettingsPage';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { AccountPage } from './pages/AccountPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset-password" element={<PasswordResetPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        {/* Core v1 routes (always simple & fast) */}
        <Route path="/" element={<ProtectedRoute permission={PERMISSIONS.DASHBOARD_VIEW}><DashboardPage /></ProtectedRoute>} />
        <Route path="/orders/new" element={<ProtectedRoute module="v1_simple_billing" permission={PERMISSIONS.PRINTING_CREATE}><SimpleOrderPage /></ProtectedRoute>} />
        <Route path="/dues" element={<ProtectedRoute module="balance_dues_module" permission={PERMISSIONS.PRINTING_VIEW}><PendingBalancesPage /></ProtectedRoute>} />
        <Route path="/customers" element={<ProtectedRoute permission={PERMISSIONS.CUSTOMERS_VIEW}><CustomersPage /></ProtectedRoute>} />
        <Route path="/payments" element={<ProtectedRoute permission={PERMISSIONS.PAYMENTS_VIEW}><PaymentsPage /></ProtectedRoute>} />
        <Route path="/employees" element={<ProtectedRoute permission={PERMISSIONS.USERS_VIEW}><EmployeesPage /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute permission={PERMISSIONS.SETTINGS_VIEW}><SettingsPage /></ProtectedRoute>} />
        <Route path="/admin/modules" element={<ProtectedRoute permission={PERMISSIONS.SETTINGS_MANAGE}><ModulesSwitchboardPage /></ProtectedRoute>} />
        <Route path="/activity-logs" element={<ProtectedRoute permission={PERMISSIONS.AUDIT_LOGS_VIEW}><ActivityLogsPage /></ProtectedRoute>} />
        <Route path="/account" element={<AccountPage />} />

        {/* v2 / v3 feature-flagged routes — blocked when module flag is OFF */}
        <Route path="/printing-jobs/new" element={<ProtectedRoute module="rolls_inventory_module" permission={PERMISSIONS.PRINTING_CREATE}><AddPrintingJobPage /></ProtectedRoute>} />
        <Route path="/printing-records" element={<ProtectedRoute module="rolls_inventory_module" permission={PERMISSIONS.PRINTING_VIEW}><PrintingRecordsPage /></ProtectedRoute>} />
        <Route path="/rolls" element={<ProtectedRoute module="rolls_inventory_module" permission={PERMISSIONS.ROLLS_VIEW}><RollsPage /></ProtectedRoute>} />
        <Route path="/leftovers" element={<ProtectedRoute module="leftover_bits_module" permission={PERMISSIONS.LEFTOVERS_VIEW}><LeftoversPage /></ProtectedRoute>} />
        <Route path="/machines" element={<ProtectedRoute module="machines_module" permission={PERMISSIONS.MACHINES_VIEW}><MachinesPage /></ProtectedRoute>} />
        <Route path="/roles" element={<ProtectedRoute module="roles_module" permission={PERMISSIONS.ROLES_VIEW}><RolesPage /></ProtectedRoute>} />
        <Route path="/materials" element={<ProtectedRoute module="materials_pricing_module" permission={PERMISSIONS.MATERIALS_VIEW}><MaterialsPage /></ProtectedRoute>} />
        <Route path="/pricing" element={<ProtectedRoute module="materials_pricing_module" permission={PERMISSIONS.PRICING_MANAGE}><PricingPage /></ProtectedRoute>} />
        <Route path="/suppliers" element={<ProtectedRoute module="suppliers_expenses_module" permission={PERMISSIONS.SUPPLIERS_VIEW}><SuppliersPage /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute module="reports_module" permission={PERMISSIONS.REPORTS_VIEW}><ReportsPage /></ProtectedRoute>} />
        <Route path="/expenses" element={<ProtectedRoute module="suppliers_expenses_module" permission={PERMISSIONS.EXPENSES_VIEW}><ExpensesPage /></ProtectedRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
