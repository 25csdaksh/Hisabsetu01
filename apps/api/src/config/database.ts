import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let transactionsSupported: boolean | null = null;
let connectionPromise: Promise<void> | null = null;

export async function connectDatabase(uri: string = env.MONGODB_URI): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (connectionPromise) {
    return connectionPromise;
  }

  mongoose.set('strictQuery', true);

  connectionPromise = (async () => {
    try {
      await mongoose.connect(uri, {
        maxPoolSize: 10,
        minPoolSize: 2,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
      });
      logger.info('Connected to MongoDB');
      transactionsSupported = await detectTransactionSupport();
      logger.info({ transactionsSupported }, 'MongoDB transaction support detected');
    } catch (err) {
      logger.error({ err: err instanceof Error ? err.message : 'Unknown error' }, 'MongoDB connection failed');
      throw err;
    } finally {
      connectionPromise = null;
    }
  })();

  return connectionPromise;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  transactionsSupported = null;
  connectionPromise = null;
}

async function detectTransactionSupport(): Promise<boolean> {
  try {
    const db = mongoose.connection.db;
    if (!db) return false;
    const admin = db.admin();
    const status = await admin.command({ hello: 1 });
    return Boolean(status.setName || status.msg === 'isdbgrid');
  } catch {
    return false;
  }
}

export function isTransactionSupported(): boolean {
  return transactionsSupported === true;
}

export async function runWithTransaction<T>(
  fn: (session: mongoose.ClientSession | null) => Promise<T>
): Promise<T> {
  if (!isTransactionSupported()) {
    return fn(null);
  }

  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
