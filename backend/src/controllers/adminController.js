'use strict';

const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const {
  User,
  Role,
  Permission,
  RolePermission,
  UserPermission,
  QualityCategory,
  FlexMaterialType,
  Machine,
  MachineMaterialType,
  MachineEmployee,
  Supplier,
  Customer,
  PricingRule,
  Expense,
  ShopSetting,
  ActivityLog,
  PrintingRecord,
  Payment,
} = require('../models');
const { ACCOUNT_STATUS, PRINTING_STATUS } = require('../config/constants');
const { toDecimal, toInches128, toMoney128 } = require('../utils/decimal');
const { toInches, buildDimensionView } = require('../utils/units');
const { nextMachineCode, nextCustomerCode, nextExpenseCode } = require('../utils/codeGenerator');
const { parsePagination, buildPaginatedResult } = require('../utils/pagination');
const { withTransaction } = require('../utils/transaction');
const { logActivity } = require('../services/auditService');
const { resolveUserPermissions, getRoleDetailsWithPermissions } = require('../services/rbacService');
const authService = require('../services/authService');

// ─── USERS ────────────────────────────────────────────────────────────────────

const listUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.account_status) filter.account_status = req.query.account_status;
  if (req.query.role_id) filter.role_id = req.query.role_id;

  const [users, total] = await Promise.all([
    User.find(filter).populate('role_id', 'role_name').sort({ created_at: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  const items = await Promise.all(
    users.map(async (u) => {
      const perms = await resolveUserPermissions(u._id, u.role_id?._id || u.role_id);
      return authService.sanitizeUser(
        { ...u, role_id: u.role_id?._id || u.role_id },
        u.role_id?.role_name || 'Unknown',
        perms
      );
    })
  );

  res.status(200).json({ success: true, data: buildPaginatedResult(items, total, page, limit) });
});

const createUser = asyncHandler(async (req, res) => {
  const passwordHash = await authService.hashPassword(req.body.password);
  const role = await Role.findById(req.body.role_id).lean();
  if (!role) throw AppError.notFound('Role not found.', 'ROLE_NOT_FOUND');

  const user = await User.create({
    full_name: req.body.full_name,
    phone: req.body.phone || '',
    email: req.body.email.toLowerCase(),
    username: req.body.username ? req.body.username.toLowerCase() : undefined,
    password_hash: passwordHash,
    role_id: role._id,
    account_status: req.body.account_status || ACCOUNT_STATUS.ACTIVE,
  });

  const perms = await resolveUserPermissions(user._id, role._id);
  const safeUser = authService.sanitizeUser(user, role.role_name, perms);

  await logActivity({
    userId: req.user.id,
    action: 'EMPLOYEE_ADDED',
    entityType: 'user',
    entityId: user._id,
    newValues: safeUser,
    ipAddress: req.ip,
  });

  res.status(201).json({ success: true, data: safeUser });
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+refresh_tokens');
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');

  const oldValues = {
    full_name: user.full_name,
    phone: user.phone,
    role_id: String(user.role_id),
    account_status: user.account_status,
  };

  if (req.body.full_name !== undefined) user.full_name = req.body.full_name;
  if (req.body.username !== undefined) user.username = req.body.username.toLowerCase();
  if (req.body.phone !== undefined) user.phone = req.body.phone;
  if (req.body.role_id !== undefined) user.role_id = req.body.role_id;
  if (req.body.account_status !== undefined) {
    user.account_status = req.body.account_status;
    if (req.body.account_status === ACCOUNT_STATUS.INACTIVE) {
      user.refresh_tokens = []; // Immediately revoke sessions when deactivated
    }
  }
  await user.save();

  const role = await Role.findById(user.role_id).lean();
  const perms = await resolveUserPermissions(user._id, user.role_id);
  const safeUser = authService.sanitizeUser(user, role?.role_name || 'Unknown', perms);

  await logActivity({
    userId: req.user.id,
    action:
      oldValues.account_status !== user.account_status && user.account_status === ACCOUNT_STATUS.INACTIVE
        ? 'EMPLOYEE_DEACTIVATED'
        : 'EMPLOYEE_UPDATED',
    entityType: 'user',
    entityId: user._id,
    oldValues,
    newValues: {
      full_name: user.full_name,
      phone: user.phone,
      role_id: String(user.role_id),
      account_status: user.account_status,
    },
    reason: req.body.reason || null,
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, data: safeUser });
});

const adminResetPassword = asyncHandler(async (req, res) => {
  const result = await authService.adminResetUserPassword({
    targetUserId: req.params.id,
    newPassword: req.body.new_password,
    adminUserId: req.user.id,
    reason: req.body.reason,
  });
  res.status(200).json({ success: true, data: result });
});

const setUserPermissions = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).lean();
  if (!user) throw AppError.notFound('User not found.', 'USER_NOT_FOUND');

  const keys = req.body.overrides.map((o) => o.permission_key);
  const permDocs = await Permission.find({ permission_key: { $in: keys } }).lean();
  const permMap = new Map(permDocs.map((p) => [p.permission_key, p._id]));

  const unknown = keys.filter((k) => !permMap.has(k));
  if (unknown.length > 0) {
    throw AppError.badRequest(`Unknown permission keys: ${unknown.join(', ')}`, 'UNKNOWN_PERMISSION');
  }

  const oldPerms = Array.from(await resolveUserPermissions(user._id, user.role_id));

  await withTransaction(async (session) => {
    for (const ov of req.body.overrides) {
      await UserPermission.findOneAndUpdate(
        { user_id: user._id, permission_id: permMap.get(ov.permission_key) },
        { $set: { allowed: ov.allowed } },
        { upsert: true, new: true, session }
      );
    }
  });

  const newPerms = Array.from(await resolveUserPermissions(user._id, user.role_id));

  await logActivity({
    userId: req.user.id,
    action: 'PERMISSION_CHANGED',
    entityType: 'user_permission',
    entityId: user._id,
    oldValues: { permissions: oldPerms },
    newValues: { permissions: newPerms, overrides: req.body.overrides },
    reason: req.body.reason || null,
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, data: { user_id: String(user._id), effective_permissions: newPerms } });
});

