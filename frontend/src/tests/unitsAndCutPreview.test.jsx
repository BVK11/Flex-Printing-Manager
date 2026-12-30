import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { toInches, inchesToFeet, inchesToMixed, formatInches, calcAreaSqFt } from '../utils/units';
import { CutLayoutPreview } from '../components/cutting/CutLayoutPreview';
import { JsonDiffViewer } from '../components/modals/JsonDiffViewer';

describe('Unit conversions & CutLayoutPreview', () => {
  it('converts feet, inches, and mixed feet+inches consistently to inches', () => {
    expect(toInches({ unit: 'feet', value: 6 })).toBe(72);
    expect(toInches({ unit: 'inches', value: 24 })).toBe(24);
    expect(toInches({ unit: 'mixed', feet: 6, inches: 6 })).toBe(78);
    expect(inchesToFeet(78)).toBe(6.5);
    expect(inchesToMixed(78)).toEqual({ feet: 6, inches: 6 });
    expect(formatInches(78, 'mixed')).toBe('6 ft 6 in');
    expect(calcAreaSqFt(72, 48)).toBe(24);
  });

  it('renders rectangular printed section, leftover strip, rotated badge, and scrap separately', () => {
    render(
      <CutLayoutPreview
        sourceWidthIn={120}
        sourceLengthIn={48}
        printedWidthIn={72}
        printedLengthIn={48}
        remainders={[{ width_in: 48, length_in: 48 }]}
        scrapEntries={[{ width_in: 6, length_in: 12 }]}
        rotated={true}
        sourceLabel="New Roll ROLL-001"
        unit="feet"
      />
    );

    expect(screen.getByText('New Roll ROLL-001')).toBeInTheDocument();
    expect(screen.getByText(/Rotated Fit/i)).toBeInTheDocument();
    expect(screen.getByText(/Leftover #1:/i)).toBeInTheDocument();
    expect(screen.getAllByText(/4 ft × 4 ft/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Scrap:/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Rectangular cut layout preview')).toBeInTheDocument();
  });

  it('renders old/new diff viewer highlighting changed keys', () => {
    render(
      <JsonDiffViewer
        oldValues={{ rate: 12, status: 'Active' }}
        newValues={{ rate: 15, status: 'Active' }}
      />
    );
    expect(screen.getByText('rate')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
  });
});
