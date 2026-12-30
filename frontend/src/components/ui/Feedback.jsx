import React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { cn } from '../../utils/format';

export function AlertBanner({ type = 'info', title, children, className }) {
  const styles = {
    info: 'bg-blue-50 border-blue-200 text-blue-900',
    success: 'bg-green-50 border-green-200 text-green-900',
    warning: 'bg-orange-50 border-orange-200 text-orange-900',
    error: 'bg-red-50 border-red-200 text-red-900',
  };
  const Icons = {
    info: Info,
    success: CheckCircle2,
    warning: AlertTriangle,
    error: XCircle,
  };
  const Icon = Icons[type] || Info;
  return (
    <div
      role="alert"
      className={cn('flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm', styles[type], className)}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? 'mt-0.5' : ''}>{children}</div>
      </div>
    </div>
  );
}

export function ResponsiveTable({ columns, rows, emptyMessage = 'No records found.', keyField = 'id' }) {
  if (!rows || rows.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">{emptyMessage}</div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={cn(
                  'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-600 whitespace-nowrap',
                  col.className
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row, idx) => (
            <tr key={row[keyField] || row._id || idx} className="hover:bg-slate-50/70 transition-colors">
              {columns.map((col) => (
                <td key={col.key} className={cn('px-4 py-3 text-slate-700 align-middle', col.cellClassName)}>
                  {col.render ? col.render(row) : row[col.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PageLoader({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center py-16 text-sm text-slate-500">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent mr-2.5" />
      {label}
    </div>
  );
}