// ─── ROLES & PERMISSIONS ──────────────────────────────────────────────────────

const listPermissions = asyncHandler(async (_req, res) => {
  const items = await Permission.find().sort({ module: 1, permission_key: 1 }).lean();
  res.status(200).json({ success: true, data: items });
});

const listRoleOptions = asyncHandler(async (_req, res) => {
  const roles = await Role.find().select('role_name description').sort({ role_name: 1 }).lean();
  res.status(200).json({
    success: true,
    data: roles.map((r) => ({ id: String(r._id), role_name: r.role_name, description: r.description })),
  });
});

const listRoles = asyncHandler(async (_req, res) => {
  const roles = await Role.find().sort({ role_name: 1 }).lean();
  const items = await Promise.all(roles.map((r) => getRoleDetailsWithPermissions(r._id)));
  res.status(200).json({ success: true, data: items });
});

const createRole = asyncHandler(async (req, res) => {
  const permDocs = await Permission.find({ permission_key: { $in: req.body.permission_keys || [] } }).lean();
  const role = await withTransaction(async (session) => {
    const [created] = await Role.create(
      [{ role_name: req.body.role_name, description: req.body.description || '' }],
      { session }
    );
    if (permDocs.length > 0) {
      await RolePermission.insertMany(
        permDocs.map((p) => ({ role_id: created._id, permission_id: p._id })),
        { session }
      );
    }
    return created;
  });

  const details = await getRoleDetailsWithPermissions(role._id);
  await logActivity({
    userId: req.user.id,
    action: 'ROLE_CREATED',
    entityType: 'role',
    entityId: role._id,
    newValues: details,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: details });
});

const updateRole = asyncHandler(async (req, res) => {
  const oldDetails = await getRoleDetailsWithPermissions(req.params.id);
  if (!oldDetails) throw AppError.notFound('Role not found.', 'ROLE_NOT_FOUND');

  await withTransaction(async (session) => {
    const role = await Role.findById(req.params.id).session(session);
    if (req.body.role_name !== undefined) role.role_name = req.body.role_name;
    if (req.body.description !== undefined) role.description = req.body.description;
    await role.save({ session });

    if (Array.isArray(req.body.permission_keys)) {
      const permDocs = await Permission.find({ permission_key: { $in: req.body.permission_keys } })
        .session(session)
        .lean();
      await RolePermission.deleteMany({ role_id: role._id }, { session });
      if (permDocs.length > 0) {
        await RolePermission.insertMany(
          permDocs.map((p) => ({ role_id: role._id, permission_id: p._id })),
          { session }
        );
      }
    }
  });

  const newDetails = await getRoleDetailsWithPermissions(req.params.id);
  await logActivity({
    userId: req.user.id,
    action: 'PERMISSION_CHANGED',
    entityType: 'role',
    entityId: req.params.id,
    oldValues: oldDetails,
    newValues: newDetails,
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, data: newDetails });
});

