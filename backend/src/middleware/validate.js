'use strict';

const AppError = require('../utils/AppError');

/**
 * Validate req[source] against a Zod schema and replace it with the parsed value.
 */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      return next(
        AppError.badRequest(issues[0]?.message || 'Validation failed.', 'VALIDATION_ERROR', issues)
      );
    }
    req[source] = result.data;
    return next();
  };
}

module.exports = { validate };
