import { ApiKey } from '../models/ApiKey.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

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

  const { rawKey, keyPrefix, keyHash } = ApiKey.generateRawKey();

  const created = await ApiKey.create({
    name: name.trim(),
    keyHash,
    keyPrefix,
    userId: req.user._id,
    scopes: Array.isArray(scopes) && scopes.length > 0 ? scopes : undefined,
    expiresAt: expiresAt ? new Date(expiresAt) : null,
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
  const key = await ApiKey.findById(req.params.id);
  if (!key) {
    throw new AppError('API key not found', 404, 'API_KEY_NOT_FOUND');
  }

  if (req.user.role !== 'admin' && String(key.userId) !== String(req.user._id)) {
    throw new AppError('Not authorized to modify this API key', 403, 'FORBIDDEN');
  }

  if (req.body.name !== undefined) key.name = req.body.name.trim();
  if (req.body.isActive !== undefined) key.isActive = Boolean(req.body.isActive);
  if (Array.isArray(req.body.scopes)) key.scopes = req.body.scopes;
  if (req.body.expiresAt !== undefined) {
    key.expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : null;
  }
  if (req.body.rateLimitOverride !== undefined) {
    key.rateLimitOverride = {
      ...key.rateLimitOverride?.toObject(),
      ...req.body.rateLimitOverride,
    };
  }

  await key.save();
  const populated = await ApiKey.findById(key._id).populate('userId', 'name email role').lean();

  res.json({
    success: true,
    data: populated,
  });
});

export const deleteApiKey = asyncHandler(async (req, res) => {
  const key = await ApiKey.findById(req.params.id);
  if (!key) {
    throw new AppError('API key not found', 404, 'API_KEY_NOT_FOUND');
  }

  if (req.user.role !== 'admin' && String(key.userId) !== String(req.user._id)) {
    throw new AppError('Not authorized to delete this API key', 403, 'FORBIDDEN');
  }

  await ApiKey.deleteOne({ _id: key._id });
  res.json({
    success: true,
    message: 'API key deleted permanently',
  });
});