// ─── QUALITY CATEGORIES & MATERIAL TYPES ──────────────────────────────────────

const listQualities = asyncHandler(async (req, res) => {
  const filter = req.query.active === 'true' ? { active: true } : {};
  const items = await QualityCategory.find(filter).sort({ name: 1 }).lean();
  res.status(200).json({ success: true, data: items });
});

const createQuality = asyncHandler(async (req, res) => {
  const item = await QualityCategory.create(req.body);
  await logActivity({
    userId: req.user.id,
    action: 'QUALITY_CREATED',
    entityType: 'quality_category',
    entityId: item._id,
    newValues: item.toJSON(),
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: item });
});

const updateQuality = asyncHandler(async (req, res) => {
  const item = await QualityCategory.findById(req.params.id);
  if (!item) throw AppError.notFound('Quality category not found.', 'QUALITY_NOT_FOUND');
  const old = item.toJSON();
  Object.assign(item, req.body);
  await item.save();
  await logActivity({
    userId: req.user.id,
    action: 'QUALITY_UPDATED',
    entityType: 'quality_category',
    entityId: item._id,
    oldValues: old,
    newValues: item.toJSON(),
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: item });
});

const listMaterials = asyncHandler(async (req, res) => {
  const filter = req.query.active === 'true' ? { active: true } : {};
  const items = await FlexMaterialType.find(filter)
    .populate('quality_category_id', 'name description active')
    .sort({ name: 1 })
    .lean();
  res.status(200).json({ success: true, data: items });
});

const createMaterial = asyncHandler(async (req, res) => {
  const item = await FlexMaterialType.create(req.body);
  await logActivity({
    userId: req.user.id,
    action: 'MATERIAL_CREATED',
    entityType: 'flex_material_type',
    entityId: item._id,
    newValues: item.toJSON(),
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: item });
});

const updateMaterial = asyncHandler(async (req, res) => {
  const item = await FlexMaterialType.findById(req.params.id);
  if (!item) throw AppError.notFound('Material type not found.', 'MATERIAL_NOT_FOUND');
  const old = item.toJSON();
  Object.assign(item, req.body);
  await item.save();
  await logActivity({
    userId: req.user.id,
    action: 'MATERIAL_UPDATED',
    entityType: 'flex_material_type',
    entityId: item._id,
    oldValues: old,
    newValues: item.toJSON(),
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: item });
});

// ─── MACHINES ─────────────────────────────────────────────────────────────────

async function enrichMachine(m) {
  const [matLinks, empLinks] = await Promise.all([
    MachineMaterialType.find({ machine_id: m._id }).populate('material_type_id', 'name active').lean(),
    MachineEmployee.find({ machine_id: m._id }).populate('user_id', 'full_name email account_status').lean(),
  ]);
  const maxW = toDecimal(m.maximum_roll_width_in);
  return {
    ...m,
    id: String(m._id),
    maximum_roll_width_in: Number(maxW.toFixed(4)),
    margin_in: Number(toDecimal(m.margin_in || 0).toFixed(4)),
    max_width_display: buildDimensionView(maxW, m.max_width_display_unit || 'feet'),
    supported_material_types: matLinks.filter((l) => l.material_type_id).map((l) => l.material_type_id),
    assigned_employees: empLinks.filter((l) => l.user_id).map((l) => l.user_id),
  };
}

const listMachines = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  const machines = await Machine.find(filter).sort({ machine_code: 1 }).lean();
  const enriched = await Promise.all(machines.map(enrichMachine));
  res.status(200).json({ success: true, data: enriched });
});

const getMachine = asyncHandler(async (req, res) => {
  const m = await Machine.findById(req.params.id).lean();
  if (!m) throw AppError.notFound('Machine not found.', 'MACHINE_NOT_FOUND');
  res.status(200).json({ success: true, data: await enrichMachine(m) });
});

