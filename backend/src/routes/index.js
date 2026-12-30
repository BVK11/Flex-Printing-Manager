'use strict';

const express = require('express');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/rbac');
const { requireModule } = require('../middleware/featureFlag');
const { validate } = require('../middleware/validate');
const { PERMISSIONS } = require('../config/constants');
const { checkDBHealth } = require('../config/db');

const authCtrl = require('../controllers/authController');
const adminCtrl = require('../controllers/adminController');
const invCtrl = require('../controllers/inventoryController');
const printCtrl = require('../controllers/printingController');
const orderCtrl = require('../controllers/orderController');

const authV = require('../validators/authValidators');
const rollV = require('../validators/rollValidators');
const leftV = require('../validators/leftoverValidators');
const printV = require('../validators/printingValidators');
const adminV = require('../validators/adminValidators');

const router = express.Router();

// Health Check
router.get('/health', async (_req, res) => {
  const db = await checkDBHealth();
  res.status(200).json({
    success: true,
    service: 'FlexPrint Manager API',
    timestamp: new Date().toISOString(),
    database: db,
  });
});

// ─── Auth (public + authenticated) ────────────────────────────────────────────
router.post('/auth/login', validate(authV.loginSchema), authCtrl.login);
router.post('/auth/refresh', validate(authV.refreshSchema), authCtrl.refresh);
router.post('/auth/password-reset/request', validate(authV.requestResetSchema), authCtrl.requestPasswordReset);
router.post('/auth/password-reset/confirm', validate(authV.confirmResetSchema), authCtrl.confirmPasswordReset);
router.post('/auth/logout', authenticate, authCtrl.logout);
router.get('/auth/me', authenticate, authCtrl.me);
router.post('/auth/change-password', authenticate, validate(authV.changePasswordSchema), authCtrl.changePassword);

// All routes below require a valid active user JWT
router.use(authenticate);

// ─── Feature Flags / Module Switchboard (readable by all authenticated users so UI hides OFF modules) ──
router.get('/settings/modules', orderCtrl.getModules);
router.patch('/settings/modules', requirePermission(PERMISSIONS.SETTINGS_MANAGE), orderCtrl.patchModules);
router.get('/settings/order-fields', orderCtrl.getOrderFields);
router.patch('/settings/order-fields', requirePermission(PERMISSIONS.SETTINGS_MANAGE), orderCtrl.patchOrderFields);

// ─── Streamlined v1 Simple Orders & Balance Recovery Ledger ──────────────────
router.get('/orders', requirePermission(PERMISSIONS.PRINTING_VIEW), orderCtrl.listOrders);
router.get('/orders/:id', requirePermission(PERMISSIONS.PRINTING_VIEW), orderCtrl.getOrder);
router.post('/orders', requirePermission(PERMISSIONS.PRINTING_CREATE), requireModule('v1_simple_billing'), orderCtrl.createOrder);
router.patch('/orders/:id', requirePermission(PERMISSIONS.PRINTING_CREATE), requireModule('v1_simple_billing'), orderCtrl.updateOrder);
router.post('/orders/:id/collect', requirePermission(PERMISSIONS.PAYMENTS_CREATE), requireModule('balance_dues_module'), orderCtrl.collectBalance);
// ADMIN-ONLY: Delete an order and its payment history
router.delete('/orders/:id', requirePermission(PERMISSIONS.SETTINGS_MANAGE), orderCtrl.deleteOrder);

// ─── Dashboard ────────────────────────────────────────────────────────────────
router.get('/dashboard', requirePermission(PERMISSIONS.DASHBOARD_VIEW), printCtrl.getDashboard);

// ─── Users & RBAC ─────────────────────────────────────────────────────────────
router.get('/users', requirePermission(PERMISSIONS.USERS_VIEW), adminCtrl.listUsers);
// Lightweight role dropdown options for Add Employee even when Advanced Roles Matrix (v2) is OFF
router.get('/users/role-options', requirePermission(PERMISSIONS.USERS_VIEW), adminCtrl.listRoleOptions);
router.post('/users', requirePermission(PERMISSIONS.USERS_MANAGE), validate(authV.createUserSchema), adminCtrl.createUser);
router.patch('/users/:id', requirePermission(PERMISSIONS.USERS_MANAGE), validate(authV.updateUserSchema), adminCtrl.updateUser);
router.post('/users/:id/reset-password', requirePermission(PERMISSIONS.USERS_MANAGE), validate(authV.adminResetPasswordSchema), adminCtrl.adminResetPassword);
router.put('/users/:id/permissions', requirePermission(PERMISSIONS.ROLES_MANAGE), validate(authV.userPermissionOverrideSchema), adminCtrl.setUserPermissions);

router.get('/permissions', requireModule('roles_module'), requirePermission(PERMISSIONS.ROLES_VIEW), adminCtrl.listPermissions);
router.get('/roles', requireModule('roles_module'), requirePermission(PERMISSIONS.ROLES_VIEW), adminCtrl.listRoles);
router.post('/roles', requireModule('roles_module'), requirePermission(PERMISSIONS.ROLES_MANAGE), validate(authV.createRoleSchema), adminCtrl.createRole);
router.patch('/roles/:id', requireModule('roles_module'), requirePermission(PERMISSIONS.ROLES_MANAGE), validate(authV.updateRoleSchema), adminCtrl.updateRole);

