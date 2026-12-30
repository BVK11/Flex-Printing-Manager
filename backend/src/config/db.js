'use strict';

const mongoose = require('mongoose');
const env = require('./env');

/**
 * Connect to MongoDB Atlas (or any MongoDB replica set URI).
 * MongoDB Atlas clusters provide replica sets out of the box, enabling
 * multi-document ACID transactions required by FlexPrint Manager.
 */
async function connectDB(uri) {
  const targetUri = uri || env.MONGODB_URI;

  if (!targetUri) {
    throw new Error(
      'MONGODB_URI is not set. Please copy backend/.env.example to backend/.env and paste your MongoDB Atlas connection string.'
    );
  }

  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(targetUri, {
      autoIndex: true,
      serverSelectionTimeoutMS: 15000,
      maxPoolSize: 20,
      retryWrites: true,
      w: 'majority',
    });

    const isAtlas = targetUri.startsWith('mongodb+srv://') || targetUri.includes('.mongodb.net');
    const host = mongoose.connection.host;
    const dbName = mongoose.connection.name;
    if (process.env.NODE_ENV !== 'test') {
      console.log(`Connected to ${isAtlas ? 'MongoDB Atlas' : 'MongoDB'} (${host}/${dbName})`);
    }

    return mongoose.connection;
  } catch (err) {
    const hints = [];
    if (targetUri.startsWith('mongodb+srv://')) {
      hints.push('Verify your database username & password (URL-encode special characters).');
      hints.push('Confirm your current IP is allowlisted in MongoDB Atlas → Network Access.');
      hints.push('Confirm the cluster is active and DNS SRV lookup succeeds.');
    }
    const hintText = hints.length ? `\nHints:\n- ${hints.join('\n- ')}` : '';
    err.message = `Database connection failed: ${err.message}${hintText}`;
    throw err;
  }
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

/**
 * Quick health check including transaction support detection.
 */
async function checkDBHealth() {
  const stateMap = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
  const readyState = mongoose.connection.readyState;
  if (readyState !== 1) {
    return { status: stateMap[readyState] || 'unknown', transactions_supported: false };
  }
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    return {
      status: 'connected',
      database: mongoose.connection.name,
      replica_set: hello.setName || null,
      transactions_supported: Boolean(hello.setName || hello.msg === 'isdbgrid'),
    };
  } catch {
    return { status: 'connected', database: mongoose.connection.name, transactions_supported: true };
  }
}

module.exports = { connectDB, disconnectDB, checkDBHealth };