const createMachine = asyncHandler(async (req, res) => {
  const machineCode = await nextMachineCode();
  const maxWidthIn =
    req.body.maximum_roll_width_in !== undefined
      ? toInches({ value: req.body.maximum_roll_width_in, unit: 'inches' })
      : toInches({ value: req.body.maximum_roll_width, unit: req.body.measurement_unit || 'feet' });

  const machine = await withTransaction(async (session) => {
    const [created] = await Machine.create(
      [
        {
          machine_code: machineCode,
          machine_name: req.body.machine_name,
          model: req.body.model || '',
          maximum_roll_width_in: toInches128(maxWidthIn),
          max_width_display_unit: req.body.measurement_unit || 'feet',
          allow_rotation: req.body.allow_rotation !== undefined ? req.body.allow_rotation : true,
          margin_in: toInches128(req.body.margin_in || 0),
          status: req.body.status || 'Active',
          notes: req.body.notes || '',
        },
      ],
      { session }
    );

    if (req.body.supported_material_type_ids?.length) {
      await MachineMaterialType.insertMany(
        req.body.supported_material_type_ids.map((mid) => ({
          machine_id: created._id,
          material_type_id: mid,
        })),
        { session }
      );
    }
    if (req.body.assigned_employee_ids?.length) {
      await MachineEmployee.insertMany(
        req.body.assigned_employee_ids.map((uid) => ({
          machine_id: created._id,
          user_id: uid,
        })),
        { session }
      );
    }
    return created;
  });

  const enriched = await enrichMachine(machine.toObject());
  await logActivity({
    userId: req.user.id,
    action: 'MACHINE_ADDED',
    entityType: 'machine',
    entityId: machine._id,
    newValues: enriched,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: enriched });
});

const updateMachine = asyncHandler(async (req, res) => {
  const existing = await Machine.findById(req.params.id).lean();
  if (!existing) throw AppError.notFound('Machine not found.', 'MACHINE_NOT_FOUND');
  const oldEnriched = await enrichMachine(existing);

  await withTransaction(async (session) => {
    const machine = await Machine.findById(req.params.id).session(session);
    if (req.body.machine_name !== undefined) machine.machine_name = req.body.machine_name;
    if (req.body.model !== undefined) machine.model = req.body.model;
    if (req.body.maximum_roll_width_in !== undefined) {
      machine.maximum_roll_width_in = toInches128(toInches({ value: req.body.maximum_roll_width_in, unit: 'inches' }));
    } else if (req.body.maximum_roll_width !== undefined) {
      machine.maximum_roll_width_in = toInches128(
        toInches({ value: req.body.maximum_roll_width, unit: req.body.measurement_unit || machine.max_width_display_unit })
      );
    }
    if (req.body.measurement_unit !== undefined) machine.max_width_display_unit = req.body.measurement_unit;
    if (req.body.allow_rotation !== undefined) machine.allow_rotation = req.body.allow_rotation;
    if (req.body.margin_in !== undefined) machine.margin_in = toInches128(req.body.margin_in);
    if (req.body.status !== undefined) machine.status = req.body.status;
    if (req.body.notes !== undefined) machine.notes = req.body.notes;
    await machine.save({ session });

    if (Array.isArray(req.body.supported_material_type_ids)) {
      await MachineMaterialType.deleteMany({ machine_id: machine._id }, { session });
      if (req.body.supported_material_type_ids.length) {
        await MachineMaterialType.insertMany(
          req.body.supported_material_type_ids.map((mid) => ({
            machine_id: machine._id,
            material_type_id: mid,
          })),
          { session }
        );
      }
    }
    if (Array.isArray(req.body.assigned_employee_ids)) {
      await MachineEmployee.deleteMany({ machine_id: machine._id }, { session });
      if (req.body.assigned_employee_ids.length) {
        await MachineEmployee.insertMany(
          req.body.assigned_employee_ids.map((uid) => ({
            machine_id: machine._id,
            user_id: uid,
          })),
          { session }
        );
      }
    }
  });

  const updated = await enrichMachine(await Machine.findById(req.params.id).lean());
  await logActivity({
    userId: req.user.id,
    action: 'MACHINE_EDITED',
    entityType: 'machine',
    entityId: req.params.id,
    oldValues: oldEnriched,
    newValues: updated,
    ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: updated });
});

