import crypto from 'crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { env, validateEnv } from '../../config/env.js';
import { connectDatabase } from '../../config/database.js';
import { globalErrorHandler, notFoundHandler } from '../../middleware/errorHandler.js';

function verifyInternalGatewaySecret(req, res, next) {
  if (!env.internalGatewaySecret) return next();

  const provided = req.headers['x-gateway-internal-secret'];
  if (typeof provided !== 'string' || !provided) {
    return res.status(403).json({
      success: false,
      error: 'Direct microservice access forbidden; requests must traverse the API Gateway',
      code: 'DIRECT_ACCESS_FORBIDDEN',
    });
  }

  const expectedBuf = Buffer.from(env.internalGatewaySecret);
  const providedBuf = Buffer.from(provided);
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return res.status(403).json({
      success: false,
      error: 'Invalid internal gateway signature',
      code: 'INVALID_INTERNAL_SECRET',
    });
  }

  return next();
}

/**
 * Factory to bootstrap an independent Express microservice with /health,
 * optional simulated latency (?delay=ms in non-prod), internal gateway secret check,
 * database connection, and graceful shutdown.
 */
export async function startMicroservice({ name, port, mountPath, router }) {
  validateEnv();
  await connectDatabase(name);

  const app = express();
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((o) => o.trim()),
    })
  );
  app.use(express.json({ limit: '1mb' }));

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

  const middlewares = [verifyInternalGatewaySecret];

  // Optional delay query parameter to test API Gateway timeout handling deterministically
  if (env.allowSimulatedDelay) {
    middlewares.push((req, _res, next) => {
      const delayMs = Number.parseInt(req.query.delay, 10);
      if (Number.isFinite(delayMs) && delayMs > 0) {
        const clamped = Math.min(delayMs, 15000);
        return setTimeout(next, clamped);
      }
      return next();
    });
  }

  app.use(mountPath, ...middlewares, router);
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
