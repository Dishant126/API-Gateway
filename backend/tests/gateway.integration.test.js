import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/database.js';
import { closeRedis, getRedisClient, isRedisReady } from '../src/config/redis.js';
import { createGatewayApp } from '../src/server.js';
import { startMicroservice } from '../src/services/shared/createServiceApp.js';
import userRoutes from '../src/services/user-service/userRoutes.js';
import productRoutes from '../src/services/product-service/productRoutes.js';
import orderRoutes from '../src/services/order-service/orderRoutes.js';
import { env } from '../src/config/env.js';
import { stopHealthMonitor } from '../src/gateway/serviceRegistry.js';

let servers = [];
let baseUrl = '';
let jwtToken = '';
let rawApiKey = '';
let strictApiKey = '';

before(async () => {
  // Isolate integration test database so dev/seed data is never polluted
  if (!process.env.MONGODB_URI) {
    env.mongoUri = 'mongodb://127.0.0.1:27017/api_gateway_test_db';
  }

  // Use ephemeral ports so tests never collide with running dev servers
  const testGatewayPort = 5500;
  const testUserPort = 5501;
  const testProductPort = 5502;
  const testOrderPort = 5503;

  env.userServiceUrl = `http://127.0.0.1:${testUserPort}`;
  env.productServiceUrl = `http://127.0.0.1:${testProductPort}`;
  env.orderServiceUrl = `http://127.0.0.1:${testOrderPort}`;

  // Point service registry dynamically via direct module state refresh after env update
  const registry = await import('../src/gateway/serviceRegistry.js');
  // Re-initialize baseUrls if needed; wait: serviceRegistry reads env at import time, so update baseUrl on each service
  registry.getService('users').baseUrl = env.userServiceUrl;
  registry.getService('products').baseUrl = env.productServiceUrl;
  registry.getService('orders').baseUrl = env.orderServiceUrl;

  await connectDatabase('TestSuite');
  getRedisClient();

  const u = await startMicroservice({
    name: 'user-service-test',
    port: testUserPort,
    mountPath: '/users',
    router: userRoutes,
  });
  const p = await startMicroservice({
    name: 'product-service-test',
    port: testProductPort,
    mountPath: '/products',
    router: productRoutes,
  });
  const o = await startMicroservice({
    name: 'order-service-test',
    port: testOrderPort,
    mountPath: '/orders',
    router: orderRoutes,
  });

  const app = createGatewayApp();
  const gw = await new Promise((resolve) => {
    const s = app.listen(testGatewayPort, () => resolve(s));
  });

  servers = [u.server, p.server, o.server, gw];
  baseUrl = `http://127.0.0.1:${testGatewayPort}`;

  // Clean any leftover test redis keys
  if (isRedisReady()) {
    const redis = getRedisClient();
    const keys = await redis.keys('ratelimit:*');
    if (keys.length) await redis.del(...keys);
  }
});

after(async () => {
  stopHealthMonitor();
  await Promise.all(
    servers.map((s) => new Promise((resolve) => s.close(() => resolve())))
  );
  await closeRedis();
  if (!process.env.MONGODB_URI && mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase().catch(() => {});
  }
  await mongoose.connection.close();
});

test('1. Health endpoint responds with ok', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
});

