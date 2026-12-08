import { env } from '../config/env.js';
import { getRedisClient, isRedisReady } from '../config/redis.js';
import { ApiKey } from '../models/ApiKey.js';
import { RateLimitConfig } from '../models/RateLimitConfig.js';
import { invalidateRateLimitConfigCache } from '../middleware/rateLimiter.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

const DEFAULT_CONFIGS = [
  {
    key: 'global',
    scope: 'global',
    serviceName: null,
    enabled: true,
    algorithm: env.defaultRateLimitAlgorithm,
    maxRequests: env.defaultRateLimitMax,
    windowSeconds: env.defaultRateLimitWindowSec,
    bucketCapacity: env.defaultTokenBucketCapacity,
    refillRatePerSec: env.defaultTokenBucketRefillPerSec,
  },
  {
    key: 'service:users',
    scope: 'service',
    serviceName: 'users',
    enabled: false,
    algorithm: 'sliding_window',
    maxRequests: 50,
    windowSeconds: 60,
    bucketCapacity: 50,
    refillRatePerSec: 1,
  },
  {
    key: 'service:products',
    scope: 'service',
    serviceName: 'products',
    enabled: false,
    algorithm: 'sliding_window',
    maxRequests: 80,
    windowSeconds: 60,
    bucketCapacity: 80,
    refillRatePerSec: 1.5,
  },
  {
    key: 'service:orders',
    scope: 'service',
    serviceName: 'orders',
    enabled: false,
    algorithm: 'token_bucket',
    maxRequests: 30,
    windowSeconds: 60,
    bucketCapacity: 30,
    refillRatePerSec: 0.5,
  },
];

async function ensureDefaultConfigs() {
  for (const cfg of DEFAULT_CONFIGS) {
    await RateLimitConfig.updateOne({ key: cfg.key }, { $setOnInsert: cfg }, { upsert: true });
  }
}

export const getRateLimitConfigs = asyncHandler(async (_req, res) => {
  await ensureDefaultConfigs();
  const configs = await RateLimitConfig.find({})
    .populate('updatedBy', 'name email')
    .sort({ scope: 1, key: 1 })
    .lean();

  res.json({
    success: true,
    data: configs,
  });
});

const ALLOWED_CONFIG_KEYS = new Set(['global', 'service:users', 'service:products', 'service:orders']);

export const updateRateLimitConfig = asyncHandler(async (req, res) => {
  const key = req.params.key || 'global';
  if (!ALLOWED_CONFIG_KEYS.has(key)) {
    throw new AppError(`Invalid rate limit policy key '${key}'`, 400, 'INVALID_POLICY_KEY');
  }
  const {
    enabled,
    algorithm,
    maxRequests,
    windowSeconds,
    bucketCapacity,
    refillRatePerSec,
  } = req.body;

  if (algorithm && !['sliding_window', 'token_bucket'].includes(algorithm)) {
    throw new AppError('Algorithm must be sliding_window or token_bucket', 400, 'INVALID_ALGORITHM');
  }

  const isService = key.startsWith('service:');
  const serviceName = isService ? key.replace('service:', '') : null;

  const updateFields = { updatedBy: req.user._id };
  if (enabled !== undefined) updateFields.enabled = Boolean(enabled);
  if (algorithm !== undefined) updateFields.algorithm = algorithm;
  if (maxRequests !== undefined) updateFields.maxRequests = Math.max(1, Number(maxRequests));
  if (windowSeconds !== undefined) updateFields.windowSeconds = Math.max(1, Number(windowSeconds));
  if (bucketCapacity !== undefined) updateFields.bucketCapacity = Math.max(1, Number(bucketCapacity));
  if (refillRatePerSec !== undefined) {
    updateFields.refillRatePerSec = Math.max(0.1, Number(refillRatePerSec));
  }

  const updated = await RateLimitConfig.findOneAndUpdate(
    { key },
    {
      $set: updateFields,
      $setOnInsert: {
        key,
        scope: isService ? 'service' : 'global',
        serviceName,
      },
    },
    { new: true, upsert: true, runValidators: true }
  )
    .populate('updatedBy', 'name email')
    .lean();

  invalidateRateLimitConfigCache();

  res.json({
    success: true,
    message: `Rate limit policy '${key}' updated`,
    data: updated,
  });
});

export const inspectRedisBuckets = asyncHandler(async (req, res) => {
  if (!isRedisReady()) {
    return res.json({
      success: true,
      redisConnected: false,
      buckets: [],
    });
  }

  const redis = getRedisClient();
  const keys = [];
  let cursor = '0';

  do {
    const [nextCursor, batch] = await redis.scan(cursor, 'MATCH', 'ratelimit:*', 'COUNT', 100);
    cursor = nextCursor;
    keys.push(...batch);
  } while (cursor !== '0' && keys.length < 200);

  let visibleKeys = keys;
  if (req.user?.role !== 'admin') {
    const ownedKeys = await ApiKey.find({ userId: req.user._id }).select('_id').lean();
    const allowedIdentities = new Set([
      `user:${req.user._id}`,
      ...ownedKeys.map((k) => `apikey:${k._id}`),
    ]);
    visibleKeys = keys.filter((redisKey) => {
      const identityPart = redisKey.split(':').slice(3).join(':');
      return allowedIdentities.has(identityPart);
    });
  }

  const nowMs = Date.now();
  const buckets = await Promise.all(
    visibleKeys.slice(0, 50).map(async (key) => {
      const ttlSeconds = await redis.ttl(key);
      const isTokenBucket = key.startsWith('ratelimit:tb:');
      if (isTokenBucket) {
        const hash = await redis.hgetall(key);
        return {
          key,
          algorithm: 'token_bucket',
          tokensRemaining: hash.tokens !== undefined ? Math.floor(Number(hash.tokens)) : null,
          ttlSeconds,
        };
      }
      // Compute active entries in window without mutating expiration
      const pttlMs = await redis.pttl(key);
      const count =
        pttlMs > 0
          ? await redis.zcard(key)
          : await redis.zcount(key, nowMs - env.defaultRateLimitWindowSec * 1000, '+inf');
      return {
        key,
        algorithm: 'sliding_window',
        requestsInWindow: count,
        ttlSeconds,
      };
    })
  );

  return res.json({
    success: true,
    redisConnected: true,
    count: buckets.length,
    buckets,
  });
});

export const resetRedisBuckets = asyncHandler(async (req, res) => {
  if (!isRedisReady()) {
    throw new AppError('Redis is not connected', 503, 'REDIS_UNAVAILABLE');
  }

  const redis = getRedisClient();
  const targetKey = req.body?.key;

  if (targetKey) {
    const deleted = await redis.del(targetKey);
    return res.json({
      success: true,
      deletedCount: deleted,
      message: deleted ? `Cleared rate limit key ${targetKey}` : 'Key not found or already expired',
    });
  }

  let cursor = '0';
  let deletedCount = 0;
  do {
    const [nextCursor, batch] = await redis.scan(cursor, 'MATCH', 'ratelimit:*', 'COUNT', 100);
    cursor = nextCursor;
    if (batch.length > 0) {
      deletedCount += await redis.del(...batch);
    }
  } while (cursor !== '0');

  return res.json({
    success: true,
    deletedCount,
    message: `Cleared ${deletedCount} active rate limit bucket(s) from Redis`,
  });
});
