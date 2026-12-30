import React from 'react';
import { formatInches, toInches } from '../../utils/units';

/**
 * Feet / Inches / Mixed (feet + inches) dimension input with live canonical inch readout.
 */
export function DimensionInput({
  label,
  unit = 'feet',
  value,
  feet,
  inches,
  onChange,
  error,
  required = false,
  idPrefix = 'dim',
}) {
  const previewInches = toInches({ unit, value, feet, inches });

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label htmlFor={`${idPrefix}-primary`} className="text-sm font-medium text-slate-700">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
        {previewInches > 0 && (
          <span className="text-[11px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
            = {previewInches} in ({formatInches(previewInches, 'mixed')})
          </span>
        )}
      </div>

      {unit === 'mixed' ? (
        <div className="grid grid-cols-2 gap-2">
          <div className="relative">
            <input
              id={`${idPrefix}-primary`}
              type="number"
              min="0"
              step="any"
              value={feet ?? ''}
              onChange={(e) => onChange({ feet: e.target.value, inches: inches ?? '' })}
              placeholder="0"
              className="form-input pr-8"
              aria-label={`${label} feet`}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">ft</span>
          </div>
          <div className="relative">
            <input
              type="number"
              min="0"
              step="any"
              value={inches ?? ''}
              onChange={(e) => onChange({ feet: feet ?? '', inches: e.target.value })}
              placeholder="0"
              className="form-input pr-8"
              aria-label={`${label} inches`}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">in</span>
          </div>
        </div>
      ) : (
        <div className="relative">
          <input
            id={`${idPrefix}-primary`}
            type="number"
            min="0"
            step="any"
            value={value ?? ''}
            onChange={(e) => onChange({ value: e.target.value })}
            placeholder={unit === 'inches' ? 'e.g. 48' : 'e.g. 6'}
            className="form-input pr-10"
            aria-label={`${label} (${unit})`}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
            {unit === 'inches' ? 'in' : 'ft'}
          </span>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
