import mongoose from 'mongoose';

const requestLogSchema = new mongoose.Schema(
  {
    requestId: {
      type: String,
      required: true,
      index: true,
    },
    method: {
      type: String,
      required: true,
      enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
      index: true,
    },
    path: {
      type: String,
      required: true,
      index: true,
    },
    targetUrl: {
      type: String,
      default: null,
    },
    service: {
      type: String,
      default: 'gateway',
      index: true,
    },
    statusCode: {
      type: Number,
      required: true,
      index: true,
    },
    outcome: {
      type: String,
      enum: ['success', 'blocked', 'unauthorized', 'not_found', 'failed'],
      required: true,
      index: true,
    },
    latencyMs: {
      type: Number,
      required: true,
      min: 0,
    },
    authType: {
      type: String,
      enum: ['api_key', 'jwt', 'none'],
      default: 'none',
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    userEmail: {
      type: String,
      default: null,
    },
    apiKeyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ApiKey',
      default: null,
      index: true,
    },
    apiKeyPrefix: {
      type: String,
      default: null,
    },
    clientIp: {
      type: String,
      default: 'unknown',
    },
    userAgent: {
      type: String,
      default: '',
    },
    rateLimit: {
      algorithm: { type: String, default: null },
      limit: { type: Number, default: null },
      remaining: { type: Number, default: null },
      resetAt: { type: Date, default: null },
      blocked: { type: Boolean, default: false },
    },
    errorMessage: {
      type: String,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: false }
);

requestLogSchema.index({ timestamp: -1, outcome: 1 });
requestLogSchema.index({ service: 1, timestamp: -1 });

export const RequestLog = mongoose.model('RequestLog', requestLogSchema);
