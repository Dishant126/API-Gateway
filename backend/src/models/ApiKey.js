import crypto from 'crypto';
import mongoose from 'mongoose';

const rateLimitOverrideSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    algorithm: {
      type: String,
      enum: ['sliding_window', 'token_bucket'],
      default: 'sliding_window',
    },
    maxRequests: { type: Number, min: 1, default: 60 },
    windowSeconds: { type: Number, min: 1, default: 60 },
    bucketCapacity: { type: Number, min: 1, default: 60 },
    refillRatePerSec: { type: Number, min: 0.1, default: 1 },
  },
  { _id: false }
);

const apiKeySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'API Key name is required'],
      trim: true,
      maxlength: 80,
    },
    keyHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
      select: false,
    },
    keyPrefix: {
      type: String,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    scopes: {
      type: [String],
      default: ['users:read', 'users:write', 'products:read', 'products:write', 'orders:read', 'orders:write'],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    rateLimitOverride: {
      type: rateLimitOverrideSchema,
      default: () => ({}),
    },
    usageCount: {
      type: Number,
      default: 0,
    },
    lastUsedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

apiKeySchema.statics.hashRawKey = function hashRawKey(rawKey) {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
};

apiKeySchema.statics.generateRawKey = function generateRawKey() {
  const token = crypto.randomBytes(24).toString('hex');
  const rawKey = `gw_live_${token}`;
  const keyPrefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
  const keyHash = this.hashRawKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
};

export const ApiKey = mongoose.model('ApiKey', apiKeySchema);
