'use strict';

require('dotenv').config();
const { connectDB, disconnectDB } = require('../config/db');
const {
  Role,
  Permission,
  RolePermission,
  User,
  QualityCategory,
  FlexMaterialType,
  Machine,
  MachineMaterialType,
  MachineEmployee,
  PricingRule,
  ShopSetting,
  Supplier,
} = require('../models');
const {
  PERMISSIONS,
  PRICING_METHOD,
  ACCOUNT_STATUS,
  MACHINE_STATUS,
  DEFAULT_MODULE_CONFIG,
  DEFAULT_ORDER_FIELDS_CONFIG,
} = require('../config/constants');
const { toMoney128, toInches128 } = require('../utils/decimal');
const { feetToInches } = require('../utils/units');
const { nextMachineCode } = require('../utils/codeGenerator');
const { hashPassword } = require('../services/authService');
const { invalidateModuleConfigCache } = require('../services/moduleConfigService');

const PERMISSION_DEFINITIONS = [
  { key: PERMISSIONS.DASHBOARD_VIEW, module: 'dashboard', description: 'View dashboard' },
  { key: PERMISSIONS.DASHBOARD_VIEW_FINANCIAL, module: 'dashboard', description: 'View financial dashboard cards' },

  { key: PERMISSIONS.ROLLS_VIEW, module: 'rolls', description: 'View flex roll inventory' },
  { key: PERMISSIONS.ROLLS_CREATE, module: 'rolls', description: 'Add new flex rolls' },
  { key: PERMISSIONS.ROLLS_EDIT, module: 'rolls', description: 'Edit flex roll details' },
  { key: PERMISSIONS.ROLLS_DELETE, module: 'rolls', description: 'Archive or delete rolls' },
  { key: PERMISSIONS.ROLLS_ADJUST_STOCK, module: 'rolls', description: 'Manually adjust roll stock with reason' },

  { key: PERMISSIONS.LEFTOVERS_VIEW, module: 'leftovers', description: 'View and search leftover inventory' },
  { key: PERMISSIONS.LEFTOVERS_CREATE, module: 'leftovers', description: 'Manually record leftover pieces' },
  { key: PERMISSIONS.LEFTOVERS_EDIT, module: 'leftovers', description: 'Edit leftover pieces or correct dimensions' },
  { key: PERMISSIONS.LEFTOVERS_RESERVE, module: 'leftovers', description: 'Reserve or release leftover pieces' },
  { key: PERMISSIONS.LEFTOVERS_SCRAP, module: 'leftovers', description: 'Mark material as scrap or damaged' },
  { key: PERMISSIONS.LEFTOVERS_DELETE, module: 'leftovers', description: 'Remove leftover records' },

  { key: PERMISSIONS.PRINTING_VIEW, module: 'printing', description: 'View printing history' },
  { key: PERMISSIONS.PRINTING_CREATE, module: 'printing', description: 'Create printing jobs' },
  { key: PERMISSIONS.PRINTING_EDIT, module: 'printing', description: 'Edit printing jobs (reverse & reapply)' },
  { key: PERMISSIONS.PRINTING_CANCEL, module: 'printing', description: 'Cancel printing jobs safely' },
  { key: PERMISSIONS.PRINTING_OVERRIDE_MATERIAL, module: 'printing', description: 'Override required material/quality mismatch' },
  { key: PERMISSIONS.PRINTING_OVERRIDE_PRICE, module: 'printing', description: 'Override calculated job price or custom amount' },

  { key: PERMISSIONS.CUSTOMERS_VIEW, module: 'customers', description: 'View customers' },
  { key: PERMISSIONS.CUSTOMERS_MANAGE, module: 'customers', description: 'Add or edit customers' },

  { key: PERMISSIONS.SUPPLIERS_VIEW, module: 'suppliers', description: 'View suppliers' },
  { key: PERMISSIONS.SUPPLIERS_MANAGE, module: 'suppliers', description: 'Add or edit suppliers' },

  { key: PERMISSIONS.PAYMENTS_VIEW, module: 'payments', description: 'View customer payments' },
  { key: PERMISSIONS.PAYMENTS_CREATE, module: 'payments', description: 'Record customer payments' },
  { key: PERMISSIONS.PAYMENTS_VOID, module: 'payments', description: 'Void payment records with reason' },

  { key: PERMISSIONS.EXPENSES_VIEW, module: 'expenses', description: 'View shop expenses' },
  { key: PERMISSIONS.EXPENSES_MANAGE, module: 'expenses', description: 'Add or edit shop expenses' },

  { key: PERMISSIONS.MACHINES_VIEW, module: 'machines', description: 'View printing machines' },
  { key: PERMISSIONS.MACHINES_MANAGE, module: 'machines', description: 'Add, edit, or deactivate machines' },

  { key: PERMISSIONS.MATERIALS_VIEW, module: 'materials', description: 'View material types and quality categories' },
  { key: PERMISSIONS.MATERIALS_MANAGE, module: 'materials', description: 'Configure material types and quality categories' },

  { key: PERMISSIONS.PRICING_VIEW, module: 'pricing', description: 'View pricing rules' },
  { key: PERMISSIONS.PRICING_MANAGE, module: 'pricing', description: 'Create or modify pricing rules' },

  { key: PERMISSIONS.REPORTS_VIEW, module: 'reports', description: 'View operational reports' },
  { key: PERMISSIONS.REPORTS_FINANCIAL, module: 'reports', description: 'View financial data in reports' },
  { key: PERMISSIONS.REPORTS_EXPORT, module: 'reports', description: 'Export CSV/Excel data' },

  { key: PERMISSIONS.USERS_VIEW, module: 'users', description: 'View user accounts' },
  { key: PERMISSIONS.USERS_MANAGE, module: 'users', description: 'Create, edit, deactivate users and reset passwords' },

  { key: PERMISSIONS.ROLES_VIEW, module: 'roles', description: 'View roles and permissions' },
  { key: PERMISSIONS.ROLES_MANAGE, module: 'roles', description: 'Manage roles, role permissions, and user overrides' },

  { key: PERMISSIONS.SETTINGS_VIEW, module: 'settings', description: 'View shop settings' },
  { key: PERMISSIONS.SETTINGS_MANAGE, module: 'settings', description: 'Change shop settings' },

  { key: PERMISSIONS.AUDIT_LOGS_VIEW, module: 'audit_logs', description: 'View activity audit logs' },
];

