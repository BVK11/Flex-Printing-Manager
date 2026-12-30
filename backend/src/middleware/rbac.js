'use strict';

const { PRD_MESSAGES } = require('../config/constants');
const AppError = require('../utils/AppError');

/**
 * Require ALL listed permissions to be present in req.user.permissions.
 */
function requirePermission(...requiredKeys) {
  return (req, _res, next) => {
    if (!req.user || !req.user.permissions) {
      return next(AppError.unauthorized(PRD_MESSAGES.UNAUTHORIZED, 'UNAUTHORIZED'));
    }
    const missing = requiredKeys.filter((k) => !req.user.permissions.has(k));
    if (missing.length > 0) {
      return next(
        AppError.forbidden(PRD_MESSAGES.FORBIDDEN, 'FORBIDDEN', {
          missing_permissions: missing,
        })
      );
    }
    return next();
  };
}

/**
 * Require AT LEAST ONE of the listed permissions.
 */
function requireAnyPermission(...keys) {
  return (req, _res, next) => {
    if (!req.user || !req.user.permissions) {
      return next(AppError.unauthorized(PRD_MESSAGES.UNAUTHORIZED, 'UNAUTHORIZED'));
    }
    const allowed = keys.some((k) => req.user.permissions.has(k));
    if (!allowed) {
      return next(
        AppError.forbidden(PRD_MESSAGES.FORBIDDEN, 'FORBIDDEN', {
          required_any_permissions: keys,
        })
      );
    }
    return next();
  };
}

module.exports = { requirePermission, requireAnyPermission };
