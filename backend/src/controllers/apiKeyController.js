import { ApiKey } from '../models/ApiKey.js';
import { invalidateApiKeyCache } from '../middleware/authMiddleware.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { VALID_API_KEY_SCOPES } from '../utils/validation.js';

function validateScopes(scopes) {
  if (scopes === undefined) return undefined;
  if (!Array.isArray(scopes) || scopes.length === 0) {
    throw new AppError('Scopes must be a non-empty array of valid permissions', 400, 'INVALID_SCOPES');
  }
  const normalized = [...new Set(scopes.map((s) => String(s).trim()))];
  for (const s of normalized) {
    if (s !== '*' && !VALID_API_KEY_SCOPES.has(s)) {
      throw new AppError(`Invalid API key scope: '${s}'`, 400, 'INVALID_SCOPES');
    }
  }
  return normalized;
}

function parseExpiresAt(expiresAt) {
  if (expiresAt === null || expiresAt === undefined || expiresAt === '') return null;
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('Invalid expiresAt timestamp', 400, 'INVALID_EXPIRY');
  }
  return parsed;
}

export const listApiKeys = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { userId: req.user._id };
  const keys = await ApiKey.find(filter)
    .populate('userId', 'name email role')
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    count: keys.length,
    data: keys,
  });
});

export const createApiKey = asyncHandler(async (req, res) => {
  const { name, scopes, expiresAt, rateLimitOverride } = req.body;
  if (!name || !name.trim()) {
    throw new AppError('API Key name is required', 400, 'MISSING_KEY_NAME');
  }

  const validatedScopes = validateScopes(scopes);
  const parsedExpiry = parseExpiresAt(expiresAt);
  const { rawKey, keyPrefix, keyHash } = ApiKey.generateRawKey();

  const created = await ApiKey.create({
    name: name.trim(),
    keyHash,
    keyPrefix,
    userId: req.user._id,
    scopes: validatedScopes,
    expiresAt: parsedExpiry,
    rateLimitOverride: rateLimitOverride || { enabled: false },
  });

  const populated = await ApiKey.findById(created._id)
    .populate('userId', 'name email role')
    .lean();

  res.status(201).json({
    success: true,
    message: 'API key generated. Store the rawKey securely — it will not be displayed again.',
    rawKey,
    data: populated,
  });
});

export const updateApiKey = asyncHandler(async (req, res) => {
  const key = await ApiKey.findById(req.params.id).select('+keyHash');
  if (!key) {
    throw new AppError('API key not found', 404, 'API_KEY_NOT_FOUND');
  }

  if (req.user.role !== 'admin' && String(key.userId) !== String(req.user._id)) {
    throw new AppError('Not authorized to modify this API key', 403, 'FORBIDDEN');
  }

  if (req.body.name !== undefined) {
    if (!String(req.body.name).trim()) {
      throw new AppError('API Key name cannot be empty', 400, 'MISSING_KEY_NAME');
    }
    key.name = String(req.body.name).trim();
  }
  if (req.body.isActive !== undefined) key.isActive = Boolean(req.body.isActive);
  if (req.body.scopes !== undefined) key.scopes = validateScopes(req.body.scopes);
  if (req.body.expiresAt !== undefined) {
    key.expiresAt = parseExpiresAt(req.body.expiresAt);
  }
  if (req.body.rateLimitOverride !== undefined) {
    key.rateLimitOverride = {
      ...key.rateLimitOverride?.toObject(),
      ...req.body.rateLimitOverride,
    };
  }

  await key.save();
  await invalidateApiKeyCache(key.keyHash);

  const populated = await ApiKey.findById(key._id).populate('userId', 'name email role').lean();

  res.json({
    success: true,
    data: populated,
  });
});

export const deleteApiKey = asyncHandler(async (req, res) => {
  const key = await ApiKey.findById(req.params.id).select('+keyHash');
  if (!key) {
    throw new AppError('API key not found', 404, 'API_KEY_NOT_FOUND');
  }

  if (req.user.role !== 'admin' && String(key.userId) !== String(req.user._id)) {
    throw new AppError('Not authorized to delete this API key', 403, 'FORBIDDEN');
  }

  await ApiKey.deleteOne({ _id: key._id });
  await invalidateApiKeyCache(key.keyHash);

  res.json({
    success: true,
    message: 'API key deleted permanently',
  });
});
