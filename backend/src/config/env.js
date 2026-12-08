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

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  gatewayPort: parseIntEnv(process.env.GATEWAY_PORT, 5000),
  userServicePort: parseIntEnv(process.env.USER_SERVICE_PORT, 5001),
  productServicePort: parseIntEnv(process.env.PRODUCT_SERVICE_PORT, 5002),
  orderServicePort: parseIntEnv(process.env.ORDER_SERVICE_PORT, 5003),

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/api_gateway_db',

  redisUrl: process.env.REDIS_URL || '',
  redisHost: process.env.REDIS_HOST || '127.0.0.1',
  redisPort: parseIntEnv(process.env.REDIS_PORT, 6379),
  redisPassword: process.env.REDIS_PASSWORD || undefined,

  jwtSecret: process.env.JWT_SECRET || 'dev_gateway_jwt_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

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
