'use strict';

const { z } = require('zod');

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid identifier format.');
const optionalObjectId = objectId.nullable().optional();

const nonNegNumber = z.coerce.number().finite().min(0, 'Price cannot be negative.');
const posNumber = z.coerce.number().finite().gt(0, 'Please enter valid width and length.');
const unitEnum = z.enum(['feet', 'inches', 'mixed']).default('feet');

module.exports = {
  objectId,
  optionalObjectId,
  nonNegNumber,
  posNumber,
  unitEnum,
};
