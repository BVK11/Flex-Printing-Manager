'use strict';

const ACCOUNT_STATUS = Object.freeze({
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
});

const ROLL_STATUS = Object.freeze({
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
  INACTIVE: 'Inactive',
  DAMAGED: 'Damaged',
});

const LEFTOVER_STATUS = Object.freeze({
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  PARTIALLY_USED: 'Partially Used',
  FULLY_USED: 'Fully Used',
  DAMAGED: 'Damaged',
  SCRAP: 'Scrap',
  REVERSED: 'Reversed',
});

const MACHINE_STATUS = Object.freeze({
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  MAINTENANCE: 'Maintenance',
});

const PRINTING_STATUS = Object.freeze({
  RESERVED: 'Reserved',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
});

const PAYMENT_STATUS = Object.freeze({
  PAID: 'Paid',
  PENDING: 'Pending',
  PARTIALLY_PAID: 'Partially Paid',
});

const PAYMENT_RECORD_STATUS = Object.freeze({
  COMPLETED: 'Completed',
  VOIDED: 'Voided',
  REFUNDED: 'Refunded',
});

const MATERIAL_SOURCE_TYPE = Object.freeze({
  NEW_ROLL: 'new_roll',
  LEFTOVER_PIECE: 'leftover_piece',
  SIMPLE_ORDER: 'simple_order',
});

// Default v1 Feature Flags (persisted in shop_settings under key `module_config`)
// v1 prioritizes radical simplicity: only Simple Billing & Balance Dues are ON by default.
const DEFAULT_MODULE_CONFIG = Object.freeze({
  v1_simple_billing: true,
  balance_dues_module: true,
  rolls_inventory_module: false,
  leftover_bits_module: false,
  machines_module: false,
  roles_module: false,
  materials_pricing_module: false,
  suppliers_expenses_module: false,
  reports_module: false,
  profit_calculations_module: false,
  reference_rate_per_sqft: 10,
});

const MODULE_LABELS = Object.freeze({
  v1_simple_billing: 'Simple Order & Billing (v1)',
  balance_dues_module: 'Pending Balances & Dues Recovery (v1)',
  rolls_inventory_module: 'Flex Rolls Inventory (v2)',
  leftover_bits_module: 'Leftover Bits & Cutting Engine (v2)',
  machines_module: 'Machines Management (v2)',
  roles_module: 'Advanced Roles & Permissions Matrix (v2)',
  materials_pricing_module: 'Material Types & Pricing Rules (v2)',
  suppliers_expenses_module: 'Suppliers & Expenses (v2/v3)',
  reports_module: 'Full Analytics & Exports (v2/v3)',
  profit_calculations_module: 'Roll-Cost Profit Calculations (v3 — coming later)',
});

// Default Admin-configurable fields & columns for Simple Order form/table
const DEFAULT_ORDER_FIELDS_CONFIG = Object.freeze([
  { key: 'order_code', label: 'Order #', type: 'text', visible: true, show_in_form: false, required: false, order: 1 },
  { key: 'order_date', label: 'Order Date', type: 'date', visible: true, show_in_form: true, required: false, order: 2 },
  { key: 'customer_name', label: 'Customer Name', type: 'text', placeholder: 'e.g. Ramesh Kumar', visible: true, show_in_form: true, required: true, order: 3 },
  { key: 'customer_phone', label: 'Phone Number', type: 'tel', placeholder: 'e.g. 9876543210', visible: true, show_in_form: true, required: false, order: 4 },
  { key: 'job_note', label: 'Banner / Job Note', type: 'text', placeholder: 'e.g. Birthday banner, Shop board', visible: true, show_in_form: true, required: false, order: 5 },
  {
    key: 'roll_type',
    label: 'Roll Type',
    type: 'select',
    options: ['White Roll (Normal)', 'Black Roll (Premium)'],
    visible: true,
    show_in_form: true,
    required: false,
    order: 6,
  },
  { key: 'size_display', label: 'Size (ft)', type: 'text', placeholder: 'e.g. 10x10 ft', visible: true, show_in_form: true, required: false, order: 7 },
  { key: 'total_amount', label: 'Total Amount', type: 'number', placeholder: 'e.g. 400', visible: true, show_in_form: true, required: true, order: 8 },
  { key: 'amount_paid', label: 'Advance / Paid', type: 'number', placeholder: '0', visible: true, show_in_form: true, required: false, order: 9 },
  { key: 'pending_amount', label: 'Balance Due', type: 'number', visible: true, show_in_form: true, required: false, order: 10 },
  { key: 'due_date', label: 'Follow-up / Due Date', type: 'date', visible: false, show_in_form: true, required: false, order: 11 },
  { key: 'payment_status', label: 'Status', type: 'text', visible: true, show_in_form: false, required: false, order: 12 },
]);

const TRANSACTION_SOURCE_TYPE = Object.freeze({
  ROLL: 'roll',
  LEFTOVER: 'leftover',
  SCRAP: 'scrap',
});

const TRANSACTION_TYPE = Object.freeze({
  PURCHASE: 'purchase',
  PRINTING_USAGE: 'printing_usage',
  LEFTOVER_CREATED: 'leftover_created',
  LEFTOVER_CONSUMED: 'leftover_consumed',
  LEFTOVER_RESERVED: 'leftover_reserved',
  LEFTOVER_RELEASED: 'leftover_released',
  STOCK_CORRECTION: 'stock_correction',
  DAMAGE: 'damage',
  SCRAP: 'scrap',
  REVERSAL: 'reversal',
});

