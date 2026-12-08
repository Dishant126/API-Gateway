import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { closeRedis, getRedisClient } from './config/redis.js';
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
  app.use(express.json({ limit: '2mb' }));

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
    res.json({
      status: 'ok',
      service: 'api-gateway',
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

  // Data-plane Centralized API Gateway Pipeline
  app.use(
    '/gateway',
    gatewayRequestLogger,
    authenticateGatewayRequest,
    rateLimiterMiddleware,
    proxyRouter
  );

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

async function bootstrap() {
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
  process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isMainModule) {
  bootstrap().catch((err) => {
    console.error('[Gateway] Fatal startup error:', err);
    process.exit(1);
  });
}
