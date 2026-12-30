import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { SimpleOrderPage } from '../pages/SimpleOrderPage';
import { PendingBalancesPage } from '../pages/PendingBalancesPage';
import { DEFAULT_MODULES, PERMISSIONS } from '../constants/permissions';
import { setAuthTokens, clearAuthTokens } from '../api/client';

function makeJson(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({ success: true, data }),
  };
}

describe('v1 Simple Order & Pending Balances Recovery Ledger', () => {
  const empUser = {
    id: 'emp1',
    full_name: 'Shop Helper',
    email: 'employee@flexprint.local',
    role_name: 'Employee',
    permissions: [
      PERMISSIONS.DASHBOARD_VIEW,
      PERMISSIONS.PRINTING_CREATE,
      PERMISSIONS.PRINTING_VIEW,
      PERMISSIONS.PAYMENTS_VIEW,
      PERMISSIONS.PAYMENTS_CREATE,
    ],
  };

  beforeEach(() => {
    clearAuthTokens();
    setAuthTokens({ access_token: 'tok', refresh_token: 'ref', user: empUser });
    vi.restoreAllMocks();
  });

  it('allows freely negotiated total with non-blocking reference hint and auto-calculates balance', async () => {
    let postedBody = null;
    global.fetch = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes('/auth/me')) return makeJson(empUser);
      if (u.includes('/settings/modules')) return makeJson({ modules: DEFAULT_MODULES, labels: {}, order_fields: [] });
      if (u.includes('/orders') && opts?.method === 'POST') {
        postedBody = JSON.parse(opts.body);
        return makeJson({ id: 'o1', order_code: 'PRINT-001', customer_name: 'Ramesh', pending_amount: 250 }, 201);
      }
      return makeJson({ items: [], summary: {} });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <SimpleOrderPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('New Order / Billing')).toBeInTheDocument());
    await user.type(screen.getByLabelText(/Customer Name/i), 'Ramesh');
    await user.type(screen.getByLabelText(/Phone Number/i), '9876543210');
    await user.selectOptions(screen.getByLabelText(/Roll Type/i), 'Black Roll (Premium)');
    await user.type(screen.getByLabelText(/^Size/i), '10x10 ft');
    // Reference hint shows ~₹1,000, but user freely enters ₹400 negotiated total
    expect(screen.getByText(/Reference: e\.g\. ₹10\/sq\.ft/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Total Amount/i), '400');
    await user.type(screen.getByLabelText(/Advance Paid/i), '150');

    // Auto-calculated balance = ₹250.00
    expect(screen.getByText('₹250.00')).toBeInTheDocument();
    expect(screen.getByText('Partially Paid')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Save Order/i }));
    await waitFor(() => expect(postedBody).not.toBeNull());
    expect(postedBody.roll_type).toBe('Black Roll (Premium)');
    expect(postedBody.total_amount).toBe(400);
    expect(postedBody.advance_paid).toBe(150);
  });

  it('renders date presets and collects remaining balance in one click', async () => {
    let collected = false;
    global.fetch = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes('/auth/me')) return makeJson(empUser);
      if (u.includes('/settings/modules')) return makeJson({ modules: DEFAULT_MODULES, labels: {}, order_fields: [] });
      if (u.includes('/orders/o1/collect') && opts?.method === 'POST') {
        collected = true;
        return makeJson({ order: { id: 'o1', order_code: 'PRINT-001', pending_amount: 0, payment_status: 'Paid' }, payment: { amount: 250 } });
      }
      if (u.includes('/orders')) {
        return makeJson({
          items: collected
            ? []
            : [{ id: 'o1', order_code: 'PRINT-001', order_date: '2026-12-28', customer_name: 'Ramesh', customer_phone: '9876543210', job_note: 'Birthday banner', size_display: '10x10 ft', total_amount: 400, amount_paid: 150, pending_amount: 250, payment_status: 'Partially Paid' }],
          summary: { total_orders: collected ? 0 : 1, pending_orders_count: collected ? 0 : 1, total_billed: 400, total_collected: collected ? 400 : 150, total_pending: collected ? 0 : 250 },
        });
      }
      return makeJson([]);
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <PendingBalancesPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Ramesh')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 7 Days' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 10 Days' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 30 Days' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Custom Range' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Collect Remaining/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Confirm Collection/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Confirm Collection/i }));
    await waitFor(() => expect(collected).toBe(true));
  });

  it('toggles Multiple Banners mode and sends multiple banner sizes under one total amount', async () => {
    let postedBody = null;
    global.fetch = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes('/auth/me')) return makeJson(empUser);
      if (u.includes('/settings/modules')) return makeJson({ modules: DEFAULT_MODULES, labels: {}, order_fields: [] });
      if (u.includes('/orders') && opts?.method === 'POST') {
        postedBody = JSON.parse(opts.body);
        return makeJson({ id: 'o2', order_code: 'PRINT-002', customer_name: 'Kiran', pending_amount: 500 }, 201);
      }
      return makeJson({ items: [], summary: {} });
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <SimpleOrderPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('New Order / Billing')).toBeInTheDocument());
    await user.type(screen.getByLabelText(/Customer Name/i), 'Kiran');
    await user.click(screen.getByLabelText(/Multiple Banners/i));
    await user.type(screen.getByLabelText('Banner 1 size'), '10x4 ft');
    await user.click(screen.getByRole('button', { name: /Add Banner/i }));
    await user.type(screen.getByLabelText('Banner 2 size'), '6x3 ft');
    await user.type(screen.getByLabelText(/^Total Amount/i), '500');
    await user.click(screen.getByRole('button', { name: /Save Order/i }));

    await waitFor(() => expect(postedBody).not.toBeNull());
    expect(postedBody.banners).toHaveLength(2);
    expect(postedBody.total_amount).toBe(500);
  });
});
