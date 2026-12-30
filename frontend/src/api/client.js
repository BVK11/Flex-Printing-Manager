function normalizeApiBase(raw) {
  const cleaned = String(raw || '/api/v1').trim().replace(/\/+$/, '');
  if (!cleaned) return '/api/v1';
  if (/\/api(\/v1)?$/i.test(cleaned)) return cleaned;
  return `${cleaned}/api/v1`;
}

const API_BASE = normalizeApiBase(import.meta.env.VITE_API_BASE_URL);

const ACCESS_KEY = 'flexprint_access_token';
const REFRESH_KEY = 'flexprint_refresh_token';
const USER_KEY = 'flexprint_user';

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function getStoredRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthTokens({ access_token, refresh_token, user }) {
  if (access_token) localStorage.setItem(ACCESS_KEY, access_token);
  if (refresh_token) localStorage.setItem(REFRESH_KEY, refresh_token);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

let onAuthExpired = null;
export function setAuthExpiredHandler(handler) {
  onAuthExpired = handler;
}

// Single-flight refresh promise so concurrent 401s share one refresh call
let refreshPromise = null;

async function refreshAccessToken() {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: refreshToken }),
        });
        if (!res.ok) return null;
        const json = await res.json();
        if (json?.success && json?.data?.access_token) {
          setAuthTokens(json.data);
          return json.data.access_token;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

function buildQuery(params) {
  if (!params) return '';
  const search = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      search.append(k, String(v));
    }
  });
  const str = search.toString();
  return str ? `?${str}` : '';
}

export async function apiRequest(path, { method = 'GET', body, params, auth = true, retry = true } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getStoredAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}${buildQuery(params)}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && auth && retry && !path.startsWith('/auth/login')) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiRequest(path, { method, body, params, auth, retry: false });
    }
    clearAuthTokens();
    if (onAuthExpired) onAuthExpired();
  }

  let payload = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await res.json();
  }

  if (!res.ok) {
    const errObj = payload?.error || {};
    throw new ApiError(errObj.message || `Request failed with status ${res.status}`, {
      status: res.status,
      code: errObj.code || 'API_ERROR',
      details: errObj.details || null,
    });
  }

  return payload?.data !== undefined ? payload.data : payload;
}

export async function downloadExportFile(entity, format = 'csv') {
  const token = getStoredAccessToken();
  const res = await fetch(`${API_BASE}/exports/${entity}?format=${format}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    let msg = `Export failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error?.message) msg = json.error.message;
    } catch {
      // ignore
    }
    throw new ApiError(msg, { status: res.status });
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const ext = format === 'xlsx' ? 'xlsx' : 'csv';
  const filename = match ? match[1] : `flexprint_${entity}.${ext}`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
