import crypto from 'crypto';
import { env } from '../config/env.js';
import { getRedisClient, isRedisReady } from '../config/redis.js';
import { RateLimitConfig } from '../models/RateLimitConfig.js';
import { asyncHandler } from './errorHandler.js';

// Short-lived in-memory config cache invalidated on writes
let configCache = { data: null, loadedAt: 0 };
const CONFIG_CACHE_TTL_MS = 5000;

// In-memory fallback store used ONLY if Redis is temporarily disconnected
const memorySlidingFallback = new Map();
const memoryBucketFallback = new Map();

export function invalidateRateLimitConfigCache() {
  configCache = { data: null, loadedAt: 0 };
}

async function getRateLimitConfigsMap() {
  const now = Date.now();
  if (configCache.data && now - configCache.loadedAt < CONFIG_CACHE_TTL_MS) {
    return configCache.data;
  }

  const docs = await RateLimitConfig.find({}).lean();
  const map = new Map();
  for (const doc of docs) {
    map.set(doc.key, doc);
  }

  if (!map.has('global')) {
    const created = await RateLimitConfig.create({
      key: 'global',
      scope: 'global',
      serviceName: null,
      enabled: true,
      algorithm: env.defaultRateLimitAlgorithm,
      maxRequests: env.defaultRateLimitMax,
      windowSeconds: env.defaultRateLimitWindowSec,
      bucketCapacity: env.defaultTokenBucketCapacity,
      refillRatePerSec: env.defaultTokenBucketRefillPerSec,
    });
    map.set('global', created.toObject());
  }

  configCache = { data: map, loadedAt: now };
  return map;
}

async function resolvePolicy(req) {
  if (req.apiKey?.rateLimitOverride?.enabled) {
    return {
      source: 'api_key',
      enabled: true,
      ...req.apiKey.rateLimitOverride.toObject(),
    };
  }

  const configs = await getRateLimitConfigsMap();
  const serviceName = req.gatewayMeta?.service;
  if (serviceName) {
    const serviceCfg = configs.get(`service:${serviceName}`);
    if (serviceCfg && serviceCfg.enabled) {
      return { source: `service:${serviceName}`, ...serviceCfg };
    }
  }

  const globalCfg = configs.get('global');
  return { source: 'global', ...globalCfg };
}

function buildIdentityKey(req) {
  if (req.apiKey) return `apikey:${req.apiKey._id}`;
  if (req.user) return `user:${req.user._id}`;
  return `ip:${req.ip || 'unknown'}`;
}

function evaluateMemoryFallback(key, policy, nowMs) {
  if (policy.algorithm === 'token_bucket') {
    const capacity = policy.bucketCapacity;
    const refillRate = policy.refillRatePerSec;
    const state = memoryBucketFallback.get(key) || { tokens: capacity, lastRefill: nowMs };
    const elapsedSec = Math.max(0, (nowMs - state.lastRefill) / 1000);
    let tokens = Math.min(capacity, state.tokens + elapsedSec * refillRate);

    if (tokens >= 1) {
      tokens -= 1;
      memoryBucketFallback.set(key, { tokens, lastRefill: nowMs });
      const resetSec = Math.ceil(nowMs / 1000) + Math.ceil((capacity - tokens) / Math.max(refillRate, 0.001));
      return { allowed: true, remaining: Math.floor(tokens), resetSec, retryAfterSec: 0, limit: capacity };
    }

    memoryBucketFallback.set(key, { tokens, lastRefill: nowMs });
    const retryAfterSec = Math.max(1, Math.ceil((1 - tokens) / Math.max(refillRate, 0.001)));
    return {
      allowed: false,
      remaining: 0,
      resetSec: Math.ceil(nowMs / 1000) + retryAfterSec,
      retryAfterSec,
      limit: capacity,
    };
  }

  const windowMs = policy.windowSeconds * 1000;
  const limit = policy.maxRequests;
  const timestamps = (memorySlidingFallback.get(key) || []).filter((ts) => ts > nowMs - windowMs);

  if (timestamps.length < limit) {
    timestamps.push(nowMs);
    memorySlidingFallback.set(key, timestamps);
    return {
      allowed: true,
      remaining: limit - timestamps.length,
      resetSec: Math.ceil((nowMs + windowMs) / 1000),
      retryAfterSec: 0,
      limit,
    };
  }

  const oldest = timestamps[0] || nowMs;
  const resetMs = oldest + windowMs;
  const retryAfterSec = Math.max(1, Math.ceil((resetMs - nowMs) / 1000));
  return {
    allowed: false,
    remaining: 0,
    resetSec: Math.ceil(resetMs / 1000),
    retryAfterSec,
    limit,
  };
}

