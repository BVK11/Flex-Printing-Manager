'use strict';

const mongoose = require('mongoose');
const AppError = require('../../utils/AppError');

/**
 * Foreign-key-style reference existence check (works cleanly inside or outside a MongoDB session).
 */
async function assertRefExists(modelName, id, fieldLabel, session = null) {
  if (id === null || id === undefined) return null;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw AppError.badRequest(`Invalid ${fieldLabel} identifier.`, 'INVALID_REFERENCE');
  }
  const Model = mongoose.model(modelName);
  const query = Model.findById(id).select('_id');
  if (session) query.session(session);
  const exists = await query.lean();
  if (!exists) {
    throw AppError.notFound(`Referenced ${fieldLabel} does not exist.`, 'REFERENCE_NOT_FOUND');
  }
  return exists._id;
}

/**
 * Attach automatic Mongoose pre('save') foreign-key validation to a schema.
 * refs: Array<{ field: string, model: string, label?: string, required?: boolean }>
 */
function attachRefValidation(schema, refs) {
  schema.pre('save', async function validateRefs() {
    const session = typeof this.$session === 'function' ? this.$session() : null;
    for (const ref of refs) {
      const value = this.get(ref.field);
      if (value === null || value === undefined) {
        if (ref.required) {
          throw AppError.badRequest(`${ref.label || ref.field} is required.`, 'REQUIRED_REFERENCE');
        }
        continue;
      }
      if (this.isNew || this.isModified(ref.field)) {
        await assertRefExists(ref.model, value, ref.label || ref.field, session);
      }
    }
  });
}

module.exports = { assertRefExists, attachRefValidation };
