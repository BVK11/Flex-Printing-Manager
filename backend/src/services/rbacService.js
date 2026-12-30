'use strict';

const { Role, Permission, RolePermission, UserPermission, User } = require('../models');

/**
 * Resolve effective permission keys for a user from DB:
 *   effective = role_permissions(user.role_id)
 *               + user_permissions where allowed === true
 *               - user_permissions where allowed === false
 * Always evaluated on the backend against live DB state.
 */
async function resolveUserPermissions(userId, roleId = null) {
  let effectiveRoleId = roleId;
  if (!effectiveRoleId) {
    const user = await User.findById(userId).select('role_id').lean();
    if (!user) return new Set();
    effectiveRoleId = user.role_id;
  }

  const [roleLinks, userOverrides] = await Promise.all([
    RolePermission.find({ role_id: effectiveRoleId }).select('permission_id').lean(),
    UserPermission.find({ user_id: userId }).select('permission_id allowed').lean(),
  ]);

  const permissionIdSet = new Set(roleLinks.map((rl) => String(rl.permission_id)));

  for (const ov of userOverrides) {
    const pid = String(ov.permission_id);
    if (ov.allowed) {
      permissionIdSet.add(pid);
    } else {
      permissionIdSet.delete(pid);
    }
  }

  if (permissionIdSet.size === 0) {
    return new Set();
  }

  const perms = await Permission.find({ _id: { $in: Array.from(permissionIdSet) } })
    .select('permission_key')
    .lean();

  return new Set(perms.map((p) => p.permission_key));
}

async function hasPermission(userId, permissionKey, roleId = null) {
  const perms = await resolveUserPermissions(userId, roleId);
  return perms.has(permissionKey);
}

async function getRoleDetailsWithPermissions(roleId) {
  const role = await Role.findById(roleId).lean();
  if (!role) return null;
  const links = await RolePermission.find({ role_id: roleId }).populate('permission_id').lean();
  return {
    ...role,
    id: String(role._id),
    permissions: links.filter((l) => l.permission_id).map((l) => l.permission_id.permission_key),
  };
}

module.exports = {
  resolveUserPermissions,
  hasPermission,
  getRoleDetailsWithPermissions,
};
