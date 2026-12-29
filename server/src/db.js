import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from './config.js';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.data');
let localServer;

/**
 * Connects to MONGO_URI. When it is empty (development only), a private MongoDB
 * is downloaded once and run from server/.data, so nothing has to be installed.
 */
export async function connectDb(uri = config.mongoUri) {
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    fs.mkdirSync(dataDir, { recursive: true });
    console.log('MONGO_URI is not set. Starting a local MongoDB (the first run downloads it)...');
    localServer = await MongoMemoryServer.create({
      instance: { dbPath: dataDir, storageEngine: 'wiredTiger', dbName: 'collabboard' },
    });
    uri = localServer.getUri('collabboard');
  }
  await mongoose.connect(uri);
}

export async function closeDb() {
  await mongoose.disconnect();
  await localServer?.stop({ doCleanup: false });
}