// ─── Materials & Qualities (DB-driven, v2 module) ────────────────────────────
router.get('/quality-categories', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.MATERIALS_VIEW), adminCtrl.listQualities);
router.post('/quality-categories', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.MATERIALS_MANAGE), validate(adminV.createQualitySchema), adminCtrl.createQuality);
router.patch('/quality-categories/:id', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.MATERIALS_MANAGE), validate(adminV.updateQualitySchema), adminCtrl.updateQuality);

router.get('/material-types', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.MATERIALS_VIEW), adminCtrl.listMaterials);
router.post('/material-types', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.MATERIALS_MANAGE), validate(adminV.createMaterialTypeSchema), adminCtrl.createMaterial);
router.patch('/material-types/:id', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.MATERIALS_MANAGE), validate(adminV.updateMaterialTypeSchema), adminCtrl.updateMaterial);

// ─── Machines (v2 module) ─────────────────────────────────────────────────────
router.get('/machines', requireModule('machines_module'), requirePermission(PERMISSIONS.MACHINES_VIEW), adminCtrl.listMachines);
router.get('/machines/:id', requireModule('machines_module'), requirePermission(PERMISSIONS.MACHINES_VIEW), adminCtrl.getMachine);
router.post('/machines', requireModule('machines_module'), requirePermission(PERMISSIONS.MACHINES_MANAGE), validate(adminV.createMachineSchema), adminCtrl.createMachine);
router.patch('/machines/:id', requireModule('machines_module'), requirePermission(PERMISSIONS.MACHINES_MANAGE), validate(adminV.updateMachineSchema), adminCtrl.updateMachine);

// ─── Pricing Rules (v2 module) ────────────────────────────────────────────────
router.get('/pricing-rules', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.PRICING_VIEW), adminCtrl.listPricingRules);
router.post('/pricing-rules', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.PRICING_MANAGE), validate(adminV.createPricingRuleSchema), adminCtrl.createPricingRule);
router.patch('/pricing-rules/:id', requireModule('materials_pricing_module'), requirePermission(PERMISSIONS.PRICING_MANAGE), validate(adminV.updatePricingRuleSchema), adminCtrl.updatePricingRule);

// ─── Customers & Suppliers ────────────────────────────────────────────────────
router.get('/customers', requirePermission(PERMISSIONS.CUSTOMERS_VIEW), adminCtrl.listCustomers);
router.post('/customers', requirePermission(PERMISSIONS.CUSTOMERS_MANAGE), validate(adminV.createCustomerSchema), adminCtrl.createCustomer);
router.patch('/customers/:id', requirePermission(PERMISSIONS.CUSTOMERS_MANAGE), validate(adminV.createCustomerSchema.partial()), adminCtrl.updateCustomer);
// ADMIN-ONLY: Delete a customer (and optionally all their orders/payments)
router.delete('/customers/:id', requirePermission(PERMISSIONS.SETTINGS_MANAGE), adminCtrl.deleteCustomer);

router.get('/suppliers', requireModule('suppliers_expenses_module'), requirePermission(PERMISSIONS.SUPPLIERS_VIEW), adminCtrl.listSuppliers);
router.post('/suppliers', requireModule('suppliers_expenses_module'), requirePermission(PERMISSIONS.SUPPLIERS_MANAGE), validate(adminV.createSupplierSchema), adminCtrl.createSupplier);
router.patch('/suppliers/:id', requireModule('suppliers_expenses_module'), requirePermission(PERMISSIONS.SUPPLIERS_MANAGE), validate(adminV.createSupplierSchema.partial()), adminCtrl.updateSupplier);

// ─── Flex Rolls (v2 module) ───────────────────────────────────────────────────
router.get('/rolls', requireModule('rolls_inventory_module'), requirePermission(PERMISSIONS.ROLLS_VIEW), invCtrl.listRolls);
router.get('/rolls/:id', requireModule('rolls_inventory_module'), requirePermission(PERMISSIONS.ROLLS_VIEW), invCtrl.getRollDetails);
router.post('/rolls', requireModule('rolls_inventory_module'), requirePermission(PERMISSIONS.ROLLS_CREATE), validate(rollV.createRollSchema), invCtrl.createRoll);
router.patch('/rolls/:id', requireModule('rolls_inventory_module'), requirePermission(PERMISSIONS.ROLLS_EDIT), validate(rollV.updateRollSchema), invCtrl.updateRoll);
router.post('/rolls/:id/adjust-stock', requireModule('rolls_inventory_module'), requirePermission(PERMISSIONS.ROLLS_ADJUST_STOCK), validate(rollV.adjustRollStockSchema), invCtrl.adjustRollStock);

