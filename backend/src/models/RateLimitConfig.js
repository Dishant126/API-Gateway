import mongoose from 'mongoose';

const rateLimitConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    scope: {
      type: String,
      enum: ['global', 'service'],
      required: true,
    },
    serviceName: {
      type: String,
      default: null,
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    algorithm: {
      type: String,
      enum: ['sliding_window', 'token_bucket'],
      default: 'sliding_window',
    },
    maxRequests: {
      type: Number,
      required: true,
      min: 1,
      default: 60,
    },
    windowSeconds: {
      type: Number,
      required: true,
      min: 1,
      default: 60,
    },
    bucketCapacity: {
      type: Number,
      required: true,
      min: 1,
      default: 60,
    },
    refillRatePerSec: {
      type: Number,
      required: true,
      min: 0.1,
      default: 1,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

export const RateLimitConfig = mongoose.model('RateLimitConfig', rateLimitConfigSchema);
