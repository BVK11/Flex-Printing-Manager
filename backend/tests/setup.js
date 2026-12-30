'use strict';

process.env.NODE_ENV = 'test';
process.env.BCRYPT_SALT_ROUNDS = '4';
require('dotenv').config();
const mongoose = require('mongoose');

let replSet = null;
const SAFE_TEST_DB_NAME = 'flexprint_test';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const explicitTestUri = process.env.MONGODB_TEST_URI;
  const atlasUri = process.env.MONGODB_URI;

  let uri = explicitTestUri;
  const connectOpts = { autoIndex: true, serverSelectionTimeoutMS: 15000 };

  if (!uri && atlasUri) {
    // Reuse the configured MongoDB Atlas replica set in an isolated test database
    uri = atlasUri;
    connectOpts.dbName = SAFE_TEST_DB_NAME;
  } else if (!uri) {
    // Fallback to local in-memory replica set only when no MongoDB URI is configured
    const { MongoMemoryReplSet } = require('mongodb-memory-server');
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    uri = replSet.getUri(SAFE_TEST_DB_NAME);
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, connectOpts);

  // Safety guard: never wipe a production/main database
  const activeDbName = mongoose.connection.name;
  if (
    !activeDbName.toLowerCase().includes('test') &&
    activeDbName !== SAFE_TEST_DB_NAME
  ) {
    await mongoose.disconnect();
    throw new Error(
      `Refusing to run destructive test cleanup against non-test database "${activeDbName}". ` +
        `Set MONGODB_TEST_URI to a dedicated test database (e.g., ending with /flexprint_test).`
    );
  }
});

const { invalidateModuleConfigCache } = require('../src/services/moduleConfigService');

beforeEach(async () => {
  invalidateModuleConfigCache();
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (replSet) {
    await replSet.stop();
  }
});
