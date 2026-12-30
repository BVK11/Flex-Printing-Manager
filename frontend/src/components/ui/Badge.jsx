import React from 'react';
import { cn } from '../../utils/format';

const STATUS_VARIANTS = {
  // Green: available / paid / active / completed
  Available: 'bg-green-100 text-green-800 border-green-200',
  Paid: 'bg-green-100 text-green-800 border-green-200',
  Active: 'bg-green-100 text-green-800 border-green-200',
  Completed: 'bg-blue-100 text-blue-800 border-blue-200',
  exact: 'bg-green-100 text-green-800 border-green-200',
  exact_rotated: 'bg-green-100 text-green-800 border-green-200',
  // Orange: low stock / warning / reserved / partially paid / maintenance
  Reserved: 'bg-orange-100 text-orange-800 border-orange-200',
  'Partially Paid': 'bg-orange-100 text-orange-800 border-orange-200',
  'Partially Used': 'bg-orange-100 text-orange-800 border-orange-200',
  Pending: 'bg-orange-100 text-orange-800 border-orange-200',
  Maintenance: 'bg-orange-100 text-orange-800 border-orange-200',
  larger: 'bg-blue-100 text-blue-800 border-blue-200',
  larger_rotated: 'bg-orange-100 text-orange-800 border-orange-200',
  // Red: error / damaged / scrap / cancelled / inactive
  Damaged: 'bg-red-100 text-red-800 border-red-200',
  Scrap: 'bg-red-100 text-red-800 border-red-200',
  Cancelled: 'bg-red-100 text-red-800 border-red-200',
  Voided: 'bg-red-100 text-red-800 border-red-200',
  Inactive: 'bg-slate-200 text-slate-700 border-slate-300',
  'Fully Used': 'bg-slate-200 text-slate-700 border-slate-300',
  Reversed: 'bg-slate-200 text-slate-600 border-slate-300',
  // Generic variants
  green: 'bg-green-100 text-green-800 border-green-200',
  orange: 'bg-orange-100 text-orange-800 border-orange-200',
  red: 'bg-red-100 text-red-800 border-red-200',
  blue: 'bg-blue-100 text-blue-800 border-blue-200',
  gray: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function Badge({ children, variant, className }) {
  const key = variant || (typeof children === 'string' ? children : 'gray');
  const style = STATUS_VARIANTS[key] || STATUS_VARIANTS.gray;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        style,
        className
      )}
    >
      {children}
    </span>
  );
}
