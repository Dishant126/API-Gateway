import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { env, validateEnv } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { closeRedis, getRedisClient, isRedisReady } from './config/redis.js';
import { authenticateGatewayRequest } from './middleware/authMiddleware.js';
import { rateLimiterMiddleware } from './middleware/rateLimiter.js';
import { gatewayRequestLogger } from './middleware/requestLogger.js';
import { globalErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { startHealthMonitor, stopHealthMonitor } from './gateway/serviceRegistry.js';
import proxyRouter from './gateway/proxyRouter.js';

import authRoutes from './routes/authRoutes.js';
import apiKeyRoutes from './routes/apiKeyRoutes.js';
import rateLimitRoutes from './routes/rateLimitRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import serviceRoutes from './routes/serviceRoutes.js';

export function createGatewayApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((o) => o.trim()),
      credentials: true,
      exposedHeaders: [
        'X-Request-Id',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
        'X-RateLimit-Policy',
        'X-RateLimit-Backend',
        'Retry-After',
        'X-Gateway-Service',
        'X-Upstream-Latency-Ms',
      ],
    })
  );
  app.use('/api', express.json({ limit: '2mb' }));

  app.get('/', (_req, res) => {
    res.json({
      name: 'API Gateway & Rate Limiting System',
      version: '1.0.0',
      status: 'running',
      routes: {
        auth: '/api/auth',
        apiKeys: '/api/keys',
        rateLimits: '/api/rate-limits',
        analytics: '/api/analytics',
        services: '/api/services',
        gateway: {
          users: '/gateway/users',
          products: '/gateway/products',
          orders: '/gateway/orders',
        },
      },
    });
  });

  app.get('/health', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    const status = dbConnected ? 'ok' : 'degraded';
    res.status(dbConnected ? 200 : 503).json({
      status,
      service: 'api-gateway',
      database: dbConnected ? 'connected' : 'disconnected',
      redis: isRedisReady() ? 'connected' : 'fallback',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Control-plane & Admin Dashboard APIs
  app.use('/api/auth', authRoutes);
  app.use('/api/keys', apiKeyRoutes);
  app.use('/api/rate-limits', rateLimitRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/services', serviceRoutes);

  // Data-plane Centralized API Gateway Pipeline (raw body preserved verbatim for transparent proxying)
  app.use(
    '/gateway',
    gatewayRequestLogger,
    express.raw({ type: '*/*', limit: '5mb' }),
    authenticateGatewayRequest,
    rateLimiterMiddleware,
    proxyRouter
  );

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

async function bootstrap() {
  validateEnv();
  await connectDatabase('Gateway');
  getRedisClient();
  startHealthMonitor();

  const app = createGatewayApp();
  const server = app.listen(env.gatewayPort, () => {
    console.log(`[Gateway] Listening on http://127.0.0.1:${env.gatewayPort}`);
  });

  const shutdown = async (signal) => {
    console.log(`[Gateway] Received ${signal}, shutting down gracefully...`);
    stopHealthMonitor();
    server.close(async () => {
      await closeRedis();
      await mongoose.connection.close().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('[Gateway] Unhandled Promise Rejection:', reason);
  });
  process.on('uncaughtException', (error) => {
    console.error('[Gateway] Uncaught Exception:', error);
  });
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  bootstrap().catch((err) => {
    console.error('[Gateway] Fatal startup error:', err);
    process.exit(1);
  });
}
