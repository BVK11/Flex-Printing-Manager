import React from 'react';

function renderValue(val) {
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'object') return JSON.stringify(val, null, 2);
  return String(val);
}

/**
 * Side-by-side diff viewer highlighting changed keys between activity_logs old_values & new_values.
 */
export function JsonDiffViewer({ oldValues, newValues }) {
  const isOldObj = oldValues && typeof oldValues === 'object' && !Array.isArray(oldValues);
  const isNewObj = newValues && typeof newValues === 'object' && !Array.isArray(newValues);

  if (!isOldObj && !isNewObj) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
        <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
          <p className="font-sans text-xs font-semibold text-red-700 mb-1">Previous Value</p>
          <pre className="whitespace-pre-wrap break-all">{renderValue(oldValues)}</pre>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50/50 p-3">
          <p className="font-sans text-xs font-semibold text-green-700 mb-1">New Value</p>
          <pre className="whitespace-pre-wrap break-all">{renderValue(newValues)}</pre>
        </div>
      </div>
    );
  }

  const oldObj = isOldObj ? oldValues : {};
  const newObj = isNewObj ? newValues : {};
  const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).sort();

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 text-xs">
        <thead className="bg-slate-50">
          <tr>
            <th className="px-3 py-2 text-left font-semibold text-slate-600">Field</th>
            <th className="px-3 py-2 text-left font-semibold text-red-700">Old Value</th>
            <th className="px-3 py-2 text-left font-semibold text-green-700">New Value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white font-mono">
          {keys.map((key) => {
            const ov = oldObj[key];
            const nv = newObj[key];
            const changed = JSON.stringify(ov) !== JSON.stringify(nv);
            return (
              <tr key={key} className={changed ? 'bg-amber-50/60' : ''}>
                <td className="px-3 py-2 font-sans font-medium text-slate-800 whitespace-nowrap">
                  {key}
                  {changed && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-orange-500" />}
                </td>
                <td className={`px-3 py-2 break-all ${changed ? 'text-red-700 bg-red-50/50' : 'text-slate-500'}`}>
                  {ov === undefined ? '—' : renderValue(ov)}
                </td>
                <td className={`px-3 py-2 break-all ${changed ? 'text-green-800 bg-green-50/50 font-semibold' : 'text-slate-500'}`}>
                  {nv === undefined ? '—' : renderValue(nv)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
