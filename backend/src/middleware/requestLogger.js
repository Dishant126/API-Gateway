import crypto from 'crypto';
import { RequestLog } from '../models/RequestLog.js';

function determineOutcome(statusCode) {
  if (statusCode === 429) return 'blocked';
  if (statusCode === 401 || statusCode === 403) return 'unauthorized';
  if (statusCode === 404) return 'not_found';
  if (statusCode >= 500) return 'failed';
  if (statusCode >= 200 && statusCode < 400) return 'success';
  return 'failed';
}

function resolveServiceFromPath(path = '') {
  const clean = path.split('?')[0];
  const match = clean.match(/^\/gateway\/([^/]+)/i);
  if (!match) return 'gateway';
  const seg = match[1].toLowerCase();
  if (['users', 'products', 'orders'].includes(seg)) return seg;
  return seg;
}

/**
 * Attaches request tracking metadata and persists Gateway request logs to MongoDB
 * after the HTTP response finishes.
 */
export function gatewayRequestLogger(req, res, next) {
  const requestId = crypto.randomUUID();
  const startNs = process.hrtime.bigint();

  req.requestId = requestId;
  req.gatewayMeta = {
    service: resolveServiceFromPath(req.originalUrl),
    targetUrl: null,
    authType: 'none',
    userId: null,
    userEmail: null,
    apiKeyId: null,
    apiKeyPrefix: null,
    rateLimit: null,
    errorMessage: null,
  };

  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const latencyMs = Math.max(0, Math.round(durationMs * 100) / 100);
    const statusCode = res.statusCode;

    const logDoc = {
      requestId,
      method: req.method,
      path: req.originalUrl,
      targetUrl: req.gatewayMeta.targetUrl,
      service: req.gatewayMeta.service,
      statusCode,
      outcome: determineOutcome(statusCode),
      latencyMs,
      authType: req.gatewayMeta.authType,
      userId: req.gatewayMeta.userId,
      userEmail: req.gatewayMeta.userEmail,
      apiKeyId: req.gatewayMeta.apiKeyId,
      apiKeyPrefix: req.gatewayMeta.apiKeyPrefix,
      clientIp: req.ip || req.socket?.remoteAddress || 'unknown',
      userAgent: req.get('user-agent') || '',
      rateLimit: req.gatewayMeta.rateLimit || undefined,
      errorMessage: req.gatewayMeta.errorMessage,
      timestamp: new Date(),
    };

    RequestLog.create(logDoc).catch((err) => {
      console.error('[RequestLogger] Failed to write request log:', err.message);
    });
  });

  next();
}