// ─── PRICING RULES ────────────────────────────────────────────────────────────

const listPricingRules = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.material_type_id) filter.material_type_id = req.query.material_type_id;
  if (req.query.quality_category_id) filter.quality_category_id = req.query.quality_category_id;
  if (req.query.pricing_method) filter.pricing_method = req.query.pricing_method;
  if (req.query.active !== undefined) filter.active = req.query.active === 'true';

  const items = await PricingRule.find(filter)
    .populate('material_type_id', 'name')
    .populate('quality_category_id', 'name')
    .populate('machine_id', 'machine_code machine_name')
    .sort({ effective_from: -1, created_at: -1 })
    .lean();

  res.status(200).json({
    success: true,
    data: items.map((r) => ({ ...r, id: String(r._id), rate: Number(toDecimal(r.rate).toFixed(2)) })),
  });
});

const createPricingRule = asyncHandler(async (req, res) => {
  const rule = await PricingRule.create({
    ...req.body,
    rate: toMoney128(req.body.rate),
    effective_from: req.body.effective_from ? new Date(req.body.effective_from) : new Date(),
    effective_to: req.body.effective_to ? new Date(req.body.effective_to) : null,
    created_by: req.user.id,
  });

  await logActivity({
    userId: req.user.id,
    action: 'PRICING_CHANGED',
    entityType: 'pricing_rule',
    entityId: rule._id,
    newValues: rule.toJSON(),
    ipAddress: req.ip,
  });

  res.status(201).json({ success: true, data: rule });
});

const updatePricingRule = asyncHandler(async (req, res) => {
  const rule = await PricingRule.findById(req.params.id);
  if (!rule) throw AppError.notFound('Pricing rule not found.', 'PRICING_RULE_NOT_FOUND');
  const old = rule.toJSON();

  if (req.body.rate !== undefined) rule.rate = toMoney128(req.body.rate);
  if (req.body.effective_from !== undefined) rule.effective_from = new Date(req.body.effective_from);
  if (req.body.effective_to !== undefined) {
    rule.effective_to = req.body.effective_to ? new Date(req.body.effective_to) : null;
  }
  if (req.body.active !== undefined) rule.active = req.body.active;
  if (req.body.description !== undefined) rule.description = req.body.description;
  await rule.save();

  await logActivity({
    userId: req.user.id,
    action: 'PRICING_CHANGED',
    entityType: 'pricing_rule',
    entityId: rule._id,
    oldValues: old,
    newValues: rule.toJSON(),
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, data: rule });
});

// ─── CUSTOMERS ────────────────────────────────────────────────────────────────

const listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.search) {
    const escaped = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ customer_name: rx }, { phone: rx }, { customer_code: rx }];
  }

  const sortBy = req.query.sort_by || 'created_at';
  const sortOrder = String(req.query.sort_order || 'desc').toLowerCase() === 'asc' ? 1 : -1;

  const customers = await Customer.find(filter).lean();

  const enriched = await Promise.all(
    customers.map(async (c) => {
      const jobs = await PrintingRecord.find({
        customer_id: c._id,
        status: { $ne: PRINTING_STATUS.CANCELLED },
      })
        .select('total_amount amount_paid pending_amount')
        .lean();
      const totalBilled = jobs.reduce((s, j) => s.plus(toDecimal(j.total_amount)), toDecimal(0));
      const totalPaid = jobs.reduce((s, j) => s.plus(toDecimal(j.amount_paid)), toDecimal(0));
      const pending = jobs.reduce((s, j) => s.plus(toDecimal(j.pending_amount)), toDecimal(0));
      return {
        ...c,
        id: String(c._id),
        total_jobs: jobs.length,
        total_billed_amount: Number(totalBilled.toFixed(2)),
        total_paid_amount: Number(totalPaid.toFixed(2)),
        pending_amount: Number(pending.toFixed(2)),
      };
    })
  );

  // Supports Top-to-Bottom (desc) and Bottom-to-Top (asc) on ID, Date, Name, Phone, Jobs, Billed, Paid, Pending
  enriched.sort((a, b) => {
    const numericFields = new Set(['total_jobs', 'total_billed_amount', 'total_paid_amount', 'pending_amount']);
    if (numericFields.has(sortBy)) {
      return ((a[sortBy] || 0) - (b[sortBy] || 0)) * sortOrder;
    }
    if (sortBy === 'created_at' || sortBy === 'updated_at') {
      return (new Date(a[sortBy] || 0).getTime() - new Date(b[sortBy] || 0).getTime()) * sortOrder;
    }
    const av = String(a[sortBy] || '').toLowerCase();
    const bv = String(b[sortBy] || '').toLowerCase();
    return av.localeCompare(bv, undefined, { numeric: true }) * sortOrder;
  });

  const total = enriched.length;
  const paged = enriched.slice(skip, skip + limit);

  res.status(200).json({ success: true, data: buildPaginatedResult(paged, total, page, limit) });
});