const DEFAULT_ROLE_PERMISSIONS = {
  Admin: PERMISSION_DEFINITIONS.map((p) => p.key),
  Manager: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.DASHBOARD_VIEW_FINANCIAL,
    PERMISSIONS.ROLLS_VIEW,
    PERMISSIONS.ROLLS_CREATE,
    PERMISSIONS.ROLLS_EDIT,
    PERMISSIONS.ROLLS_ADJUST_STOCK,
    PERMISSIONS.LEFTOVERS_VIEW,
    PERMISSIONS.LEFTOVERS_CREATE,
    PERMISSIONS.LEFTOVERS_EDIT,
    PERMISSIONS.LEFTOVERS_RESERVE,
    PERMISSIONS.LEFTOVERS_SCRAP,
    PERMISSIONS.PRINTING_VIEW,
    PERMISSIONS.PRINTING_CREATE,
    PERMISSIONS.PRINTING_EDIT,
    PERMISSIONS.PRINTING_CANCEL,
    PERMISSIONS.CUSTOMERS_VIEW,
    PERMISSIONS.CUSTOMERS_MANAGE,
    PERMISSIONS.SUPPLIERS_VIEW,
    PERMISSIONS.PAYMENTS_VIEW,
    PERMISSIONS.PAYMENTS_CREATE,
    PERMISSIONS.EXPENSES_VIEW,
    PERMISSIONS.MACHINES_VIEW,
    PERMISSIONS.MATERIALS_VIEW,
    PERMISSIONS.PRICING_VIEW,
    PERMISSIONS.REPORTS_VIEW,
    PERMISSIONS.REPORTS_FINANCIAL,
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.AUDIT_LOGS_VIEW,
  ],
  Employee: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.ROLLS_VIEW,
    PERMISSIONS.LEFTOVERS_VIEW,
    PERMISSIONS.LEFTOVERS_CREATE,
    PERMISSIONS.LEFTOVERS_RESERVE,
    PERMISSIONS.LEFTOVERS_SCRAP,
    PERMISSIONS.PRINTING_VIEW,
    PERMISSIONS.PRINTING_CREATE,
    PERMISSIONS.CUSTOMERS_VIEW,
    PERMISSIONS.PAYMENTS_VIEW,
    PERMISSIONS.PAYMENTS_CREATE,
    PERMISSIONS.MACHINES_VIEW,
    PERMISSIONS.MATERIALS_VIEW,
    PERMISSIONS.PRICING_VIEW,
  ],
};