const PRICING_METHOD = Object.freeze({
  PER_RUNNING_FOOT: 'per_running_foot',
  PER_SQUARE_FOOT: 'per_square_foot',
  FIXED: 'fixed',
  CUSTOM: 'custom',
});

const MEASUREMENT_UNITS = Object.freeze(['feet', 'inches', 'mixed']);

const PRD_MESSAGES = Object.freeze({
  SIZE_LARGER_THAN_PIECE: 'The requested size is larger than the available piece.',
  NO_MATCHING_LEFTOVER: 'No matching leftover piece is available.',
  MACHINE_UNSUPPORTED_MATERIAL: 'This machine does not support the selected material.',
  MACHINE_UNSUPPORTED_WIDTH: 'This machine does not support the selected roll or job width.',
  MACHINE_NOT_ACTIVE: 'The selected machine is not currently active.',
  ROLL_INSUFFICIENT_STOCK: 'The selected roll does not have enough material.',
  INVALID_DIMENSIONS: 'Please enter valid width and length.',
  PIECE_ALREADY_RESERVED: 'This piece is already reserved.',
  PIECE_UNAVAILABLE: 'The selected piece is not available for use.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  UNAUTHORIZED: 'Authentication required. Please log in.',
  ACCOUNT_DEACTIVATED: 'Your account has been deactivated. Please contact an administrator.',
  MATERIAL_MISMATCH: 'Selected material does not match the required material type and quality.',
  ADJUSTMENT_REASON_REQUIRED: 'A reason is required for manual stock adjustments.',
  INVALID_PRICE: 'Price cannot be negative.',
  INVALID_PAYMENT: 'Please enter a valid payment amount.',
});

// Comprehensive permission keys driven from DB (seeded into `permissions` collection)
const PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: 'dashboard.view',
  DASHBOARD_VIEW_FINANCIAL: 'dashboard.view_financial',

  ROLLS_VIEW: 'rolls.view',
  ROLLS_CREATE: 'rolls.create',
  ROLLS_EDIT: 'rolls.edit',
  ROLLS_DELETE: 'rolls.delete',
  ROLLS_ADJUST_STOCK: 'rolls.adjust_stock',

  LEFTOVERS_VIEW: 'leftovers.view',
  LEFTOVERS_CREATE: 'leftovers.create',
  LEFTOVERS_EDIT: 'leftovers.edit',
  LEFTOVERS_RESERVE: 'leftovers.reserve',
  LEFTOVERS_SCRAP: 'leftovers.scrap',
  LEFTOVERS_DELETE: 'leftovers.delete',

  PRINTING_VIEW: 'printing.view',
  PRINTING_CREATE: 'printing.create',
  PRINTING_EDIT: 'printing.edit',
  PRINTING_CANCEL: 'printing.cancel',
  PRINTING_OVERRIDE_MATERIAL: 'printing.override_material',
  PRINTING_OVERRIDE_PRICE: 'printing.override_price',

  CUSTOMERS_VIEW: 'customers.view',
  CUSTOMERS_MANAGE: 'customers.manage',

  SUPPLIERS_VIEW: 'suppliers.view',
  SUPPLIERS_MANAGE: 'suppliers.manage',

  PAYMENTS_VIEW: 'payments.view',
  PAYMENTS_CREATE: 'payments.create',
  PAYMENTS_VOID: 'payments.void',

  EXPENSES_VIEW: 'expenses.view',
  EXPENSES_MANAGE: 'expenses.manage',

  MACHINES_VIEW: 'machines.view',
  MACHINES_MANAGE: 'machines.manage',

  MATERIALS_VIEW: 'materials.view',
  MATERIALS_MANAGE: 'materials.manage',

  PRICING_VIEW: 'pricing.view',
  PRICING_MANAGE: 'pricing.manage',

  REPORTS_VIEW: 'reports.view',
  REPORTS_FINANCIAL: 'reports.financial',
  REPORTS_EXPORT: 'reports.export',

  USERS_VIEW: 'users.view',
  USERS_MANAGE: 'users.manage',

  ROLES_VIEW: 'roles.view',
  ROLES_MANAGE: 'roles.manage',

  SETTINGS_VIEW: 'settings.view',
  SETTINGS_MANAGE: 'settings.manage',

  AUDIT_LOGS_VIEW: 'audit_logs.view',
});

module.exports = {
  ACCOUNT_STATUS,
  ROLL_STATUS,
  LEFTOVER_STATUS,
  MACHINE_STATUS,
  PRINTING_STATUS,
  PAYMENT_STATUS,
  PAYMENT_RECORD_STATUS,
  MATERIAL_SOURCE_TYPE,
  DEFAULT_MODULE_CONFIG,
  MODULE_LABELS,
  DEFAULT_ORDER_FIELDS_CONFIG,
  TRANSACTION_SOURCE_TYPE,
  TRANSACTION_TYPE,
  PRICING_METHOD,
  MEASUREMENT_UNITS,
  PRD_MESSAGES,
  PERMISSIONS,
};