// ─── Leftover Pieces & Scrap (v2 module) ──────────────────────────────────────
router.post('/leftovers/search', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_VIEW), validate(leftV.searchLeftoverSchema), invCtrl.searchLeftovers);
router.get('/leftovers/search', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_VIEW), validate(leftV.searchLeftoverSchema, 'query'), invCtrl.searchLeftovers);
router.post('/leftovers/scrap', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_SCRAP), validate(leftV.standaloneScrapSchema), invCtrl.recordStandaloneScrap);
router.get('/leftovers', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_VIEW), invCtrl.listLeftovers);
router.get('/leftovers/:id', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_VIEW), invCtrl.getLeftoverDetails);
router.post('/leftovers', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_CREATE), validate(leftV.createLeftoverSchema), invCtrl.createLeftover);
router.patch('/leftovers/:id', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_EDIT), validate(leftV.updateLeftoverSchema), invCtrl.updateLeftover);
router.post('/leftovers/:id/reserve', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_RESERVE), validate(leftV.reserveLeftoverSchema), invCtrl.reserveLeftover);
router.post('/leftovers/:id/release', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_RESERVE), invCtrl.releaseLeftover);
router.post('/leftovers/:id/scrap', requireModule('leftover_bits_module'), requirePermission(PERMISSIONS.LEFTOVERS_SCRAP), validate(leftV.scrapLeftoverSchema), invCtrl.scrapLeftover);

// ─── Printing Records ─────────────────────────────────────────────────────────
router.get('/printing-records', requirePermission(PERMISSIONS.PRINTING_VIEW), printCtrl.listPrintingRecords);
router.get('/printing-records/:id', requirePermission(PERMISSIONS.PRINTING_VIEW), printCtrl.getPrintingRecordDetails);
router.post('/printing-records', requirePermission(PERMISSIONS.PRINTING_CREATE), validate(printV.createPrintingJobSchema), printCtrl.createPrintingJob);
router.patch('/printing-records/:id', requirePermission(PERMISSIONS.PRINTING_EDIT), validate(printV.editPrintingJobSchema), printCtrl.editPrintingJob);
router.post('/printing-records/:id/cancel', requirePermission(PERMISSIONS.PRINTING_CANCEL), validate(printV.cancelPrintingJobSchema), printCtrl.cancelPrintingJob);

// ─── Payments & Expenses ──────────────────────────────────────────────────────
router.get('/payments', requirePermission(PERMISSIONS.PAYMENTS_VIEW), printCtrl.listPayments);
router.post('/payments', requirePermission(PERMISSIONS.PAYMENTS_CREATE), validate(adminV.createPaymentSchema), printCtrl.createPayment);
router.patch('/payments/:id', requirePermission(PERMISSIONS.PAYMENTS_VOID), printCtrl.updatePayment);
router.post('/payments/:id/void', requirePermission(PERMISSIONS.PAYMENTS_VOID), validate(adminV.voidPaymentSchema), printCtrl.voidPayment);

router.get('/expenses', requireModule('suppliers_expenses_module'), requirePermission(PERMISSIONS.EXPENSES_VIEW), adminCtrl.listExpenses);
router.post('/expenses', requireModule('suppliers_expenses_module'), requirePermission(PERMISSIONS.EXPENSES_MANAGE), validate(adminV.createExpenseSchema), adminCtrl.createExpense);

// ─── Reports & Exports (v2/v3 module) ─────────────────────────────────────────
router.get('/reports/daily', requireModule('reports_module'), requirePermission(PERMISSIONS.REPORTS_VIEW), printCtrl.getDailyReport);
router.get('/reports/weekly', requireModule('reports_module'), requirePermission(PERMISSIONS.REPORTS_VIEW), printCtrl.getWeeklyReport);
router.get('/reports/monthly', requireModule('reports_module'), requirePermission(PERMISSIONS.REPORTS_VIEW), printCtrl.getMonthlyReport);
router.get('/reports/rolls', requireModule('reports_module'), requirePermission(PERMISSIONS.REPORTS_VIEW), printCtrl.getRollUsageReport);
router.get('/reports/leftovers', requireModule('reports_module'), requirePermission(PERMISSIONS.REPORTS_VIEW), printCtrl.getLeftoverReport);
router.get('/reports/machines', requireModule('reports_module'), requirePermission(PERMISSIONS.REPORTS_VIEW), printCtrl.getMachineReport);
router.get('/exports/:entity', requireModule('reports_module'), requirePermission(PERMISSIONS.REPORTS_EXPORT), printCtrl.exportData);

// ─── Settings & Activity Logs ─────────────────────────────────────────────────
router.get('/settings', requirePermission(PERMISSIONS.SETTINGS_VIEW), adminCtrl.listSettings);
router.put('/settings/:key', requirePermission(PERMISSIONS.SETTINGS_MANAGE), validate(adminV.updateSettingSchema), adminCtrl.upsertSetting);

router.get('/activity-logs', requirePermission(PERMISSIONS.AUDIT_LOGS_VIEW), adminCtrl.listActivityLogs);
// ADMIN-ONLY: Clear activity log history
router.delete('/activity-logs', requirePermission(PERMISSIONS.SETTINGS_MANAGE), adminCtrl.clearActivityLogs);

module.exports = router;
