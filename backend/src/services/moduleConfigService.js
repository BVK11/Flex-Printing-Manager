'use strict';

const { ShopSetting } = require('../models');
const {
  DEFAULT_MODULE_CONFIG,
  MODULE_LABELS,
  DEFAULT_ORDER_FIELDS_CONFIG,
} = require('../config/constants');
const { logActivity } = require('./auditService');

let cachedModuleConfig = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5000;

function invalidateModuleConfigCache() {
  cachedModuleConfig = null;
  cachedAt = 0;
}

async function getModuleConfig({ bypassCache = false } = {}) {
  const now = Date.now();
  if (!bypassCache && cachedModuleConfig && now - cachedAt < CACHE_TTL_MS) {
    return cachedModuleConfig;
  }

  const doc = await ShopSetting.findOne({ setting_key: 'module_config' }).lean();
  const merged = {
    ...DEFAULT_MODULE_CONFIG,
    ...(doc && doc.setting_value && typeof doc.setting_value === 'object' ? doc.setting_value : {}),
  };

  cachedModuleConfig = merged;
  cachedAt = now;
  return merged;
}

async function updateModuleConfig({ updates, userId, ipAddress = null }) {
  const current = await getModuleConfig({ bypassCache: true });
  const allowedKeys = Object.keys(DEFAULT_MODULE_CONFIG);
  const next = { ...current };

  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      if (key === 'reference_rate_per_sqft') {
        const rate = Number(updates[key]);
        next[key] = Number.isFinite(rate) && rate >= 0 ? rate : current[key];
      } else {
        next[key] = Boolean(updates[key]);
      }
    }
  }

  await ShopSetting.findOneAndUpdate(
    { setting_key: 'module_config' },
    {
      $set: {
        setting_value: next,
        description: 'Versioned feature flags controlling which modules are visible/enabled.',
        updated_by: userId,
      },
    },
    { upsert: true, new: true }
  );

  invalidateModuleConfigCache();

  await logActivity({
    userId,
    action: 'MODULE_CONFIG_UPDATED',
    entityType: 'shop_setting',
    entityId: 'module_config',
    oldValues: current,
    newValues: next,
    ipAddress,
  });

  return next;
}

async function getOrderFieldsConfig() {
  const doc = await ShopSetting.findOne({ setting_key: 'order_fields_config' }).lean();
  if (doc && Array.isArray(doc.setting_value) && doc.setting_value.length > 0) {
    const existing = doc.setting_value.map((f) => {
      const def = DEFAULT_ORDER_FIELDS_CONFIG.find((d) => d.key === f.key);
      return {
        ...(def || {}),
        ...f,
        type: f.type || def?.type || 'text',
        options: Array.isArray(f.options)
          ? f.options
          : Array.isArray(def?.options)
          ? def.options
          : undefined,
      };
    });
    // Automatically append any newly introduced default field (like roll_type) without overwriting Admin settings
    const keys = new Set(existing.map((f) => f.key));
    for (const def of DEFAULT_ORDER_FIELDS_CONFIG) {
      if (!keys.has(def.key)) {
        existing.push({ ...def, order: existing.length + 1 });
      }
    }
    return existing.sort((a, b) => (a.order || 0) - (b.order || 0));
  }
  return [...DEFAULT_ORDER_FIELDS_CONFIG];
}

async function updateOrderFieldsConfig({ fields, userId, ipAddress = null }) {
  const old = await getOrderFieldsConfig();
  const normalized = fields
    .map((f, idx) => {
      const cleanOptions = Array.isArray(f.options)
        ? f.options.map((o) => String(o).trim()).filter(Boolean)
        : typeof f.options === 'string'
        ? f.options.split(',').map((o) => o.trim()).filter(Boolean)
        : undefined;
      return {
        key: String(f.key).trim().replace(/[^a-zA-Z0-9_]/g, '_'),
        label: String(f.label).trim() || String(f.key).trim(),
        type: ['text', 'number', 'date', 'tel', 'select'].includes(f.type) ? f.type : 'text',
        ...(cleanOptions !== undefined ? { options: cleanOptions } : {}),
        ...(f.placeholder !== undefined ? { placeholder: String(f.placeholder).trim() } : {}),
        required: Boolean(f.required),
        visible: Boolean(f.visible),
        show_in_form: f.show_in_form !== undefined ? Boolean(f.show_in_form) : true,
        is_custom: Boolean(f.is_custom),
        order: Number.isFinite(Number(f.order)) ? Number(f.order) : idx + 1,
      };
    })
    .filter((f) => f.key.length > 0)
    .sort((a, b) => a.order - b.order);

  await ShopSetting.findOneAndUpdate(
    { setting_key: 'order_fields_config' },
    {
      $set: {
        setting_value: normalized,
        description: 'Admin-configurable visibility, labels, and column order for Simple Orders.',
        updated_by: userId,
      },
    },
    { upsert: true, new: true }
  );

  await logActivity({
    userId,
    action: 'ORDER_FIELDS_UPDATED',
    entityType: 'shop_setting',
    entityId: 'order_fields_config',
    oldValues: old,
    newValues: normalized,
    ipAddress,
  });

  return normalized;
}

module.exports = {
  MODULE_LABELS,
  invalidateModuleConfigCache,
  getModuleConfig,
  updateModuleConfig,
  getOrderFieldsConfig,
  updateOrderFieldsConfig,
};
