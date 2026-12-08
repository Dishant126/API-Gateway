import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeRegex,
  getRequiredScope,
  parseBoundedInt,
  VALID_API_KEY_SCOPES,
} from '../src/utils/validation.js';
import {
  canAttemptRequest,
  getService,
  recordServiceFailure,
  recordServiceSuccess,
} from '../src/gateway/serviceRegistry.js';
import {
  clearMemoryRateLimitFallbacks,
  evaluateMemoryFallback,
} from '../src/middleware/rateLimiter.js';
import { env } from '../src/config/env.js';

beforeEach(() => {
  clearMemoryRateLimitFallbacks();
  const svc = getService('users');
  svc.circuitState = 'CLOSED';
  svc.halfOpenInFlight = false;
  svc.consecutiveFailures = 0;
  svc.openedAt = null;
  svc.totalFailures = 0;
  svc.totalRequests = 0;
});

test('escapeRegex escapes regex metacharacters safely', () => {
  assert.equal(escapeRegex('a.b+c*(d)?[e]'), 'a\\.b\\+c\\*\\(d\\)\\?\\[e\\]');
  assert.equal(escapeRegex('normal-text_123'), 'normal-text_123');
});

test('parseBoundedInt clamps values to [min, max] with fallback', () => {
  assert.equal(parseBoundedInt('25', 10, 1, 100), 25);
  assert.equal(parseBoundedInt('0', 10, 1, 100), 1);
  assert.equal(parseBoundedInt('999', 10, 1, 100), 100);
  assert.equal(parseBoundedInt('abc', 10, 1, 100), 10);
});

test('getRequiredScope maps service + HTTP method to read/write scope', () => {
  assert.equal(getRequiredScope('users', 'GET'), 'users:read');
  assert.equal(getRequiredScope('users', 'HEAD'), 'users:read');
  assert.equal(getRequiredScope('products', 'POST'), 'products:write');
  assert.equal(getRequiredScope('orders', 'PATCH'), 'orders:write');
  assert.equal(getRequiredScope('orders', 'DELETE'), 'orders:write');
  assert.ok(VALID_API_KEY_SCOPES.has('users:read'));
});

test('Circuit breaker opens on threshold, gates HALF_OPEN to single probe, and closes on success', () => {
  const origThreshold = env.circuitBreakerThreshold;
  const origResetMs = env.circuitBreakerResetMs;
  env.circuitBreakerThreshold = 2;
  env.circuitBreakerResetMs = 50;

  try {
    // Non-circuit-counting failure (e.g. short client custom timeout) does not trip circuit
    recordServiceFailure('users', 'Short client timeout', false, false);
    recordServiceFailure('users', 'Short client timeout', false, false);
    assert.equal(getService('users').circuitState, 'CLOSED');

    // Real failures trip circuit
    recordServiceFailure('users', 'Down 1', true);
    assert.equal(getService('users').circuitState, 'CLOSED');
    recordServiceFailure('users', 'Down 2', true);
    assert.equal(getService('users').circuitState, 'OPEN');
    assert.equal(canAttemptRequest('users').allowed, false);

    // Move openedAt back to simulate reset window elapsing
    getService('users').openedAt = Date.now() - 100;

    // First request transitions OPEN -> HALF_OPEN and holds probe lock
    const probe = canAttemptRequest('users');
    assert.equal(probe.allowed, true);
    assert.equal(probe.isHalfOpenProbe, true);
    assert.equal(getService('users').circuitState, 'HALF_OPEN');

    // Concurrent second request while probe is in flight is rejected
    const concurrent = canAttemptRequest('users');
    assert.equal(concurrent.allowed, false);
    assert.match(concurrent.reason, /HALF_OPEN/);

    // Probe failure immediately re-opens circuit
    recordServiceFailure('users', 'Probe failed', true);
    assert.equal(getService('users').circuitState, 'OPEN');

    // Advance reset window again, probe succeeds -> CLOSED
    getService('users').openedAt = Date.now() - 100;
    assert.equal(canAttemptRequest('users').allowed, true);
    recordServiceSuccess('users', 12);
    assert.equal(getService('users').circuitState, 'CLOSED');
    assert.equal(getService('users').consecutiveFailures, 0);
  } finally {
    env.circuitBreakerThreshold = origThreshold;
    env.circuitBreakerResetMs = origResetMs;
  }
});

test('Memory fallback enforces sliding window and token bucket accurately', () => {
  const swPolicy = { algorithm: 'sliding_window', maxRequests: 2, windowSeconds: 10 };
  const t0 = 1_000_000;

  const r1 = evaluateMemoryFallback('sw:test', swPolicy, t0);
  const r2 = evaluateMemoryFallback('sw:test', swPolicy, t0 + 100);
  const r3 = evaluateMemoryFallback('sw:test', swPolicy, t0 + 200);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSec >= 1);

  // After window expires, requests are allowed again
  const r4 = evaluateMemoryFallback('sw:test', swPolicy, t0 + 10_500);
  assert.equal(r4.allowed, true);

  const tbPolicy = { algorithm: 'token_bucket', bucketCapacity: 2, refillRatePerSec: 1 };
  assert.equal(evaluateMemoryFallback('tb:test', tbPolicy, t0).allowed, true);
  assert.equal(evaluateMemoryFallback('tb:test', tbPolicy, t0).allowed, true);
  assert.equal(evaluateMemoryFallback('tb:test', tbPolicy, t0).allowed, false);
  // 1.1s later -> 1 token refilled
  assert.equal(evaluateMemoryFallback('tb:test', tbPolicy, t0 + 1100).allowed, true);
});
