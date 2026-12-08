import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getRedisClient, isRedisReady } from '../config/redis.js';
import { User } from '../models/User.js';
import { ApiKey } from '../models/ApiKey.js';
import { getService } from '../gateway/serviceRegistry.js';
import { getRequiredScope } from '../utils/validation.js';
import { AppError, asyncHandler } from './errorHandler.js';

const API_KEY_CACHE_PREFIX = 'apikey_cache:';

export async function invalidateApiKeyCache(keyHash) {
  if (!keyHash || !isRedisReady()) return;
  try {
    await getRedisClient().del(`${API_KEY_CACHE_PREFIX}${keyHash}`);
  } catch {
    // Non-fatal cache invalidation failure
  }
}

async function findApiKeyWithUser(keyHash) {
  const cacheKey = `${API_KEY_CACHE_PREFIX}${keyHash}`;

  if (isRedisReady() && env.apiKeyCacheTtlSec > 0) {
    try {
      const cached = await getRedisClient().get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch {
      // Fall through to MongoDB on Redis read errors
    }
  }

  const doc = await ApiKey.findOne({ keyHash }).populate('userId').lean();
  if (!doc) return null;

  if (isRedisReady() && env.apiKeyCacheTtlSec > 0) {
    try {
      await getRedisClient().set(
        cacheKey,
        JSON.stringify(doc),
        'EX',
        env.apiKeyCacheTtlSec
      );
    } catch {
      // Non-fatal cache write failure
    }
  }

  return doc;
}

function extractApiKey(req) {
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('ApiKey ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

/**
 * Authenticates admin/dashboard management routes using JWT.
 */
export const authenticateJWT = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AppError('Authentication token is required', 401, 'AUTH_TOKEN_MISSING');
  }

  const decoded = jwt.verify(token, env.jwtSecret);
  const user = await User.findById(decoded.sub);

  if (!user || !user.isActive) {
    throw new AppError('User account not found or deactivated', 401, 'USER_INACTIVE');
  }

  req.user = user;
  req.authType = 'jwt';
  next();
});

/**
 * Authenticates incoming API Gateway traffic using either an API Key or a JWT Bearer token.
 */
export const authenticateGatewayRequest = asyncHandler(async (req, _res, next) => {
  const rawApiKey = extractApiKey(req);
  const bearerToken = extractBearerToken(req);

  if (!rawApiKey && !bearerToken) {
    throw new AppError(
      'Missing credentials. Provide x-api-key header or Authorization: Bearer <token>.',
      401,
      'UNAUTHORIZED'
    );
  }

  if (rawApiKey) {
    const keyHash = ApiKey.hashRawKey(rawApiKey);
    const apiKeyDoc = await findApiKeyWithUser(keyHash);

    if (!apiKeyDoc) {
      throw new AppError('Invalid API key', 401, 'INVALID_API_KEY');
    }
    if (!apiKeyDoc.isActive) {
      throw new AppError('API key has been revoked or disabled', 403, 'API_KEY_REVOKED');
    }
    if (apiKeyDoc.expiresAt && new Date(apiKeyDoc.expiresAt) < new Date()) {
      throw new AppError('API key has expired', 401, 'API_KEY_EXPIRED');
    }
    if (!apiKeyDoc.userId || !apiKeyDoc.userId.isActive) {
      throw new AppError('API key owner account is inactive', 403, 'USER_INACTIVE');
    }

    const serviceName = req.gatewayMeta?.service;
    if (serviceName && getService(serviceName)) {
      const requiredScope = getRequiredScope(serviceName, req.method);
      const scopes = Array.isArray(apiKeyDoc.scopes) ? apiKeyDoc.scopes : [];
      if (requiredScope && !scopes.includes(requiredScope) && !scopes.includes('*')) {
        throw new AppError(
          `API key lacks required scope '${requiredScope}'`,
          403,
          'INSUFFICIENT_SCOPE'
        );
      }
    }

    req.user = apiKeyDoc.userId;
    req.apiKey = apiKeyDoc;
    req.authType = 'api_key';

    if (req.gatewayMeta) {
      req.gatewayMeta.authType = 'api_key';
      req.gatewayMeta.userId = apiKeyDoc.userId._id;
      req.gatewayMeta.userEmail = apiKeyDoc.userId.email;
      req.gatewayMeta.apiKeyId = apiKeyDoc._id;
      req.gatewayMeta.apiKeyPrefix = apiKeyDoc.keyPrefix;
    }

    // Update usage counters asynchronously
    ApiKey.updateOne(
      { _id: apiKeyDoc._id },
      { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } }
    ).catch(() => {});

    return next();
  }

  // Fallback to JWT Bearer token
  const decoded = jwt.verify(bearerToken, env.jwtSecret);
  const user = await User.findById(decoded.sub);

  if (!user || !user.isActive) {
    throw new AppError('User account not found or deactivated', 401, 'USER_INACTIVE');
  }

  req.user = user;
  req.authType = 'jwt';

  if (req.gatewayMeta) {
    req.gatewayMeta.authType = 'jwt';
    req.gatewayMeta.userId = user._id;
    req.gatewayMeta.userEmail = user.email;
  }

  return next();
});

export function requireAdmin(req, _res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return next(new AppError('Admin privileges are required for this action', 403, 'FORBIDDEN'));
  }
  return next();
}
