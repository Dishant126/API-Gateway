import express from 'express';
import axios from 'axios';
import { env } from '../config/env.js';
import {
  canAttemptRequest,
  getService,
  recordServiceFailure,
  recordServiceSuccess,
} from './serviceRegistry.js';

const router = express.Router();

const SUPPORTED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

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

    const timeoutMs = Number.parseInt(req.headers['x-gateway-timeout'], 10) || env.gatewayTimeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(Math.max(timeoutMs, 200), 30000));

    const forwardHeaders = {
      Accept: req.headers.accept || 'application/json',
      'X-Request-Id': req.requestId,
      'X-Forwarded-For': req.ip || req.socket?.remoteAddress || '127.0.0.1',
      'X-Gateway-Auth-Type': req.authType || 'none',
    };

    if (req.user) {
      forwardHeaders['X-Gateway-User-Id'] = String(req.user._id);
      forwardHeaders['X-Gateway-User-Email'] = req.user.email;
      forwardHeaders['X-Gateway-User-Role'] = req.user.role;
    }
    if (req.apiKey) {
      forwardHeaders['X-Gateway-Api-Key-Id'] = String(req.apiKey._id);
    }

    const axiosConfig = {
      method: req.method,
      url: targetUrl,
      headers: forwardHeaders,
      signal: controller.signal,
      timeout: Math.min(Math.max(timeoutMs, 200), 30000),
      validateStatus: () => true,
      responseType: 'text',
      transformResponse: [(data) => data],
    };

    if (!['GET', 'HEAD'].includes(req.method) && req.body !== undefined) {
      const hasBody =
        typeof req.body === 'object' ? Object.keys(req.body).length > 0 : Boolean(req.body);
      if (hasBody) {
        forwardHeaders['Content-Type'] = 'application/json';
        axiosConfig.data = req.body;
      }
    }

    const start = Date.now();
    try {
      const upstreamRes = await axios(axiosConfig);
      const upstreamLatency = Date.now() - start;
      const contentType = String(upstreamRes.headers['content-type'] || '');
      const rawText = upstreamRes.data ?? '';

      res.setHeader('X-Gateway-Service', service.name);
      res.setHeader('X-Upstream-Latency-Ms', String(upstreamLatency));

      if (upstreamRes.status >= 500) {
        recordServiceFailure(service.name, `Upstream returned HTTP ${upstreamRes.status}`, false);
        if (req.gatewayMeta) {
          req.gatewayMeta.errorMessage = `Upstream ${service.label} error (HTTP ${upstreamRes.status})`;
        }
      } else {
        recordServiceSuccess(service.name, upstreamLatency);
      }

      if (contentType.includes('application/json') && typeof rawText === 'string' && rawText) {
        try {
          const parsed = JSON.parse(rawText);
          return res.status(upstreamRes.status).json(parsed);
        } catch {
          return res.status(upstreamRes.status).send(rawText);
        }
      }

      return res.status(upstreamRes.status).send(rawText);
    } catch (error) {
      const latency = Date.now() - start;

      if (
        error.name === 'CanceledError' ||
        error.name === 'AbortError' ||
        error.code === 'ERR_CANCELED' ||
        error.code === 'ECONNABORTED'
      ) {
        const msg = `Gateway timeout after ${timeoutMs}ms waiting for ${service.label}`;
        recordServiceFailure(service.name, msg, false);
        if (req.gatewayMeta) req.gatewayMeta.errorMessage = msg;

        return res.status(504).json({
          success: false,
          error: msg,
          code: 'GATEWAY_TIMEOUT',
          service: service.name,
          timeoutMs,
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
