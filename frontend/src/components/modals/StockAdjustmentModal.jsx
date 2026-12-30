import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { AlertBanner } from '../ui/Feedback';
import { inchesToFeet } from '../../utils/units';
import { formatApiError } from '../../utils/format';

export function StockAdjustmentModal({ open, onClose, roll, onSubmit }) {
  const [unit, setUnit] = useState('feet');
  const [value, setValue] = useState('');
  const [status, setStatus] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (roll && open) {
      setUnit('feet');
      setValue(String(inchesToFeet(roll.remaining_length_in)));
      setStatus(roll.status || 'Active');
      setReason('');
      setError('');
    }
  }, [roll, open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!reason.trim()) {
      setError('A reason is required for manual stock adjustments.');
      return;
    }
    const numVal = Number(value);
    if (!Number.isFinite(numVal) || numVal < 0) {
      setError('Adjusted remaining length cannot be negative.');
      return;
    }
    setSaving(true);
    try {
      const payload =
        unit === 'inches'
          ? { new_remaining_length_in: numVal, status, reason: reason.trim() }
          : { new_remaining_length: numVal, measurement_unit: 'feet', status, reason: reason.trim() };
      await onSubmit(roll.id, payload);
      onClose();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Adjust Stock — ${roll?.roll_code || ''}`}
      subtitle="Every manual stock correction requires a mandatory reason and is logged in Activity Logs."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AlertBanner type="error">{error}</AlertBanner>}

        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
          Original length: <strong>{roll ? inchesToFeet(roll.original_length_in) : 0} ft</strong> · Current remaining:{' '}
          <strong>{roll ? inchesToFeet(roll.remaining_length_in) : 0} ft</strong>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="form-label">Measurement Unit</label>
            <select value={unit} onChange={(e) => setUnit(e.target.value)} className="form-input">
              <option value="feet">Feet</option>
              <option value="inches">Inches</option>
            </select>
          </div>
          <div>
            <label className="form-label">New Remaining Length *</label>
            <input
              type="number"
              min="0"
              step="any"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="form-input"
              required
            />
          </div>
        </div>

        <div>
          <label className="form-label">Roll Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="form-input">
            <option value="Active">Active</option>
            <option value="Completed">Completed</option>
            <option value="Inactive">Inactive</option>
            <option value="Damaged">Damaged</option>
          </select>
        </div>

        <div>
          <label className="form-label">Mandatory Reason *</label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Physical re-measurement after edge trim damage..."
            className="form-input"
            required
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="warning" loading={saving}>
            Save Stock Correction
          </Button>
        </div>
      </form>
    </Modal>
  );
}
