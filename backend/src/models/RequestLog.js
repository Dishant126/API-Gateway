import mongoose from 'mongoose';
import { env } from '../config/env.js';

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
    },
    path: {
      type: String,
      required: true,
    },
    targetUrl: {
      type: String,
      default: null,
    },
    service: {
      type: String,
      default: 'gateway',
    },
    statusCode: {
      type: Number,
      required: true,
    },
    outcome: {
      type: String,
      enum: ['success', 'blocked', 'unauthorized', 'not_found', 'failed'],
      required: true,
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
    },
    userEmail: {
      type: String,
      default: null,
    },
    apiKeyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ApiKey',
      default: null,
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
    },
  },
  { timestamps: false }
);

requestLogSchema.index({ timestamp: -1, outcome: 1 });
requestLogSchema.index({ service: 1, timestamp: -1 });
requestLogSchema.index({ userId: 1, timestamp: -1 });

if (env.requestLogTtlDays > 0) {
  requestLogSchema.index(
    { timestamp: 1 },
    { expireAfterSeconds: env.requestLogTtlDays * 24 * 60 * 60 }
  );
}

export const RequestLog = mongoose.model('RequestLog', requestLogSchema);