/**
 * Redis-backed rate limiting middleware supporting Sliding Window & Token Bucket algorithms.
 */
export const rateLimiterMiddleware = asyncHandler(async (req, res, next) => {
  const policy = await resolvePolicy(req);
  if (!policy || policy.enabled === false) {
    res.setHeader('X-RateLimit-Policy', 'disabled');
    return next();
  }

  const identity = buildIdentityKey(req);
  const scopeTag = policy.source.replace(':', '_');
  const nowMs = Date.now();
  const algo = policy.algorithm || 'sliding_window';
  const redisKey = `ratelimit:${algo === 'token_bucket' ? 'tb' : 'sw'}:${scopeTag}:${identity}`;

  let result;
  let backendMode = 'redis';

  try {
    const redis = getRedisClient();
    if (!isRedisReady()) {
      throw new Error('Redis not ready');
    }

    if (algo === 'token_bucket') {
      const [allowed, remaining, resetSec, retryAfterSec] = await redis.tokenBucketLimit(
        redisKey,
        nowMs,
        policy.bucketCapacity,
        policy.refillRatePerSec
      );
      result = {
        allowed: Number(allowed) === 1,
        remaining: Number(remaining),
        resetSec: Number(resetSec),
        retryAfterSec: Number(retryAfterSec),
        limit: policy.bucketCapacity,
      };
    } else {
      const member = `${nowMs}:${crypto.randomBytes(4).toString('hex')}`;
      const [allowed, remaining, resetSec, retryAfterSec] = await redis.slidingWindowLimit(
        redisKey,
        nowMs,
        policy.windowSeconds * 1000,
        policy.maxRequests,
        member
      );
      result = {
        allowed: Number(allowed) === 1,
        remaining: Number(remaining),
        resetSec: Number(resetSec),
        retryAfterSec: Number(retryAfterSec),
        limit: policy.maxRequests,
      };
    }
  } catch (err) {
    backendMode = 'memory-fallback';
    console.warn(`[RateLimiter] Redis unavailable (${err.message}); using in-memory fallback`);
    result = evaluateMemoryFallback(redisKey, policy, nowMs);
  }

  const policyHeader =
    algo === 'token_bucket'
      ? `${policy.bucketCapacity};refill=${policy.refillRatePerSec}/s;algo=token_bucket`
      : `${policy.maxRequests};w=${policy.windowSeconds};algo=sliding_window`;

  res.setHeader('X-RateLimit-Limit', String(result.limit));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, result.remaining)));
  res.setHeader('X-RateLimit-Reset', String(result.resetSec));
  res.setHeader('X-RateLimit-Policy', policyHeader);
  res.setHeader('X-RateLimit-Backend', backendMode);

  if (req.gatewayMeta) {
    req.gatewayMeta.rateLimit = {
      algorithm: algo,
      limit: result.limit,
      remaining: Math.max(0, result.remaining),
      resetAt: new Date(result.resetSec * 1000),
      blocked: !result.allowed,
    };
  }

  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSec));
    if (req.gatewayMeta) {
      req.gatewayMeta.errorMessage = `Rate limit exceeded (${algo})`;
    }
    return res.status(429).json({
      success: false,
      error: 'Too Many Requests - Rate limit exceeded',
      code: 'RATE_LIMIT_EXCEEDED',
      algorithm: algo,
      policySource: policy.source,
      limit: result.limit,
      remaining: 0,
      retryAfterSeconds: result.retryAfterSec,
      resetAt: new Date(result.resetSec * 1000).toISOString(),
      requestId: req.requestId,
    });
  }

  return next();
});
