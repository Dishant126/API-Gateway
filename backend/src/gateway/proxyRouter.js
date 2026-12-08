import express from 'express';
import { env } from '../config/env.js';
import {
  canAttemptRequest,
  getService,
  recordServiceFailure,
  recordServiceSuccess,
} from './serviceRegistry.js';

const router = express.Router();

const SUPPORTED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const PASSTHROUGH_RESPONSE_HEADERS = ['content-type', 'cache-control', 'etag', 'location'];

/**
 * Centralized API Gateway proxy handler for /gateway/:service and /gateway/:service/*
 */
router.all('/:service*', async (req, res, next) => {
  try {
    if (!SUPPORTED_METHODS.has(req.method)) {
      return res.status(405).json({
        success: false,
        error: `HTTP method ${req.method} is not supported by the API Gateway`,
        code: 'METHOD_NOT_ALLOWED',
        requestId: req.requestId,
      });
    }

    const serviceName = req.params.service?.toLowerCase();
    const service = getService(serviceName);

    if (!service) {
      if (req.gatewayMeta) {
        req.gatewayMeta.errorMessage = `Unknown service route: /gateway/${serviceName}`;
      }
      return res.status(404).json({
        success: false,
        error: `No backend service registered for '/gateway/${serviceName}'`,
        code: 'SERVICE_ROUTE_NOT_FOUND',
        availableRoutes: ['/gateway/users', '/gateway/products', '/gateway/orders'],
        requestId: req.requestId,
      });
    }

    if (req.gatewayMeta) {
      req.gatewayMeta.service = service.name;
    }

    const circuitCheck = canAttemptRequest(service.name);
    if (!circuitCheck.allowed) {
      if (req.gatewayMeta) {
        req.gatewayMeta.errorMessage = circuitCheck.reason;
      }
      return res.status(503).json({
        success: false,
        error: circuitCheck.reason,
        code: 'SERVICE_CIRCUIT_OPEN',
        service: service.name,
        requestId: req.requestId,
      });
    }

    // Reconstruct downstream path: /gateway/users/123?x=1 -> /users/123?x=1
    const suffix = req.params[0] || '';
    const queryIndex = req.originalUrl.indexOf('?');
    const queryString = queryIndex !== -1 ? req.originalUrl.slice(queryIndex) : '';
    const targetUrl = `${service.baseUrl}/${service.name}${suffix}${queryString}`;

    if (req.gatewayMeta) {
      req.gatewayMeta.targetUrl = targetUrl;
    }

    const canOverrideTimeout = env.nodeEnv !== 'production' || req.user?.role === 'admin';
    const rawHeaderTimeout = canOverrideTimeout
      ? Number.parseInt(req.headers['x-gateway-timeout'], 10)
      : NaN;
    const requestedTimeout = Number.isFinite(rawHeaderTimeout)
      ? Math.min(Math.max(rawHeaderTimeout, 200), 30000)
      : env.gatewayTimeoutMs;
    const usedShortCustomTimeout =
      Number.isFinite(rawHeaderTimeout) && requestedTimeout < env.gatewayTimeoutMs;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestedTimeout);

    const forwardHeaders = {
      Accept: req.headers.accept || 'application/json',
      'X-Request-Id': req.requestId,
      'X-Forwarded-For': req.ip || req.socket?.remoteAddress || '127.0.0.1',
      'X-Gateway-Auth-Type': req.authType || 'none',
    };

    if (env.internalGatewaySecret) {
      forwardHeaders['X-Gateway-Internal-Secret'] = env.internalGatewaySecret;
    }

    if (req.user) {
      forwardHeaders['X-Gateway-User-Id'] = String(req.user._id);
      forwardHeaders['X-Gateway-User-Email'] = req.user.email;
      forwardHeaders['X-Gateway-User-Role'] = req.user.role;
    }
    if (req.apiKey) {
      forwardHeaders['X-Gateway-Api-Key-Id'] = String(req.apiKey._id);
    }

    const fetchOptions = {
      method: req.method,
      headers: forwardHeaders,
      signal: controller.signal,
    };

    if (!['GET', 'HEAD'].includes(req.method) && req.body !== undefined) {
      if (Buffer.isBuffer(req.body)) {
        if (req.body.length > 0) {
          if (req.headers['content-type']) {
            forwardHeaders['Content-Type'] = req.headers['content-type'];
          }
          fetchOptions.body = req.body;
        }
      } else {
        const hasContentLength =
          Number(req.headers['content-length'] || 0) > 0 ||
          Boolean(req.headers['transfer-encoding']);
        const hasBody =
          hasContentLength ||
          Array.isArray(req.body) ||
          (typeof req.body === 'object' ? Object.keys(req.body).length > 0 : Boolean(req.body));
        if (hasBody) {
          forwardHeaders['Content-Type'] = req.headers['content-type'] || 'application/json';
          fetchOptions.body =
            typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        }
      }
    }

    const start = Date.now();
    try {
      const upstreamRes = await fetch(targetUrl, fetchOptions);
      const upstreamLatency = Date.now() - start;
      const bodyBuffer = Buffer.from(await upstreamRes.arrayBuffer());

      res.setHeader('X-Gateway-Service', service.name);
      res.setHeader('X-Upstream-Latency-Ms', String(upstreamLatency));

      for (const headerName of PASSTHROUGH_RESPONSE_HEADERS) {
        const val = upstreamRes.headers.get(headerName);
        if (val) {
          res.setHeader(headerName, val);
        }
      }

      if (upstreamRes.status >= 500) {
        recordServiceFailure(service.name, `Upstream returned HTTP ${upstreamRes.status}`, false);
        if (req.gatewayMeta) {
          req.gatewayMeta.errorMessage = `Upstream ${service.label} error (HTTP ${upstreamRes.status})`;
        }
      } else {
        recordServiceSuccess(service.name, upstreamLatency);
      }

      if (bodyBuffer.length === 0) {
        return res.status(upstreamRes.status).end();
      }
      return res.status(upstreamRes.status).send(bodyBuffer);
    } catch (error) {
      const latency = Date.now() - start;

      if (error.name === 'AbortError') {
        const msg = `Gateway timeout after ${requestedTimeout}ms waiting for ${service.label}`;
        recordServiceFailure(service.name, msg, false, !usedShortCustomTimeout);
        if (req.gatewayMeta) req.gatewayMeta.errorMessage = msg;

        return res.status(504).json({
          success: false,
          error: msg,
          code: 'GATEWAY_TIMEOUT',
          service: service.name,
          timeoutMs: requestedTimeout,
          elapsedMs: latency,
          requestId: req.requestId,
        });
      }

      const causeCode = error.cause?.code || error.code || 'UPSTREAM_ERROR';
      const isDown = ['ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'UND_ERR_CONNECT_TIMEOUT'].includes(
        causeCode
      );
      const msg = isDown
        ? `${service.label} is currently unavailable (${causeCode})`
        : `Failed to communicate with ${service.label}: ${error.message}`;

      recordServiceFailure(service.name, msg, isDown);
      if (req.gatewayMeta) req.gatewayMeta.errorMessage = msg;

      return res.status(isDown ? 503 : 502).json({
        success: false,
        error: msg,
        code: isDown ? 'SERVICE_UNAVAILABLE' : 'BAD_GATEWAY',
        service: service.name,
        cause: causeCode,
        requestId: req.requestId,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (unexpected) {
    return next(unexpected);
  }
});

export default router;