const createCustomer = asyncHandler(async (req, res) => {
  const customerCode = await nextCustomerCode();
  const customer = await Customer.create({ ...req.body, customer_code: customerCode });
  await logActivity({
    userId: req.user.id,
    action: 'CUSTOMER_ADDED',
    entityType: 'customer',
    entityId: customer._id,
    newValues: customer.toJSON(),
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: customer });
});

const updateCustomer = asyncHandler(async (req, res) => {
  const customer = await Customer.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!customer) throw AppError.notFound('Customer not found.', 'CUSTOMER_NOT_FOUND');
  res.status(200).json({ success: true, data: customer });
});

// ADMIN-ONLY: Delete a customer (and optionally all their orders + payments)
const deleteCustomer = asyncHandler(async (req, res) => {
  const deleteOrders = String(req.query.delete_orders || req.body?.delete_orders || 'false') === 'true';
  const result = await withTransaction(async (session) => {
    const customer = await Customer.findById(req.params.id).session(session);
    if (!customer) throw AppError.notFound('Customer not found.', 'CUSTOMER_NOT_FOUND');

    let deletedOrdersCount = 0;
    let deletedPaymentsCount = 0;
    if (deleteOrders) {
      const orders = await PrintingRecord.find({ customer_id: customer._id }).select('_id').session(session).lean();
      const orderIds = orders.map((o) => o._id);
      if (orderIds.length > 0) {
        const payDel = await Payment.deleteMany({ printing_record_id: { $in: orderIds } }, { session });
        const ordDel = await PrintingRecord.deleteMany({ _id: { $in: orderIds } }, { session });
        deletedPaymentsCount = payDel.deletedCount || 0;
        deletedOrdersCount = ordDel.deletedCount || 0;
      }
    } else {
      await PrintingRecord.updateMany(
        { customer_id: customer._id },
        { $set: { customer_id: null } },
        { session }
      );
    }

    await Customer.deleteOne({ _id: customer._id }, { session });

    await logActivity(
      {
        userId: req.user.id,
        action: 'CUSTOMER_DELETED_BY_ADMIN',
        entityType: 'customer',
        entityId: customer._id,
        oldValues: { customer_code: customer.customer_code, customer_name: customer.customer_name, phone: customer.phone },
        newValues: { deleted_orders: deletedOrdersCount, deleted_payments: deletedPaymentsCount },
        reason: req.body?.reason || req.query?.reason || 'Deleted by admin',
        ipAddress: req.ip,
      },
      session
    );

    return { deleted_customer: customer.customer_name, deleted_orders: deletedOrdersCount, deleted_payments: deletedPaymentsCount };
  });

  res.status(200).json({ success: true, data: result });
});

// ADMIN-ONLY: Clear activity log history (all or before a specified date)
const clearActivityLogs = asyncHandler(async (req, res) => {
  const filter = {};
  const beforeDate = req.query.before_date || req.body?.before_date;
  if (beforeDate) {
    const dt = new Date(beforeDate);
    if (!Number.isNaN(dt.getTime())) {
      filter.created_at = { $lte: dt };
    }
  }
  const del = await ActivityLog.deleteMany(filter);
  res.status(200).json({
    success: true,
    data: { deleted_count: del.deletedCount || 0 },
  });
});

// ─── SUPPLIERS ────────────────────────────────────────────────────────────────

const listSuppliers = asyncHandler(async (_req, res) => {
  const items = await Supplier.find().sort({ supplier_name: 1 }).lean();
  res.status(200).json({ success: true, data: items });
});

const createSupplier = asyncHandler(async (req, res) => {
  const item = await Supplier.create(req.body);
  res.status(201).json({ success: true, data: item });
});

