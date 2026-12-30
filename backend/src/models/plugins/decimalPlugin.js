'use strict';

const { decimal128Getter } = require('../../utils/decimal');

/**
 * Schema plugin that transforms Decimal128 fields to clean JS numbers in toJSON/toObject
 * while keeping exact Decimal128 storage in MongoDB for decimal-safe math and comparisons.
 */
function decimalTransformPlugin(schema) {
  const moneyKeys = new Set([
    'purchase_price',
    'rate',
    'rate_snapshot',
    'total_amount',
    'amount_paid',
    'pending_amount',
    'amount',
  ]);

  const convert = (obj) => {
    if (!obj || typeof obj !== 'object') return obj;
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val && typeof val === 'object' && val._bsontype === 'Decimal128') {
        obj[key] = decimal128Getter(val, moneyKeys.has(key) ? 2 : 4);
      } else if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i += 1) {
          if (val[i] && typeof val[i] === 'object' && val[i]._bsontype === 'Decimal128') {
            val[i] = decimal128Getter(val[i], 4);
          } else if (val[i] && typeof val[i] === 'object' && !(val[i] instanceof Date)) {
            convert(val[i]);
          }
        }
      } else if (
        val &&
        typeof val === 'object' &&
        !(val instanceof Date) &&
        val._bsontype !== 'ObjectId'
      ) {
        convert(val);
      }
    }
    return obj;
  };

  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => {
      ret.id = ret._id ? String(ret._id) : undefined;
      return convert(ret);
    },
  });

  schema.set('toObject', {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => {
      ret.id = ret._id ? String(ret._id) : undefined;
      return convert(ret);
    },
  });
}

module.exports = decimalTransformPlugin;
