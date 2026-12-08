import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { connectDatabase } from '../../config/database.js';
import { globalErrorHandler, notFoundHandler } from '../../middleware/errorHandler.js';

/**
 * Factory to bootstrap an independent Express microservice with /health,
 * optional simulated latency (?delay=ms), database connection, and graceful shutdown.
 */
export async function startMicroservice({ name, port, mountPath, router }) {
  await connectDatabase(name);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Optional delay query parameter to test API Gateway timeout handling deterministically
  app.use((req, _res, next) => {
    const delayMs = Number.parseInt(req.query.delay, 10);
    if (Number.isFinite(delayMs) && delayMs > 0) {
      const clamped = Math.min(delayMs, 15000);
      return setTimeout(next, clamped);
    }
    return next();
  });

  app.get('/health', (_req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
      service: name,
      status: dbReady ? 'healthy' : 'degraded',
      port,
      uptimeSeconds: Math.round(process.uptime()),
      database: dbReady ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  });

  app.use(mountPath, router);
  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  const server = app.listen(port, () => {
    console.log(`[${name}] Running on http://127.0.0.1:${port}${mountPath}`);
  });

  const shutdown = async () => {
    console.log(`[${name}] Shutting down...`);
    server.close(async () => {
      await mongoose.connection.close().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return { app, server };
}