const updateSupplier = asyncHandler(async (req, res) => {
  const item = await Supplier.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!item) throw AppError.notFound('Supplier not found.', 'SUPPLIER_NOT_FOUND');
  res.status(200).json({ success: true, data: item });
});

// ─── EXPENSES ─────────────────────────────────────────────────────────────────

const listExpenses = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.category) filter.category = req.query.category;
  if (req.query.from_date || req.query.to_date) {
    filter.expense_date = {};
    if (req.query.from_date) filter.expense_date.$gte = new Date(req.query.from_date);
    if (req.query.to_date) filter.expense_date.$lte = new Date(req.query.to_date);
  }
  const [items, total] = await Promise.all([
    Expense.find(filter)
      .populate('supplier_id', 'supplier_name')
      .populate('related_roll_id', 'roll_code')
      .sort({ expense_date: -1, created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter),
  ]);
  res.status(200).json({
    success: true,
    data: buildPaginatedResult(
      items.map((e) => ({ ...e, id: String(e._id), amount: Number(toDecimal(e.amount).toFixed(2)) })),
      total,
      page,
      limit
    ),
  });
});

const createExpense = asyncHandler(async (req, res) => {
  const expenseCode = await nextExpenseCode();
  const expense = await Expense.create({
    ...req.body,
    expense_code: expenseCode,
    expense_date: req.body.expense_date ? new Date(req.body.expense_date) : new Date(),
    amount: toMoney128(req.body.amount),
    created_by: req.user.id,
  });

  await logActivity({
    userId: req.user.id,
    action: 'EXPENSE_RECORDED',
    entityType: 'expense',
    entityId: expense._id,
    newValues: expense.toJSON(),
    ipAddress: req.ip,
  });

  res.status(201).json({ success: true, data: expense });
});

// ─── SETTINGS ─────────────────────────────────────────────────────────────────

const listSettings = asyncHandler(async (_req, res) => {
  const items = await ShopSetting.find().sort({ setting_key: 1 }).lean();
  res.status(200).json({ success: true, data: items });
});

const upsertSetting = asyncHandler(async (req, res) => {
  const key = req.params.key;
  const existing = await ShopSetting.findOne({ setting_key: key }).lean();
  const updated = await ShopSetting.findOneAndUpdate(
    { setting_key: key },
    {
      $set: {
        setting_value: req.body.setting_value,
        ...(req.body.description !== undefined ? { description: req.body.description } : {}),
        updated_by: req.user.id,
      },
    },
    { upsert: true, new: true }
  );

  await logActivity({
    userId: req.user.id,
    action: 'SETTING_UPDATED',
    entityType: 'shop_setting',
    entityId: key,
    oldValues: existing ? existing.setting_value : null,
    newValues: req.body.setting_value,
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, data: updated });
});

// ─── ACTIVITY LOGS ────────────────────────────────────────────────────────────

const listActivityLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};
  if (req.query.user_id) filter.user_id = req.query.user_id;
  if (req.query.action) filter.action = req.query.action;
  if (req.query.entity_type) filter.entity_type = req.query.entity_type;
  if (req.query.entity_id) filter.entity_id = req.query.entity_id;
  if (req.query.from_date || req.query.to_date) {
    filter.created_at = {};
    if (req.query.from_date) filter.created_at.$gte = new Date(req.query.from_date);
    if (req.query.to_date) filter.created_at.$lte = new Date(req.query.to_date);
  }

  const [items, total] = await Promise.all([
    ActivityLog.find(filter)
      .populate('user_id', 'full_name email')
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);

  res.status(200).json({ success: true, data: buildPaginatedResult(items, total, page, limit) });
});

module.exports = {
  listUsers,
  createUser,
  updateUser,
  adminResetPassword,
  setUserPermissions,
  listPermissions,
  listRoleOptions,
  listRoles,
  createRole,
  updateRole,
  listQualities,
  createQuality,
  updateQuality,
  listMaterials,
  createMaterial,
  updateMaterial,
  listMachines,
  getMachine,
  createMachine,
  updateMachine,
  listPricingRules,
  createPricingRule,
  updatePricingRule,
  listCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  listSuppliers,
  createSupplier,
  updateSupplier,
  listExpenses,
  createExpense,
  listSettings,
  upsertSetting,
  listActivityLogs,
  clearActivityLogs,
};
