import { apiRequest, downloadExportFile } from './client';

export const authApi = {
  login: (identifier, password) =>
    apiRequest('/auth/login', { method: 'POST', body: { identifier, password }, auth: false }),
  logout: (refresh_token) =>
    apiRequest('/auth/logout', { method: 'POST', body: { refresh_token } }),
  me: () => apiRequest('/auth/me'),
  requestReset: (email) =>
    apiRequest('/auth/password-reset/request', { method: 'POST', body: { email }, auth: false }),
  confirmReset: (reset_token, new_password) =>
    apiRequest('/auth/password-reset/confirm', {
      method: 'POST',
      body: { reset_token, new_password },
      auth: false,
    }),
  changePassword: (current_password, new_password) =>
    apiRequest('/auth/change-password', { method: 'POST', body: { current_password, new_password } }),
};

export const dashboardApi = {
  get: () => apiRequest('/dashboard'),
};

export const modulesApi = {
  get: () => apiRequest('/settings/modules'),
  update: (body) => apiRequest('/settings/modules', { method: 'PATCH', body }),
  getOrderFields: () => apiRequest('/settings/order-fields'),
  updateOrderFields: (fields) =>
    apiRequest('/settings/order-fields', { method: 'PATCH', body: { fields } }),
};

export const ordersApi = {
  list: (params) => apiRequest('/orders', { params }),
  get: (id) => apiRequest(`/orders/${id}`),
  create: (body) => apiRequest('/orders', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/orders/${id}`, { method: 'PATCH', body }),
  collect: (id, body) => apiRequest(`/orders/${id}/collect`, { method: 'POST', body }),
  remove: (id, reason = '') => apiRequest(`/orders/${id}`, { method: 'DELETE', body: { reason } }),
};

export const rollsApi = {
  list: (params) => apiRequest('/rolls', { params }),
  get: (id) => apiRequest(`/rolls/${id}`),
  create: (body) => apiRequest('/rolls', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/rolls/${id}`, { method: 'PATCH', body }),
  adjustStock: (id, body) => apiRequest(`/rolls/${id}/adjust-stock`, { method: 'POST', body }),
};

export const leftoversApi = {
  list: (params) => apiRequest('/leftovers', { params }),
  get: (id) => apiRequest(`/leftovers/${id}`),
  search: (body) => apiRequest('/leftovers/search', { method: 'POST', body }),
  create: (body) => apiRequest('/leftovers', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/leftovers/${id}`, { method: 'PATCH', body }),
  reserve: (id, body) => apiRequest(`/leftovers/${id}/reserve`, { method: 'POST', body }),
  release: (id, body) => apiRequest(`/leftovers/${id}/release`, { method: 'POST', body }),
  scrap: (id, body) => apiRequest(`/leftovers/${id}/scrap`, { method: 'POST', body }),
  recordStandaloneScrap: (body) => apiRequest('/leftovers/scrap', { method: 'POST', body }),
};

export const printingApi = {
  list: (params) => apiRequest('/printing-records', { params }),
  get: (id) => apiRequest(`/printing-records/${id}`),
  create: (body) => apiRequest('/printing-records', { method: 'POST', body }),
  edit: (id, body) => apiRequest(`/printing-records/${id}`, { method: 'PATCH', body }),
  cancel: (id, body) => apiRequest(`/printing-records/${id}/cancel`, { method: 'POST', body }),
};

export const paymentsApi = {
  list: (params) => apiRequest('/payments', { params }),
  create: (body) => apiRequest('/payments', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/payments/${id}`, { method: 'PATCH', body }),
  void: (id, reason) => apiRequest(`/payments/${id}/void`, { method: 'POST', body: { reason } }),
};

export const expensesApi = {
  list: (params) => apiRequest('/expenses', { params }),
  create: (body) => apiRequest('/expenses', { method: 'POST', body }),
};

export const customersApi = {
  list: (params) => apiRequest('/customers', { params }),
  create: (body) => apiRequest('/customers', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/customers/${id}`, { method: 'PATCH', body }),
  remove: (id, { deleteOrders = false, reason = '' } = {}) =>
    apiRequest(`/customers/${id}`, {
      method: 'DELETE',
      params: { delete_orders: deleteOrders ? 'true' : 'false' },
      body: { delete_orders: deleteOrders, reason },
    }),
};

export const suppliersApi = {
  list: () => apiRequest('/suppliers'),
  create: (body) => apiRequest('/suppliers', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/suppliers/${id}`, { method: 'PATCH', body }),
};

export const machinesApi = {
  list: (params) => apiRequest('/machines', { params }),
  get: (id) => apiRequest(`/machines/${id}`),
  create: (body) => apiRequest('/machines', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/machines/${id}`, { method: 'PATCH', body }),
};

export const materialsApi = {
  listQualities: (params) => apiRequest('/quality-categories', { params }),
  createQuality: (body) => apiRequest('/quality-categories', { method: 'POST', body }),
  updateQuality: (id, body) => apiRequest(`/quality-categories/${id}`, { method: 'PATCH', body }),
  listMaterials: (params) => apiRequest('/material-types', { params }),
  createMaterial: (body) => apiRequest('/material-types', { method: 'POST', body }),
  updateMaterial: (id, body) => apiRequest(`/material-types/${id}`, { method: 'PATCH', body }),
};

export const pricingApi = {
  list: (params) => apiRequest('/pricing-rules', { params }),
  create: (body) => apiRequest('/pricing-rules', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/pricing-rules/${id}`, { method: 'PATCH', body }),
};

export const usersApi = {
  list: (params) => apiRequest('/users', { params }),
  listRoleOptions: () => apiRequest('/users/role-options'),
  create: (body) => apiRequest('/users', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/users/${id}`, { method: 'PATCH', body }),
  resetPassword: (id, body) => apiRequest(`/users/${id}/reset-password`, { method: 'POST', body }),
  setPermissions: (id, body) => apiRequest(`/users/${id}/permissions`, { method: 'PUT', body }),
};

export const rolesApi = {
  listPermissions: () => apiRequest('/permissions'),
  list: () => apiRequest('/roles'),
  create: (body) => apiRequest('/roles', { method: 'POST', body }),
  update: (id, body) => apiRequest(`/roles/${id}`, { method: 'PATCH', body }),
};

export const settingsApi = {
  list: () => apiRequest('/settings'),
  upsert: (key, body) => apiRequest(`/settings/${key}`, { method: 'PUT', body }),
};

export const auditApi = {
  list: (params) => apiRequest('/activity-logs', { params }),
  clear: (beforeDate = '') =>
    apiRequest('/activity-logs', {
      method: 'DELETE',
      params: beforeDate ? { before_date: beforeDate } : undefined,
    }),
};

export const reportsApi = {
  daily: (params) => apiRequest('/reports/daily', { params }),
  weekly: (params) => apiRequest('/reports/weekly', { params }),
  monthly: (params) => apiRequest('/reports/monthly', { params }),
  rolls: () => apiRequest('/reports/rolls'),
  leftovers: () => apiRequest('/reports/leftovers'),
  machines: () => apiRequest('/reports/machines'),
  export: downloadExportFile,
};
