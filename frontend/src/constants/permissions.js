export const PERMISSIONS = Object.freeze({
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

export const DEFAULT_MODULES = Object.freeze({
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

// Admin Portal navigation — filtered by BOTH effective permissions AND persisted feature flags
export const ADMIN_NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', path: '/', icon: 'LayoutDashboard', permission: PERMISSIONS.DASHBOARD_VIEW, module: null },
  { key: 'new-order', label: 'New Order / Billing', path: '/orders/new', icon: 'PlusCircle', permission: PERMISSIONS.PRINTING_CREATE, module: 'v1_simple_billing' },
  { key: 'dues', label: 'Pending Balances / Dues', path: '/dues', icon: 'IndianRupee', permission: PERMISSIONS.PRINTING_VIEW, module: 'balance_dues_module' },
  { key: 'customers', label: 'Customers', path: '/customers', icon: 'Users', permission: PERMISSIONS.CUSTOMERS_VIEW, module: null },
  { key: 'payments', label: 'Payments', path: '/payments', icon: 'Wallet', permission: PERMISSIONS.PAYMENTS_VIEW, module: null },
  { key: 'modules', label: 'Modules & Features', path: '/admin/modules', icon: 'SlidersHorizontal', permission: PERMISSIONS.SETTINGS_MANAGE, module: null },
  // v2 / v3 modules — strictly hidden when OFF in Module Switchboard
  { key: 'rolls', label: 'Flex Rolls', path: '/rolls', icon: 'Cylinder', permission: PERMISSIONS.ROLLS_VIEW, module: 'rolls_inventory_module' },
  { key: 'leftovers', label: 'Leftover Inventory', path: '/leftovers', icon: 'Scissors', permission: PERMISSIONS.LEFTOVERS_VIEW, module: 'leftover_bits_module' },
  { key: 'printing', label: 'Printing Records', path: '/printing-records', icon: 'Printer', permission: PERMISSIONS.PRINTING_VIEW, module: 'rolls_inventory_module' },
  { key: 'machines', label: 'Machines', path: '/machines', icon: 'Cpu', permission: PERMISSIONS.MACHINES_VIEW, module: 'machines_module' },
  { key: 'employees', label: 'Employees', path: '/employees', icon: 'UserCog', permission: PERMISSIONS.USERS_VIEW, module: null },
  { key: 'roles', label: 'Roles & Permissions', path: '/roles', icon: 'ShieldCheck', permission: PERMISSIONS.ROLES_VIEW, module: 'roles_module' },
  { key: 'materials', label: 'Material Types & Quality', path: '/materials', icon: 'Layers', permission: PERMISSIONS.MATERIALS_VIEW, module: 'materials_pricing_module' },
  { key: 'pricing', label: 'Pricing Management', path: '/pricing', icon: 'Tag', permission: PERMISSIONS.PRICING_MANAGE, module: 'materials_pricing_module' },
  { key: 'suppliers', label: 'Suppliers', path: '/suppliers', icon: 'Truck', permission: PERMISSIONS.SUPPLIERS_VIEW, module: 'suppliers_expenses_module' },
  { key: 'reports', label: 'Reports & Analytics', path: '/reports', icon: 'BarChart3', permission: PERMISSIONS.REPORTS_VIEW, module: 'reports_module' },
  { key: 'expenses', label: 'Expenses', path: '/expenses', icon: 'Wallet', permission: PERMISSIONS.EXPENSES_VIEW, module: 'suppliers_expenses_module' },
  { key: 'settings', label: 'Settings', path: '/settings', icon: 'Settings', permission: PERMISSIONS.SETTINGS_VIEW, module: null },
  { key: 'audit', label: 'Activity Logs', path: '/activity-logs', icon: 'History', permission: PERMISSIONS.AUDIT_LOGS_VIEW, module: null },
];

// Employee Portal navigation — radically simple in v1; v2/v3 links stay hidden when OFF
export const EMPLOYEE_NAV_ITEMS = [
  { key: 'dashboard', label: 'Home', path: '/', icon: 'LayoutDashboard', permission: PERMISSIONS.DASHBOARD_VIEW, module: null },
  { key: 'new-order', label: 'New Order / Billing', path: '/orders/new', icon: 'PlusCircle', permission: PERMISSIONS.PRINTING_CREATE, module: 'v1_simple_billing' },
  { key: 'dues', label: 'Pending Balances / Dues', path: '/dues', icon: 'IndianRupee', permission: PERMISSIONS.PRINTING_VIEW, module: 'balance_dues_module' },
  { key: 'customers', label: 'Customers', path: '/customers', icon: 'Users', permission: PERMISSIONS.CUSTOMERS_VIEW, module: null },
  { key: 'payments', label: 'Payments', path: '/payments', icon: 'Wallet', permission: PERMISSIONS.PAYMENTS_VIEW, module: null },
  // v2 / v3 modules — strictly hidden when OFF
  { key: 'search-leftover', label: 'Search Leftover Flex', path: '/leftovers', icon: 'Search', permission: PERMISSIONS.LEFTOVERS_VIEW, module: 'leftover_bits_module' },
  { key: 'rolls', label: 'Available Flex Rolls', path: '/rolls', icon: 'Cylinder', permission: PERMISSIONS.ROLLS_VIEW, module: 'rolls_inventory_module' },
  { key: 'printing', label: 'Printing History', path: '/printing-records', icon: 'Printer', permission: PERMISSIONS.PRINTING_VIEW, module: 'rolls_inventory_module' },
  { key: 'reports', label: 'Reports', path: '/reports', icon: 'BarChart3', permission: PERMISSIONS.REPORTS_VIEW, module: 'reports_module' },
  { key: 'account', label: 'My Account', path: '/account', icon: 'User', permission: null, module: null },
];
