import { env } from '../config/env.js';

const services = new Map([
  [
    'users',
    {
      name: 'users',
      label: 'User Service',
      description: 'Manages user directory profiles, roles, and departments',
      baseUrl: env.userServiceUrl,
      routePrefix: '/gateway/users',
      status: 'unknown',
      circuitState: 'CLOSED',
      halfOpenInFlight: false,
      consecutiveFailures: 0,
      totalRequests: 0,
      totalFailures: 0,
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastError: null,
      openedAt: null,
      upstreamInfo: null,
    },
  ],
  [
    'products',
    {
      name: 'products',
      label: 'Product Service',
      description: 'Manages product catalog, SKUs, pricing, and inventory',
      baseUrl: env.productServiceUrl,
      routePrefix: '/gateway/products',
      status: 'unknown',
      circuitState: 'CLOSED',
      halfOpenInFlight: false,
      consecutiveFailures: 0,
      totalRequests: 0,
      totalFailures: 0,
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastError: null,
      openedAt: null,
      upstreamInfo: null,
    },
  ],
  [
    'orders',
    {
      name: 'orders',
      label: 'Order Service',
      description: 'Processes customer orders, line items, and fulfillment status',
      baseUrl: env.orderServiceUrl,
      routePrefix: '/gateway/orders',
      status: 'unknown',
      circuitState: 'CLOSED',
      halfOpenInFlight: false,
      consecutiveFailures: 0,
      totalRequests: 0,
      totalFailures: 0,
      lastLatencyMs: null,
      lastCheckedAt: null,
      lastError: null,
      openedAt: null,
      upstreamInfo: null,
    },
  ],
]);

let healthTimer = null;

export function getService(serviceName) {
  return services.get(serviceName) || null;
}

export function getAllServices() {
  return Array.from(services.values()).map((svc) => ({
    name: svc.name,
    label: svc.label,
    description: svc.description,
    baseUrl: svc.baseUrl,
    routePrefix: svc.routePrefix,
    status: svc.status,
    circuitState: svc.circuitState,
    consecutiveFailures: svc.consecutiveFailures,
    totalRequests: svc.totalRequests,
    totalFailures: svc.totalFailures,
    lastLatencyMs: svc.lastLatencyMs,
    lastCheckedAt: svc.lastCheckedAt,
    lastError: svc.lastError,
    upstreamInfo: svc.upstreamInfo,
  }));
}

export function canAttemptRequest(serviceName) {
  const svc = services.get(serviceName);
  if (!svc) return { allowed: false, reason: 'Service not registered' };

  if (svc.circuitState === 'OPEN') {
    const elapsed = Date.now() - (svc.openedAt || 0);
    if (elapsed >= env.circuitBreakerResetMs) {
      svc.circuitState = 'HALF_OPEN';
      svc.halfOpenInFlight = true;
      return { allowed: true, isHalfOpenProbe: true };
    }
    return {
      allowed: false,
      reason: `Circuit breaker OPEN for ${svc.label}. Retry in ${Math.ceil(
        (env.circuitBreakerResetMs - elapsed) / 1000
      )}s.`,
    };
  }

  if (svc.circuitState === 'HALF_OPEN') {
    if (svc.halfOpenInFlight) {
      return {
        allowed: false,
        reason: `Circuit breaker HALF_OPEN for ${svc.label}. Probe request already in flight.`,
      };
    }
    svc.halfOpenInFlight = true;
    return { allowed: true, isHalfOpenProbe: true };
  }

  return { allowed: true, isHalfOpenProbe: false };
}

export function recordServiceSuccess(serviceName, latencyMs) {
  const svc = services.get(serviceName);
  if (!svc) return;
  svc.totalRequests += 1;
  svc.consecutiveFailures = 0;
  svc.halfOpenInFlight = false;
  svc.circuitState = 'CLOSED';
  svc.openedAt = null;
  svc.status = 'healthy';
  svc.lastLatencyMs = latencyMs;
  svc.lastError = null;
}

export function recordServiceFailure(
  serviceName,
  errorMessage,
  isDown = false,
  countTowardCircuit = true
) {
  const svc = services.get(serviceName);
  if (!svc) return;
  svc.totalRequests += 1;
  svc.totalFailures += 1;
  svc.halfOpenInFlight = false;
  svc.lastError = errorMessage;
  svc.status = isDown ? 'down' : 'degraded';

  if (!countTowardCircuit) {
    return;
  }

  svc.consecutiveFailures += 1;
  if (svc.circuitState === 'HALF_OPEN' || svc.consecutiveFailures >= env.circuitBreakerThreshold) {
    svc.circuitState = 'OPEN';
    svc.openedAt = Date.now();
  }
}

export function resetServiceCircuit(serviceName) {
  const svc = services.get(serviceName);
  if (!svc) return null;
  svc.circuitState = 'CLOSED';
  svc.halfOpenInFlight = false;
  svc.consecutiveFailures = 0;
  svc.openedAt = null;
  svc.lastError = null;
  return checkServiceHealth(serviceName);
}

export async function checkServiceHealth(serviceName) {
  const svc = services.get(serviceName);
  if (!svc) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  const start = Date.now();

  try {
    const response = await fetch(`${svc.baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;
    svc.lastCheckedAt = new Date();
    svc.lastLatencyMs = latencyMs;

    if (!response.ok) {
      svc.status = 'degraded';
      svc.lastError = `Health endpoint returned HTTP ${response.status}`;
      return svc;
    }

    const payload = await response.json().catch(() => null);
    svc.status = 'healthy';
    svc.lastError = null;
    svc.upstreamInfo = payload;
    if (
      svc.circuitState === 'OPEN' &&
      Date.now() - (svc.openedAt || 0) >= env.circuitBreakerResetMs
    ) {
      svc.circuitState = 'HALF_OPEN';
      svc.halfOpenInFlight = false;
    }
    return svc;
  } catch (error) {
    svc.lastCheckedAt = new Date();
    svc.lastLatencyMs = null;
    svc.status = 'down';
    svc.lastError = error.name === 'AbortError' ? 'Health check timed out' : error.cause?.code || error.message;
    return svc;
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkAllServicesHealth() {
  await Promise.all(Array.from(services.keys()).map((name) => checkServiceHealth(name)));
  return getAllServices();
}

export function startHealthMonitor() {
  if (healthTimer) return;
  checkAllServicesHealth().catch(() => {});
  healthTimer = setInterval(() => {
    checkAllServicesHealth().catch(() => {});
  }, env.healthCheckIntervalMs);
  healthTimer.unref?.();
}

export function stopHealthMonitor() {
  if (healthTimer) {
    clearInterval(healthTimer);
    healthTimer = null;
  }
}
