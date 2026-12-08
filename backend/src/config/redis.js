import Redis from 'ioredis';
import { env } from './env.js';

/**
 * Atomic Sliding Window Log Lua script.
 * KEYS[1] = rate limit ZSET key
 * ARGV[1] = current timestamp in ms
 * ARGV[2] = window duration in ms
 * ARGV[3] = max requests allowed in window
 * ARGV[4] = unique request member ID
 *
 * Returns: { allowed (1|0), remaining, resetEpochSec, retryAfterSec, currentCount }
 */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

local windowStart = now - window
redis.call('ZREMRANGEBYSCORE', key, '-inf', windowStart)
local count = redis.call('ZCARD', key)

if count < limit then
  redis.call('ZADD', key, now, member)
  redis.call('PEXPIRE', key, window)
  local remaining = limit - count - 1
  local resetSec = math.ceil((now + window) / 1000)
  return {1, remaining, resetSec, 0, count + 1}
else
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retryAfterMs = window
  local resetMs = now + window
  if oldest and #oldest >= 2 then
    local oldestScore = tonumber(oldest[2])
    resetMs = oldestScore + window
    retryAfterMs = math.max(1000, resetMs - now)
  end
  local retryAfterSec = math.ceil(retryAfterMs / 1000)
  local resetSec = math.ceil(resetMs / 1000)
  return {0, 0, resetSec, retryAfterSec, count}
end
`;

/**
 * Atomic Token Bucket Lua script.
 * KEYS[1] = bucket hash key
 * ARGV[1] = current timestamp in ms
 * ARGV[2] = bucket capacity (max tokens)
 * ARGV[3] = refill rate (tokens per second)
 *
 * Returns: { allowed (1|0), remainingTokens, resetEpochSec, retryAfterSec, tokensUsed }
 */
const TOKEN_BUCKET_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local capacity = tonumber(ARGV[2])
local refillRate = tonumber(ARGV[3])

local data = redis.call('HMGET', key, 'tokens', 'lastRefill')
local tokens = tonumber(data[1])
local lastRefill = tonumber(data[2])

if tokens == nil or lastRefill == nil then
  tokens = capacity
  lastRefill = now
else
  local elapsedSec = math.max(0, (now - lastRefill) / 1000)
  tokens = math.min(capacity, tokens + (elapsedSec * refillRate))
  lastRefill = now
end

local ttlMs = math.max(60000, math.ceil((capacity / math.max(refillRate, 0.001)) * 1000 * 2))

if tokens >= 1 then
  tokens = tokens - 1
  redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', lastRefill)
  redis.call('PEXPIRE', key, ttlMs)
  local remaining = math.floor(tokens)
  local timeToFull = math.ceil((capacity - tokens) / math.max(refillRate, 0.001))
  local resetSec = math.ceil(now / 1000) + timeToFull
  return {1, remaining, resetSec, 0, math.ceil(capacity - tokens)}
else
  redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', lastRefill)
  redis.call('PEXPIRE', key, ttlMs)
  local retryAfterSec = math.max(1, math.ceil((1 - tokens) / math.max(refillRate, 0.001)))
  local resetSec = math.ceil(now / 1000) + retryAfterSec
  return {0, 0, resetSec, retryAfterSec, capacity}
end
`;

let redisClient = null;
let redisReady = false;
let lastRedisError = null;

function createRedisClient() {
  const options = {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: false,
    retryStrategy(times) {
      return Math.min(times * 500, 5000);
    },
  };

  const client = env.redisUrl
    ? new Redis(env.redisUrl, options)
    : new Redis({
        host: env.redisHost,
        port: env.redisPort,
        password: env.redisPassword,
        ...options,
      });

  client.defineCommand('slidingWindowLimit', {
    numberOfKeys: 1,
    lua: SLIDING_WINDOW_LUA,
  });

  client.defineCommand('tokenBucketLimit', {
    numberOfKeys: 1,
    lua: TOKEN_BUCKET_LUA,
  });

  client.on('ready', () => {
    redisReady = true;
    lastRedisError = null;
    console.log('[Gateway] Redis connected and ready');
  });

  client.on('error', (err) => {
    redisReady = false;
    lastRedisError = err.message;
  });

  client.on('close', () => {
    redisReady = false;
  });

  return client;
}

export function getRedisClient() {
  if (!redisClient) {
    redisClient = createRedisClient();
  }
  return redisClient;
}

export function isRedisReady() {
  return redisReady && redisClient?.status === 'ready';
}

export async function getRedisStatus() {
  const client = getRedisClient();
  const start = Date.now();
  try {
    const pong = await Promise.race([
      client.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 1500)),
    ]);
    return {
      name: 'Redis',
      status: pong === 'PONG' ? 'healthy' : 'degraded',
      latencyMs: Date.now() - start,
      host: env.redisHost,
      port: env.redisPort,
      mode: 'redis',
    };
  } catch (error) {
    return {
      name: 'Redis',
      status: 'down',
      latencyMs: null,
      host: env.redisHost,
      port: env.redisPort,
      error: error.message || lastRedisError || 'Redis unreachable',
    };
  }
}

export async function closeRedis() {
  if (redisClient) {
    if (redisClient.status === 'ready') {
      await redisClient.quit().catch(() => redisClient.disconnect());
    } else {
      redisClient.disconnect();
    }
    redisClient = null;
    redisReady = false;
  }
}
