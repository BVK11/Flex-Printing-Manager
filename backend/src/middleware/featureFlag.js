'use strict';

const AppError = require('../utils/AppError');
const { getModuleConfig, MODULE_LABELS } = require('../services/moduleConfigService');

/**
 * Backend enforcement middleware for Admin-toggled feature flags / modules.
 * When a v2/v3 module is OFF, returns HTTP 403 with a clear message while keeping
 * all historical MongoDB data untouched.
 */
function requireModule(flagKey) {
  return async (_req, _res, next) => {
    try {
      const config = await getModuleConfig();
      if (!config[flagKey]) {
        const label = MODULE_LABELS[flagKey] || flagKey;
        return next(
          AppError.forbidden(
            `"${label}" is currently turned OFF for this workspace. An administrator can enable it under Modules & Features.`,
            'MODULE_DISABLED',
            { module: flagKey, label }
          )
        );
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = { requireModule };