test('2. Auth: register/login & obtain JWT token', async () => {
  const uniqueEmail = `test.${Date.now()}@gateway.dev`;
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Integration Test User',
      email: uniqueEmail,
      password: 'Password123!',
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.ok(regData.token);
  jwtToken = regData.token;

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${jwtToken}` },
  });
  assert.equal(meRes.status, 200);
});

test('3. API Key generation & unauthorized request rejection (401)', async () => {
  const unauthRes = await fetch(`${baseUrl}/gateway/products`);
  assert.equal(unauthRes.status, 401);

  const createRes = await fetch(`${baseUrl}/api/keys`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwtToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name: 'Integration Key' }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.ok(created.rawKey.startsWith('gw_live_'));
  rawApiKey = created.rawKey;

  const strictRes = await fetch(`${baseUrl}/api/keys`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwtToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Strict Rate Limit Key',
      rateLimitOverride: {
        enabled: true,
        algorithm: 'sliding_window',
        maxRequests: 3,
        windowSeconds: 30,
      },
    }),
  });
  assert.equal(strictRes.status, 201);
  strictApiKey = (await strictRes.json()).rawKey;
});

test('4. CRUD Routing across User, Product, and Order services + 404 invalid route', async () => {
  // User Service CRUD
  const userPost = await fetch(`${baseUrl}/gateway/users`, {
    method: 'POST',
    headers: { 'x-api-key': rawApiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Test Engineer',
      email: `eng.${Date.now()}@acme.io`,
      department: 'QA',
    }),
  });
  assert.equal(userPost.status, 201);
  const createdUser = (await userPost.json()).data;

  const userPut = await fetch(`${baseUrl}/gateway/users/${createdUser._id}`, {
    method: 'PUT',
    headers: { 'x-api-key': rawApiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'Manager' }),
  });
  assert.equal(userPut.status, 200);
  assert.equal((await userPut.json()).data.role, 'Manager');

  const userDel = await fetch(`${baseUrl}/gateway/users/${createdUser._id}`, {
    method: 'DELETE',
    headers: { 'x-api-key': rawApiKey },
  });
  assert.equal(userDel.status, 200);

  // Product Service CRUD
  const prodPost = await fetch(`${baseUrl}/gateway/products`, {
    method: 'POST',
    headers: { 'x-api-key': rawApiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sku: `TST-${Date.now()}`,
      name: 'Test Appliance',
      category: 'Hardware',
      price: 199.5,
      stock: 15,
    }),
  });
  assert.equal(prodPost.status, 201);
  const createdProd = (await prodPost.json()).data;

  const prodGet = await fetch(`${baseUrl}/gateway/products/${createdProd._id}`, {
    headers: { 'x-api-key': rawApiKey },
  });
  assert.equal(prodGet.status, 200);

  const prodDel = await fetch(`${baseUrl}/gateway/products/${createdProd._id}`, {
    method: 'DELETE',
    headers: { 'x-api-key': rawApiKey },
  });
  assert.equal(prodDel.status, 200);

  // Order Service CRUD
  const ordPost = await fetch(`${baseUrl}/gateway/orders`, {
    method: 'POST',
    headers: { 'x-api-key': rawApiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Test Buyer',
      customerEmail: 'buyer@acme.io',
      items: [{ productId: 'TST-1', productName: 'Test Appliance', quantity: 2, unitPrice: 50 }],
    }),
  });
  assert.equal(ordPost.status, 201);
  const createdOrder = (await ordPost.json()).data;
  assert.equal(createdOrder.totalAmount, 100);

  const ordDel = await fetch(`${baseUrl}/gateway/orders/${createdOrder._id}`, {
    method: 'DELETE',
    headers: { 'x-api-key': rawApiKey },
  });
  assert.equal(ordDel.status, 200);

  // Invalid route
  const notFoundRes = await fetch(`${baseUrl}/gateway/invalid-service`, {
    headers: { 'x-api-key': rawApiKey },
  });
  assert.equal(notFoundRes.status, 404);
});

test('5. Rate Limiting enforces HTTP 429 and sets X-RateLimit-* headers', async () => {
  for (let i = 1; i <= 3; i += 1) {
    const res = await fetch(`${baseUrl}/gateway/products`, {
      headers: { 'x-api-key': strictApiKey },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('X-RateLimit-Limit'), '3');
    assert.equal(res.headers.get('X-RateLimit-Remaining'), String(3 - i));
  }

  const blockedRes = await fetch(`${baseUrl}/gateway/products`, {
    headers: { 'x-api-key': strictApiKey },
  });
  assert.equal(blockedRes.status, 429);
  assert.ok(blockedRes.headers.get('Retry-After'));
  const body = await blockedRes.json();
  assert.equal(body.code, 'RATE_LIMIT_EXCEEDED');
});

test('6. Failure Handling: Timeout returns 504 & Down Service returns 503', async () => {
  // Timeout test via ?delay=1200 and x-gateway-timeout=300
  const timeoutRes = await fetch(`${baseUrl}/gateway/products?delay=1200`, {
    headers: {
      'x-api-key': rawApiKey,
      'x-gateway-timeout': '300',
    },
  });
  assert.equal(timeoutRes.status, 504);
  const timeoutBody = await timeoutRes.json();
  assert.equal(timeoutBody.code, 'GATEWAY_TIMEOUT');

  // Unavailable service test (point orders temporarily to closed port)
  const registry = await import('../src/gateway/serviceRegistry.js');
  const origUrl = registry.getService('orders').baseUrl;
  registry.getService('orders').baseUrl = 'http://127.0.0.1:5999';

  const downRes = await fetch(`${baseUrl}/gateway/orders`, {
    headers: { 'x-api-key': rawApiKey },
  });
  assert.equal(downRes.status, 503);
  const downBody = await downRes.json();
  assert.equal(downBody.code, 'SERVICE_UNAVAILABLE');

  registry.getService('orders').baseUrl = origUrl;
});

test('7. Token Bucket algorithm & API Key revocation enforcement', async () => {
  const tbKeyRes = await fetch(`${baseUrl}/api/keys`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwtToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Token Bucket Key',
      rateLimitOverride: {
        enabled: true,
        algorithm: 'token_bucket',
        bucketCapacity: 2,
        refillRatePerSec: 0.1,
      },
    }),
  });
  assert.equal(tbKeyRes.status, 201);
  const tbCreated = await tbKeyRes.json();
  const tbRawKey = tbCreated.rawKey;
  const tbKeyId = tbCreated.data._id;

  const r1 = await fetch(`${baseUrl}/gateway/users`, { headers: { 'x-api-key': tbRawKey } });
  assert.equal(r1.status, 200);
  assert.match(r1.headers.get('X-RateLimit-Policy') || '', /algo=token_bucket/);

  const r2 = await fetch(`${baseUrl}/gateway/users`, { headers: { 'x-api-key': tbRawKey } });
  assert.equal(r2.status, 200);

  const r3 = await fetch(`${baseUrl}/gateway/users`, { headers: { 'x-api-key': tbRawKey } });
  assert.equal(r3.status, 429);

  // Revoke key and verify 403
  const revokeRes = await fetch(`${baseUrl}/api/keys/${tbKeyId}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${jwtToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(revokeRes.status, 200);

  const afterRevoke = await fetch(`${baseUrl}/gateway/users`, {
    headers: { 'x-api-key': tbRawKey },
  });
  assert.equal(afterRevoke.status, 403);
});

test('8. Request logs, Analytics & System Health capture real gateway traffic', async () => {
  // Give async RequestLog.create a short moment to flush
  await new Promise((r) => setTimeout(r, 250));

  const analyticsRes = await fetch(`${baseUrl}/api/analytics/dashboard?range=24h`, {
    headers: { Authorization: `Bearer ${jwtToken}` },
  });
  assert.equal(analyticsRes.status, 200);
  const analytics = await analyticsRes.json();
  assert.ok(analytics.summary.totalRequests >= 12);
  assert.ok(analytics.summary.blockedRequests >= 2);
  assert.ok(analytics.summary.failedRequests >= 2);

  const logsRes = await fetch(`${baseUrl}/api/analytics/logs?page=1&limit=10`, {
    headers: { Authorization: `Bearer ${jwtToken}` },
  });
  assert.equal(logsRes.status, 200);
  const logsBody = await logsRes.json();
  assert.ok(logsBody.data.length > 0);

  const healthRes = await fetch(`${baseUrl}/api/services/health`, {
    headers: { Authorization: `Bearer ${jwtToken}` },
  });
  assert.equal(healthRes.status, 200);
  const healthBody = await healthRes.json();
  assert.equal(healthBody.infrastructure.database.status, 'healthy');
  assert.equal(healthBody.services.length, 3);
});

test('9. API Key scope enforcement & direct microservice access protection', async () => {
  const readOnlyRes = await fetch(`${baseUrl}/api/keys`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwtToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Read-Only Products Key',
      scopes: ['products:read'],
    }),
  });
  assert.equal(readOnlyRes.status, 201);
  const readOnlyKey = (await readOnlyRes.json()).rawKey;

  const allowedGet = await fetch(`${baseUrl}/gateway/products`, {
    headers: { 'x-api-key': readOnlyKey },
  });
  assert.equal(allowedGet.status, 200);

  const deniedWrite = await fetch(`${baseUrl}/gateway/products`, {
    method: 'POST',
    headers: { 'x-api-key': readOnlyKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sku: 'DENY-1', name: 'Denied', category: 'Test', price: 10 }),
  });
  assert.equal(deniedWrite.status, 403);
  assert.equal((await deniedWrite.json()).code, 'INSUFFICIENT_SCOPE');

  const deniedService = await fetch(`${baseUrl}/gateway/users`, {
    headers: { 'x-api-key': readOnlyKey },
  });
  assert.equal(deniedService.status, 403);
  assert.equal((await deniedService.json()).code, 'INSUFFICIENT_SCOPE');

  // Direct call to microservice without X-Gateway-Internal-Secret is rejected
  const directCall = await fetch('http://127.0.0.1:5502/products');
  assert.equal(directCall.status, 403);
  assert.equal((await directCall.json()).code, 'DIRECT_ACCESS_FORBIDDEN');
});