/**
 * Idempotent seed function — safe to run repeatedly on MongoDB Atlas or test replica sets.
 */
async function seedDatabase({ createSampleUsers = true, silent = false, enableAllModules = false } = {}) {
  const log = (...args) => {
    if (!silent) console.log(...args);
  };

  // 1. Permissions (single bulkWrite — fast on MongoDB Atlas and fully idempotent)
  await Permission.bulkWrite(
    PERMISSION_DEFINITIONS.map((def) => ({
      updateOne: {
        filter: { permission_key: def.key },
        update: { $set: { module: def.module, description: def.description } },
        upsert: true,
      },
    }))
  );
  const allPermDocs = await Permission.find({
    permission_key: { $in: PERMISSION_DEFINITIONS.map((d) => d.key) },
  }).select('_id permission_key').lean();
  const permissionMap = new Map(allPermDocs.map((d) => [d.permission_key, d._id]));
  log(`Seeded ${permissionMap.size} permissions.`);

  // 2. Roles & role_permissions (batched bulkWrite)
  const roleMap = new Map();
  const rpOps = [];
  for (const [roleName, permKeys] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    const role = await Role.findOneAndUpdate(
      { role_name: roleName },
      {
        $set: {
          description: `Default ${roleName} role`,
          is_system: true,
        },
      },
      { upsert: true, new: true }
    );
    roleMap.set(roleName, role);

    for (const key of permKeys) {
      const pid = permissionMap.get(key);
      if (!pid) continue;
      rpOps.push({
        updateOne: {
          filter: { role_id: role._id, permission_id: pid },
          update: { $setOnInsert: { role_id: role._id, permission_id: pid } },
          upsert: true,
        },
      });
    }
  }
  if (rpOps.length > 0) {
    await RolePermission.bulkWrite(rpOps);
  }
  log(`Seeded ${roleMap.size} roles and role_permissions.`);

  // 3. Quality Categories (DB-driven — never hardcoded in logic)
  const normalQuality = await QualityCategory.findOneAndUpdate(
    { name: 'Normal' },
    { $set: { description: 'Standard normal-quality flex material', active: true } },
    { upsert: true, new: true }
  );
  const premiumQuality = await QualityCategory.findOneAndUpdate(
    { name: 'Premium' },
    { $set: { description: 'Higher-quality premium flex material', active: true } },
    { upsert: true, new: true }
  );

  // 4. Material Types (White = Normal, Black = Premium — strictly separate from printing_mode)
  const whiteMaterial = await FlexMaterialType.findOneAndUpdate(
    { name: 'White' },
    {
      $set: {
        description: 'White Roll (normal-quality material category)',
        quality_category_id: normalQuality._id,
        active: true,
      },
    },
    { upsert: true, new: true }
  );
  const blackMaterial = await FlexMaterialType.findOneAndUpdate(
    { name: 'Black' },
    {
      $set: {
        description: 'Black Roll (higher-quality / premium material category)',
        quality_category_id: premiumQuality._id,
        active: true,
      },
    },
    { upsert: true, new: true }
  );
  log('Seeded DB-driven White (Normal) and Black (Premium) material/quality records.');

  // 5. Default Pricing Rules (PRD Section 12.1 example values)
  const defaultRules = [
    {
      material_type_id: whiteMaterial._id,
      quality_category_id: normalQuality._id,
      pricing_method: PRICING_METHOD.PER_RUNNING_FOOT,
      rate: toMoney128(15),
      description: 'Default White (Normal) per running foot rate',
    },
    {
      material_type_id: blackMaterial._id,
      quality_category_id: premiumQuality._id,
      pricing_method: PRICING_METHOD.PER_RUNNING_FOOT,
      rate: toMoney128(20),
      description: 'Default Black (Premium) per running foot rate',
    },
    {
      material_type_id: whiteMaterial._id,
      quality_category_id: normalQuality._id,
      pricing_method: PRICING_METHOD.PER_SQUARE_FOOT,
      rate: toMoney128(12),
      description: 'Default White (Normal) per square foot rate',
    },
    {
      material_type_id: blackMaterial._id,
      quality_category_id: premiumQuality._id,
      pricing_method: PRICING_METHOD.PER_SQUARE_FOOT,
      rate: toMoney128(18),
      description: 'Default Black (Premium) per square foot rate',
    },
  ];

  for (const rule of defaultRules) {
    const exists = await PricingRule.findOne({
      material_type_id: rule.material_type_id,
      quality_category_id: rule.quality_category_id,
      pricing_method: rule.pricing_method,
      machine_id: null,
      printing_mode: null,
    });
    if (!exists) {
      await PricingRule.create({
        ...rule,
        effective_from: new Date('2026-01-01T00:00:00.000Z'),
        active: true,
      });
    }
  }
  log('Seeded default pricing rules.');

  // 6. Default Shop Settings (batched bulkWrite)
  const defaultSettings = [
    { setting_key: 'shop_name', setting_value: 'FlexPrint Manager Shop', description: 'Shop display name' },
    { setting_key: 'currency', setting_value: 'INR', description: 'Default business currency' },
    { setting_key: 'default_measurement_unit', setting_value: 'feet', description: 'Default display measurement unit' },
    { setting_key: 'available_measurement_units', setting_value: ['feet', 'inches', 'mixed'], description: 'Enabled measurement units' },
    { setting_key: 'printing_modes', setting_value: ['Colour', 'Black & White'], description: 'Configurable printing modes (separate from material type)' },
    { setting_key: 'payment_methods', setting_value: ['Cash', 'UPI', 'Bank transfer'], description: 'Enabled payment methods' },
    { setting_key: 'default_pricing_method', setting_value: PRICING_METHOD.PER_SQUARE_FOOT, description: 'Default job pricing method' },
    {
      setting_key: 'module_config',
      setting_value: enableAllModules
        ? {
            ...DEFAULT_MODULE_CONFIG,
            rolls_inventory_module: true,
            leftover_bits_module: true,
            machines_module: true,
            roles_module: true,
            materials_pricing_module: true,
            suppliers_expenses_module: true,
            reports_module: true,
            profit_calculations_module: true,
          }
        : { ...DEFAULT_MODULE_CONFIG },
      description: 'Versioned feature flags defaulting to v1 simple mode',
    },
    { setting_key: 'order_fields_config', setting_value: [...DEFAULT_ORDER_FIELDS_CONFIG], description: 'Admin-configurable visibility, labels, and column order for Simple Orders' },
  ];

  await ShopSetting.bulkWrite(
    defaultSettings.map((s) => ({
      updateOne: {
        filter: { setting_key: s.setting_key },
        update: { $setOnInsert: s },
        upsert: true,
      },
    }))
  );
  invalidateModuleConfigCache();

  // 7. Sample Supplier
  await Supplier.findOneAndUpdate(
    { supplier_name: 'Standard Flex Media Supply' },
    {
      $setOnInsert: {
        phone: '9800000000',
        address: 'Industrial Area',
        notes: 'Default sample supplier',
        active: true,
      },
    },
    { upsert: true }
  );

  // 8. Sample Machine (supports both White and Black up to 10 ft wide)
  let sampleMachine = await Machine.findOne({ machine_name: 'Main Flex Printer 01' });
  if (!sampleMachine) {
    const code = await nextMachineCode();
    sampleMachine = await Machine.create({
      machine_code: code,
      machine_name: 'Main Flex Printer 01',
      model: 'WideFormat-3200',
      maximum_roll_width_in: toInches128(feetToInches(10)),
      max_width_display_unit: 'feet',
      allow_rotation: true,
      margin_in: toInches128(0),
      status: MACHINE_STATUS.ACTIVE,
      notes: 'Default sample machine supporting White & Black up to 10 ft width',
    });
  }
  for (const mat of [whiteMaterial, blackMaterial]) {
    await MachineMaterialType.findOneAndUpdate(
      { machine_id: sampleMachine._id, material_type_id: mat._id },
      { $setOnInsert: { machine_id: sampleMachine._id, material_type_id: mat._id } },
      { upsert: true }
    );
  }
  log(`Seeded sample machine: ${sampleMachine.machine_code}`);

  // 9. Sample Admin, Manager & Employee users
  const users = {};
  if (createSampleUsers) {
    const sampleAccounts = [
      {
        email: 'admin@flexprint.local',
        username: 'admin',
        full_name: 'Shop Administrator',
        password: process.env.SEED_ADMIN_PASSWORD || 'Admin@123',
        role: roleMap.get('Admin'),
      },
      {
        email: 'manager@flexprint.local',
        username: 'manager',
        full_name: 'Shop Manager',
        password: process.env.SEED_MANAGER_PASSWORD || 'Manager@123',
        role: roleMap.get('Manager'),
      },
      {
        email: 'employee@flexprint.local',
        username: 'employee',
        full_name: 'Printing Operator',
        password: process.env.SEED_EMPLOYEE_PASSWORD || 'Employee@123',
        role: roleMap.get('Employee'),
      },
    ];

    for (const acc of sampleAccounts) {
      let user = await User.findOne({ email: acc.email });
      if (!user) {
        user = await User.create({
          full_name: acc.full_name,
          email: acc.email,
          username: acc.username,
          password_hash: await hashPassword(acc.password),
          role_id: acc.role._id,
          account_status: ACCOUNT_STATUS.ACTIVE,
        });
      }
      users[acc.username] = user;
      await MachineEmployee.findOneAndUpdate(
        { machine_id: sampleMachine._id, user_id: user._id },
        { $setOnInsert: { machine_id: sampleMachine._id, user_id: user._id } },
        { upsert: true }
      );
    }
    log('Seeded default accounts (admin@flexprint.local, manager@flexprint.local, employee@flexprint.local).');
  }

  return {
    roles: Object.fromEntries(roleMap),
    qualities: { normal: normalQuality, premium: premiumQuality },
    materials: { white: whiteMaterial, black: blackMaterial },
    sampleMachine,
    users,
  };
}

if (require.main === module) {
  (async () => {
    try {
      await connectDB();
      await seedDatabase({ createSampleUsers: true });
      console.log('Seed completed successfully.');
    } catch (err) {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    } finally {
      await disconnectDB();
    }
  })();
}

module.exports = { seedDatabase, PERMISSION_DEFINITIONS, DEFAULT_ROLE_PERMISSIONS };
