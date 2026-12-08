import { env } from '../config/env.js';
import { getDatabaseStatus } from '../config/database.js';
import { getRedisStatus } from '../config/redis.js';
import {
  checkAllServicesHealth,
  checkServiceHealth,
  resetServiceCircuit,
} from '../gateway/serviceRegistry.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

export const getSystemHealth = asyncHandler(async (_req, res) => {
  const [database, redis, services] = await Promise.all([
    getDatabaseStatus(),
    getRedisStatus(),
    checkAllServicesHealth(),
  ]);

  const allServicesUp = services.every((s) => s.status === 'healthy');
  const overallStatus =
    database.status === 'healthy' && redis.status === 'healthy' && allServicesUp
      ? 'healthy'
      : 'degraded';

  res.json({
    success: true,
    gateway: {
      status: overallStatus,
      uptimeSeconds: Math.round(process.uptime()),
      port: env.gatewayPort,
      timeoutMs: env.gatewayTimeoutMs,
      circuitBreakerThreshold: env.circuitBreakerThreshold,
      circuitBreakerResetMs: env.circuitBreakerResetMs,
      timestamp: new Date().toISOString(),
    },
    infrastructure: {
      database,
      redis,
    },
    services,
  });
});

export const refreshServiceHealth = asyncHandler(async (req, res) => {
  const { name } = req.params;
  if (name) {
    const svc = await checkServiceHealth(name.toLowerCase());
    if (!svc) {
      throw new AppError(`Unknown service '${name}'`, 404, 'SERVICE_NOT_FOUND');
    }
    return res.json({ success: true, data: svc });
  }

  const services = await checkAllServicesHealth();
  return res.json({ success: true, data: services });
});

export const resetCircuitBreaker = asyncHandler(async (req, res) => {
  const { name } = req.params;
  const svc = await resetServiceCircuit(name.toLowerCase());
  if (!svc) {
    throw new AppError(`Unknown service '${name}'`, 404, 'SERVICE_NOT_FOUND');
  }
  res.json({
    success: true,
    message: `Circuit breaker reset for ${svc.label}`,
    data: svc,
  });
});
