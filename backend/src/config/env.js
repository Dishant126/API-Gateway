import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env first, falling back to root .env if present
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const parseIntEnv = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseFloatEnv = (value, fallback) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const nodeEnv = process.env.NODE_ENV || 'development';
const DEFAULT_DEV_JWT_SECRET = 'dev_gateway_jwt_secret_change_me';

export const env = {
  nodeEnv,
  gatewayPort: parseIntEnv(process.env.GATEWAY_PORT, 5000),
  userServicePort: parseIntEnv(process.env.USER_SERVICE_PORT, 5001),
  productServicePort: parseIntEnv(process.env.PRODUCT_SERVICE_PORT, 5002),
  orderServicePort: parseIntEnv(process.env.ORDER_SERVICE_PORT, 5003),

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/api_gateway_db',

  redisUrl: process.env.REDIS_URL || '',
  redisHost: process.env.REDIS_HOST || '127.0.0.1',
  redisPort: parseIntEnv(process.env.REDIS_PORT, 6379),
  redisPassword: process.env.REDIS_PASSWORD || undefined,

  jwtSecret: process.env.JWT_SECRET || DEFAULT_DEV_JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  internalGatewaySecret:
    process.env.INTERNAL_GATEWAY_SECRET ||
    (nodeEnv === 'production' ? '' : 'dev_internal_gateway_secret'),

  allowSimulatedDelay:
    process.env.ALLOW_SIMULATED_DELAY !== undefined
      ? process.env.ALLOW_SIMULATED_DELAY === 'true'
      : nodeEnv !== 'production',

  requestLogTtlDays: parseIntEnv(process.env.REQUEST_LOG_TTL_DAYS, 30),
  apiKeyCacheTtlSec: parseIntEnv(process.env.API_KEY_CACHE_TTL_SEC, 30),
  authRateLimitMax: parseIntEnv(process.env.AUTH_RATE_LIMIT_MAX, 20),
  authRateLimitWindowSec: parseIntEnv(process.env.AUTH_RATE_LIMIT_WINDOW_SEC, 60),

  gatewayTimeoutMs: parseIntEnv(process.env.GATEWAY_TIMEOUT_MS, 5000),
  healthCheckIntervalMs: parseIntEnv(process.env.HEALTH_CHECK_INTERVAL_MS, 15000),
  circuitBreakerThreshold: parseIntEnv(process.env.CIRCUIT_BREAKER_THRESHOLD, 5),
  circuitBreakerResetMs: parseIntEnv(process.env.CIRCUIT_BREAKER_RESET_MS, 30000),

  defaultRateLimitAlgorithm: process.env.DEFAULT_RATE_LIMIT_ALGORITHM || 'sliding_window',
  defaultRateLimitMax: parseIntEnv(process.env.DEFAULT_RATE_LIMIT_MAX, 60),
  defaultRateLimitWindowSec: parseIntEnv(process.env.DEFAULT_RATE_LIMIT_WINDOW_SEC, 60),
  defaultTokenBucketCapacity: parseIntEnv(process.env.DEFAULT_TOKEN_BUCKET_CAPACITY, 60),
  defaultTokenBucketRefillPerSec: parseFloatEnv(process.env.DEFAULT_TOKEN_BUCKET_REFILL_PER_SEC, 1),

  userServiceUrl: process.env.USER_SERVICE_URL || 'http://127.0.0.1:5001',
  productServiceUrl: process.env.PRODUCT_SERVICE_URL || 'http://127.0.0.1:5002',
  orderServiceUrl: process.env.ORDER_SERVICE_URL || 'http://127.0.0.1:5003',

  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};

/**
 * Validate critical security environment variables before booting in production.
 */
export function validateEnv() {
  if (env.nodeEnv !== 'production') return;

  if (
    !process.env.JWT_SECRET ||
    env.jwtSecret === DEFAULT_DEV_JWT_SECRET ||
    env.jwtSecret.length < 32
  ) {
    throw new Error(
      'JWT_SECRET must be explicitly set to a strong secret (>= 32 chars) in production.'
    );
  }

  if (!env.internalGatewaySecret || env.internalGatewaySecret.length < 16) {
    throw new Error(
      'INTERNAL_GATEWAY_SECRET must be explicitly set (>= 16 chars) in production.'
    );
  }
}
