'use strict';

const Decimal = require('decimal.js');
const mongoose = require('mongoose');

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

function toDecimal(value) {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  if (value instanceof Decimal) {
    return value;
  }
  if (typeof value === 'object' && value._bsontype === 'Decimal128') {
    return new Decimal(value.toString());
  }
  return new Decimal(String(value));
}

function toDecimal128(value, decimalPlaces = 4) {
  const d = toDecimal(value).toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP);
  return mongoose.Types.Decimal128.fromString(d.toFixed(decimalPlaces));
}

function toMoney128(value) {
  return toDecimal128(value, 2);
}

function toInches128(value) {
  return toDecimal128(value, 4);
}

function toMoneyString(value) {
  if (value === null || value === undefined) return null;
  return toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

function toMoneyNumber(value) {
  if (value === null || value === undefined) return null;
  return Number(toDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2));
}

function toDimNumber(value) {
  if (value === null || value === undefined) return null;
  return Number(toDecimal(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
}

function decimal128Getter(val, places = 2) {
  if (val === null || val === undefined) return val;
  if (typeof val === 'object' && val._bsontype === 'Decimal128') {
    return Number(toDecimal(val).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed(places));
  }
  return val;
}

module.exports = {
  Decimal,
  toDecimal,
  toDecimal128,
  toMoney128,
  toInches128,
  toMoneyString,
  toMoneyNumber,
  toDimNumber,
  decimal128Getter,
};
