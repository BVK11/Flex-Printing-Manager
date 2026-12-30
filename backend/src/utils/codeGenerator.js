'use strict';

const { Counter } = require('../models');

/**
 * Generate a sequential unique business code atomically (e.g., ROLL-001, WST-001, PRINT-001, MAC-001).
 * Intentionally runs OUTSIDE multi-document business transactions to prevent write-conflict
 * serialization across concurrent requests while guaranteeing global uniqueness.
 */
async function nextCode(key, prefix, padLength = 3) {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  const num = String(doc.seq).padStart(padLength, '0');
  return `${prefix}-${num}`;
}

async function nextRollCode() {
  return nextCode('roll', 'ROLL', 3);
}

async function nextLeftoverCode() {
  return nextCode('leftover', 'WST', 3);
}

async function nextPrintingCode() {
  return nextCode('printing', 'PRINT', 3);
}

async function nextMachineCode() {
  return nextCode('machine', 'MAC', 3);
}

async function nextCustomerCode() {
  return nextCode('customer', 'CUST', 3);
}

async function nextExpenseCode() {
  return nextCode('expense', 'EXP', 3);
}

module.exports = {
  nextCode,
  nextRollCode,
  nextLeftoverCode,
  nextPrintingCode,
  nextMachineCode,
  nextCustomerCode,
  nextExpenseCode,
};
