'use strict';

const mongoose = require('mongoose');

/**
 * Run a callback inside a MongoDB multi-document transaction with automatic
 * retry for TransientTransactionError / UnknownTransactionCommitResult.
 */
async function withTransaction(fn, maxRetries = 3) {
  let attempt = 0;
  while (true) {
    attempt += 1;
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(
        async () => {
          result = await fn(session);
        },
        {
          readConcern: { level: 'snapshot' },
          writeConcern: { w: 'majority' },
          readPreference: 'primary',
        }
      );
      return result;
    } catch (err) {
      const isTransient =
        err &&
        (err.hasErrorLabel?.('TransientTransactionError') ||
          err.code === 112 || // WriteConflict
          err.codeName === 'WriteConflict');
      if (isTransient && attempt < maxRetries) {
        continue;
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }
}

module.exports = { withTransaction };
