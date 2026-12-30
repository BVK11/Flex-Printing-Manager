/**
 * Safely extract a numeric value from plain numbers, numeric strings,
 * or raw MongoDB Decimal128 JSON objects ({ $numberDecimal: "..." }).
 */
export function toNum(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  if (typeof val === 'object' && val.$numberDecimal !== undefined) {
    const n = Number(val.$numberDecimal);
    return Number.isFinite(n) ? n : fallback;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function formatINR(value) {
  const num = toNum(value, 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toInputDate(value) {
  if (!value) return new Date().toISOString().slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function getId(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return obj.id || obj._id || '';
}

export function formatApiError(err) {
  if (!err) return 'Something went wrong.';
  if (err.status === 403) {
    return err.message || 'You do not have permission to perform this action.';
  }
  if (err.status === 409) {
    return err.message || 'Conflict detected. This item may have been updated or reserved by another user.';
  }
  if (err.status === 422 || err.status === 400) {
    return err.message || 'Please check the entered values and try again.';
  }
  return err.message || 'Request failed.';
}

export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}
