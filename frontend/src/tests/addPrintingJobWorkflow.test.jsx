import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { AddPrintingJobPage } from '../pages/AddPrintingJobPage';
import { PERMISSIONS } from '../constants/permissions';
import { setAuthTokens, clearAuthTokens } from '../api/client';

function makeJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => (status >= 400 ? data : { success: true, data }),
  };
}

describe('AddPrintingJobPage — Leftover-First Workflow, RBAC Pricing Lock & 409 Conflict', () => {
  beforeEach(() => {
    clearAuthTokens();
    vi.restoreAllMocks();
  });

  it('searches leftovers first, locks price override for employee, and shows clear 409 conflict banner', async () => {
    const empUser = {
      id: 'emp1',
      full_name: 'Operator',
      email: 'employee@flexprint.local',
      role_name: 'Employee',
      permissions: [
        PERMISSIONS.DASHBOARD_VIEW,
        PERMISSIONS.PRINTING_CREATE,
        PERMISSIONS.LEFTOVERS_VIEW,
        PERMISSIONS.MACHINES_VIEW,
        PERMISSIONS.MATERIALS_VIEW,
        PERMISSIONS.PRICING_VIEW,
      ],
    };
    setAuthTokens({ access_token: 'tok', refresh_token: 'ref', user: empUser });

    global.fetch = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.includes('/auth/me')) return makeJsonResponse(empUser);
      if (u.includes('/material-types')) {
        return makeJsonResponse([{ id: 'mat1', name: 'White', quality_category_id: { id: 'q1', name: 'Normal' }, active: true }]);
      }
      if (u.includes('/quality-categories')) {
        return makeJsonResponse([{ id: 'q1', name: 'Normal', active: true }]);
      }
      if (u.includes('/machines')) {
        return makeJsonResponse([
          {
            id: 'mach1',
            machine_code: 'MAC-001',
            machine_name: 'Main Printer',
            maximum_roll_width_in: 120,
            status: 'Active',
            allow_rotation: true,
            supported_material_types: [{ id: 'mat1', name: 'White' }],
          },
        ]);
      }
      if (u.includes('/pricing-rules')) {
        return makeJsonResponse([
          {
            id: 'pr1',
            material_type_id: { id: 'mat1', name: 'White' },
            quality_category_id: { id: 'q1', name: 'Normal' },
            pricing_method: 'per_square_foot',
            rate: 12,
            active: true,
          },
        ]);
      }
      if (u.includes('/leftovers/search')) {
        return makeJsonResponse({
          source_recommendation: 'leftover_piece',
          has_leftover_matches: true,
          message: null,
          leftover_matches: [
            {
              id: 'piece1',
              piece_code: 'WST-001',
              original_roll_code: 'ROLL-001',
              width: { inches: 60, formatted: '5 ft' },
              length: { inches: 48, formatted: '4 ft' },
              area_sqft: 20,
              match_type: 'larger',
              rotated: false,
              cut_preview: {
                printed_width_in: 48,
                printed_length_in: 48,
                remainders: [{ width_in: 12, length_in: 48, area_sqft: 4 }],
              },
            },
          ],
          suggested_rolls: [],
        });
      }
      if (u.includes('/printing-records') && opts?.method === 'POST') {
        return makeJsonResponse(
          { success: false, error: { code: 'PIECE_ALREADY_RESERVED', message: 'This piece is already reserved.' } },
          409
        );
      }
      return makeJsonResponse([]);
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider>
          <ToastProvider>
            <AddPrintingJobPage />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Add Printing Job')).toBeInTheDocument());

    // Price rate input is locked for employee without pricing override permission
    expect(screen.getByText(/\(locked\)/i)).toBeInTheDocument();

    // Trigger leftover-first search
    await user.click(screen.getByRole('button', { name: /Search Leftover Pieces First/i }));

    await waitFor(() => expect(screen.getByText('WST-001')).toBeInTheDocument());
    expect(screen.getByLabelText('Rectangular cut layout preview')).toBeInTheDocument();
    expect(screen.getByText(/Leftover #1:/i)).toBeInTheDocument();

    // Submit and verify 409 conflict message renders clearly
    await user.click(screen.getByRole('button', { name: /Confirm Cut & Save Printing Job/i }));

    await waitFor(() => {
      expect(screen.getByText(/Stock Conflict \(409\)/i)).toBeInTheDocument();
      expect(screen.getByText('This piece is already reserved.')).toBeInTheDocument();
    });
  });
});
