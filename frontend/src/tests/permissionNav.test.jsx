import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { AppRoutes } from '../App';
import { EmployeesPage } from '../pages/EmployeesPage';
import { ADMIN_NAV_ITEMS, DEFAULT_MODULES, PERMISSIONS } from '../constants/permissions';
import { setAuthTokens, clearAuthTokens } from '../api/client';

function mockFetchForUser(user, modules = DEFAULT_MODULES) {
  global.fetch = vi.fn(async (url) => {
    const u = String(url);
    const jsonRes = (data) => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ success: true, data }),
    });
    if (u.includes('/auth/me')) return jsonRes(user);
    if (u.includes('/settings/modules')) return jsonRes({ modules, labels: { rolls_inventory_module: 'Flex Rolls Inventory (v2)', leftover_bits_module: 'Leftover Bits & Cutting Engine (v2)' }, order_fields: [] });
    if (u.includes('/orders')) return jsonRes({ items: [], summary: { total_orders: 0, pending_orders_count: 0, total_billed: 0, total_collected: 0, total_pending: 0 } });
    if (u.includes('/dashboard')) {
      return jsonRes({
        cards: { active_rolls: 2, completed_rolls: 0, total_rolls_purchased: 2, total_reusable_leftover_pieces: 1, total_available_leftover_area_sqft: 16, total_printing_jobs: 1, jobs_completed_today: 1, total_machines: 1, active_employees: 3 },
        low_stock_alerts: [],
        recent_leftovers: [],
        recent_printing_jobs: [],
      });
    }
    return jsonRes([]);
  });
}

function renderWithAuth(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Permission & Feature-Flag Driven Navigation', () => {
  beforeEach(() => {
    clearAuthTokens();
    vi.restoreAllMocks();
  });

  it('hides all v2/v3 modules by default in v1 simple mode and blocks direct /leftovers access', async () => {
    const empUser = {
      id: '2',
      full_name: 'Operator',
      email: 'employee@flexprint.local',
      role_name: 'Employee',
      permissions: Object.values(PERMISSIONS), // Even with full permissions, OFF flags must hide v2/v3!
    };
    setAuthTokens({ access_token: 'tok', refresh_token: 'ref', user: empUser });
    mockFetchForUser(empUser, DEFAULT_MODULES);

    renderWithAuth('/leftovers');

    await waitFor(() => expect(screen.getByText('Module Turned Off')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Search Leftover Flex' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Available Flex Rolls' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New Order / Billing' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pending Balances / Dues' })).toBeInTheDocument();
  });

  it('renders all enabled Admin Portal navigation sections when feature flags are ON', async () => {
    const adminUser = {
      id: '1',
      full_name: 'Shop Admin',
      email: 'admin@flexprint.local',
      role_name: 'Admin',
      permissions: Object.values(PERMISSIONS),
    };
    const allOn = {
      ...DEFAULT_MODULES,
      rolls_inventory_module: true,
      leftover_bits_module: true,
      machines_module: true,
      roles_module: true,
      materials_pricing_module: true,
      suppliers_expenses_module: true,
      reports_module: true,
    };
    setAuthTokens({ access_token: 'tok', refresh_token: 'ref', user: adminUser });
    mockFetchForUser(adminUser, allOn);

    renderWithAuth('/');

    await waitFor(() => expect(screen.getByText('Admin Portal')).toBeInTheDocument());
    for (const item of ADMIN_NAV_ITEMS) {
      expect(screen.getByRole('link', { name: item.label })).toBeInTheDocument();
    }
  });

  it('blocks Employee from /pricing when materials_pricing_module is ON without pricing permission', async () => {
    const empUser = {
      id: '2',
      full_name: 'Operator',
      email: 'employee@flexprint.local',
      role_name: 'Employee',
      permissions: [PERMISSIONS.DASHBOARD_VIEW, PERMISSIONS.PRINTING_CREATE, PERMISSIONS.PRINTING_VIEW],
    };
    const onMods = { ...DEFAULT_MODULES, materials_pricing_module: true };
    setAuthTokens({ access_token: 'tok', refresh_token: 'ref', user: empUser });
    mockFetchForUser(empUser, onMods);

    renderWithAuth('/pricing');

    await waitFor(() => expect(screen.getByText('Access Restricted')).toBeInTheDocument());
    expect(screen.getByText('You do not have permission to perform this action.')).toBeInTheDocument();
  });

  it('loads EmployeesPage in v1 mode without hitting disabled /roles or looping', async () => {
    const adminUser = {
      id: '1',
      full_name: 'Shop Admin',
      email: 'admin@flexprint.local',
      role_name: 'Admin',
      permissions: Object.values(PERMISSIONS),
    };
    setAuthTokens({ access_token: 'tok', refresh_token: 'ref', user: adminUser });

    const calls = [];
    global.fetch = vi.fn(async (url) => {
      const u = String(url);
      calls.push(u);
      const ok = (data) => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ success: true, data }),
      });
      if (u.includes('/auth/me')) return ok(adminUser);
      if (u.includes('/settings/modules')) return ok({ modules: DEFAULT_MODULES, labels: {}, order_fields: [] });
      if (u.includes('/users/role-options')) return ok([{ id: 'r1', role_name: 'Employee' }]);
      if (u.includes('/users')) return ok({ items: [{ id: 'u1', full_name: 'Raju', email: 'raju@shop.local', role_name: 'Employee', permissions: [], account_status: 'Active' }] });
      return { ok: false, status: 403, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ success: false, error: { code: 'MODULE_DISABLED', message: 'Disabled' } }) };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <EmployeesPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Raju')).toBeInTheDocument());
    expect(calls.some((u) => u.includes('/roles') || u.includes('/permissions'))).toBe(false);
    expect(calls.filter((u) => u.includes('/users?')).length).toBeLessThanOrEqual(2);
  });
});
