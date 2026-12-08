import mongoose from 'mongoose';
import { env } from './env.js';

let isConnected = false;

/**
 * Connect to MongoDB with sensible timeout settings and event logging.
 */
export async function connectDatabase(serviceName = 'Gateway') {
  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => {
    isConnected = true;
    console.log(`[${serviceName}] MongoDB connected`);
  });

  mongoose.connection.on('error', (err) => {
    console.error(`[${serviceName}] MongoDB connection error:`, err.message);
  });

  mongoose.connection.on('disconnected', () => {
    isConnected = false;
    console.warn(`[${serviceName}] MongoDB disconnected`);
  });

  await mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  });

  return mongoose.connection;
}

/**
 * Check MongoDB connectivity and measure ping latency.
 */
export async function getDatabaseStatus() {
  const start = Date.now();
  try {
    if (mongoose.connection.readyState !== 1) {
      return {
        name: 'MongoDB',
        status: 'down',
        readyState: mongoose.connection.readyState,
        latencyMs: null,
        error: 'Database is not connected',
      };
    }
    await mongoose.connection.db.admin().ping();
    return {
      name: 'MongoDB',
      status: 'healthy',
      readyState: mongoose.connection.readyState,
      latencyMs: Date.now() - start,
      host: mongoose.connection.host,
      database: mongoose.connection.name,
    };
  } catch (error) {
    return {
      name: 'MongoDB',
      status: 'down',
      readyState: mongoose.connection.readyState,
      latencyMs: Date.now() - start,
      error: error.message,
    };
  }
}
