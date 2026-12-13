import crypto from 'crypto';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { ApiKey } from '../models/ApiKey.js';
import { RateLimitConfig } from '../models/RateLimitConfig.js';
import { ServiceUser } from '../models/ServiceUser.js';
import { Product } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { RequestLog } from '../models/RequestLog.js';

async function seed() {
  await connectDatabase('Seed');

  console.log('[Seed] Creating demo admin & developer users...');
  let admin = await User.findOne({ email: 'admin@gateway.dev' });
  if (!admin) {
    admin = await User.create({
      name: 'Dishant Bajaj (Admin)',
      email: 'admin@gateway.dev',
      password: 'Password123!',
      role: 'admin',
      isActive: true,
    });
  } else if (admin.name !== 'Dishant Bajaj (Admin)') {
    admin.name = 'Dishant Bajaj (Admin)';
    await admin.save();
  }

  let developer = await User.findOne({ email: 'dev@gateway.dev' });
  if (!developer) {
    developer = await User.create({
      name: 'Dishant Bajaj',
      email: 'dev@gateway.dev',
      password: 'Password123!',
      role: 'developer',
      isActive: true,
    });
  } else if (developer.name !== 'Dishant Bajaj') {
    developer.name = 'Dishant Bajaj';
    await developer.save();
  }

  console.log('[Seed] Creating deterministic demo API key & strict test key...');
  const demoRawKey = 'gw_live_demo_admin_key_1234567890abcdef12345678';
  const demoKeyHash = ApiKey.hashRawKey(demoRawKey);
  await ApiKey.updateOne(
    { keyHash: demoKeyHash },
    {
      $setOnInsert: {
        name: 'Primary Dashboard & Postman Key',
        keyHash: demoKeyHash,
        keyPrefix: `${demoRawKey.slice(0, 14)}...${demoRawKey.slice(-4)}`,
        userId: admin._id,
        isActive: true,
        rateLimitOverride: { enabled: false },
      },
    },
    { upsert: true }
  );

  const strictRawKey = 'gw_live_strict_burst_test_9876543210fedcba9876';
  const strictKeyHash = ApiKey.hashRawKey(strictRawKey);
  await ApiKey.updateOne(
    { keyHash: strictKeyHash },
    {
      $setOnInsert: {
        name: 'Burst Test Key (5 req / 30s)',
        keyHash: strictKeyHash,
        keyPrefix: `${strictRawKey.slice(0, 14)}...${strictRawKey.slice(-4)}`,
        userId: developer._id,
        isActive: true,
        rateLimitOverride: {
          enabled: true,
          algorithm: 'sliding_window',
          maxRequests: 5,
          windowSeconds: 30,
          bucketCapacity: 5,
          refillRatePerSec: 0.2,
        },
      },
    },
    { upsert: true }
  );

  console.log('[Seed] Ensuring rate limit configurations...');
  const configs = [
    {
      key: 'global',
      scope: 'global',
      serviceName: null,
      enabled: true,
      algorithm: env.defaultRateLimitAlgorithm,
      maxRequests: env.defaultRateLimitMax,
      windowSeconds: env.defaultRateLimitWindowSec,
      bucketCapacity: env.defaultTokenBucketCapacity,
      refillRatePerSec: env.defaultTokenBucketRefillPerSec,
      updatedBy: admin._id,
    },
    {
      key: 'service:users',
      scope: 'service',
      serviceName: 'users',
      enabled: false,
      algorithm: 'sliding_window',
      maxRequests: 50,
      windowSeconds: 60,
      bucketCapacity: 50,
      refillRatePerSec: 1,
      updatedBy: admin._id,
    },
    {
      key: 'service:products',
      scope: 'service',
      serviceName: 'products',
      enabled: false,
      algorithm: 'sliding_window',
      maxRequests: 80,
      windowSeconds: 60,
      bucketCapacity: 80,
      refillRatePerSec: 1.5,
      updatedBy: admin._id,
    },
    {
      key: 'service:orders',
      scope: 'service',
      serviceName: 'orders',
      enabled: false,
      algorithm: 'token_bucket',
      maxRequests: 30,
      windowSeconds: 60,
      bucketCapacity: 30,
      refillRatePerSec: 0.5,
      updatedBy: admin._id,
    },
  ];
  for (const cfg of configs) {
    await RateLimitConfig.updateOne({ key: cfg.key }, { $setOnInsert: cfg }, { upsert: true });
  }

  console.log('[Seed] Seeding User, Product, and Order microservice records...');
  const seededServiceUsers = [
    { fullName: 'Dishant Bajaj', email: 'dev@gateway.dev', department: 'Platform', role: 'Director', status: 'active' },
    { fullName: 'Dishant Bajaj', email: 'dishant.security@acme.io', department: 'Security', role: 'Manager', status: 'active' },
    { fullName: 'Dishant Bajaj', email: 'dishant.eng@acme.io', department: 'Engineering', role: 'Member', status: 'active' },
    { fullName: 'Dishant Bajaj', email: 'dishant.data@acme.io', department: 'Data', role: 'Member', status: 'inactive' },
  ];
  await ServiceUser.deleteMany({ email: { $in: ['aarav.patel@acme.io', 'elena.r@acme.io', 'm.vance@acme.io', 'sofia.chen@acme.io'] } });
  for (const su of seededServiceUsers) {
    await ServiceUser.updateOne({ email: su.email }, { $set: su }, { upsert: true });
  }

  const seededProducts = [
    { sku: 'GW-PRO-100', name: 'Edge Compute Node X1', category: 'Hardware', price: 42999, stock: 42, status: 'in_stock', description: 'High-throughput edge inference appliance' },
    { sku: 'GW-NET-204', name: '10G Fiber Transceiver', category: 'Networking', price: 7499, stock: 8, status: 'low_stock', description: 'SFP+ optical module for low-latency links' },
    { sku: 'GW-SEC-310', name: 'Hardware HSM Key Vault', category: 'Security', price: 109999, stock: 15, status: 'in_stock', description: 'FIPS 140-3 compliant cryptographic module' },
    { sku: 'GW-STR-405', name: 'NVMe Telemetry Array 4TB', category: 'Storage', price: 28999, stock: 0, status: 'out_of_stock', description: 'Enterprise write-intensive NVMe drive' },
  ];
  for (const prod of seededProducts) {
    await Product.updateOne({ sku: prod.sku }, { $set: prod }, { upsert: true });
  }

  const seededOrders = [
    {
      orderNumber: 'ORD-100241',
      customerName: 'Dishant Bajaj',
      customerEmail: 'dev@gateway.dev',
      items: [{ productId: 'GW-PRO-100', productName: 'Edge Compute Node X1', quantity: 2, unitPrice: 42999 }],
      totalAmount: 85998,
      status: 'delivered',
      shippingAddress: 'Bengaluru Tech Park, Tower B',
    },
    {
      orderNumber: 'ORD-100242',
      customerName: 'Dishant Bajaj',
      customerEmail: 'dev@gateway.dev',
      items: [
        { productId: 'GW-SEC-310', productName: 'Hardware HSM Key Vault', quantity: 1, unitPrice: 109999 },
        { productId: 'GW-NET-204', productName: '10G Fiber Transceiver', quantity: 4, unitPrice: 7499 },
      ],
      totalAmount: 139995,
      status: 'processing',
      shippingAddress: 'Gurugram Cyber Hub, Tower C',
    },
  ];
  for (const ord of seededOrders) {
    await Order.updateOne({ orderNumber: ord.orderNumber }, { $set: ord }, { upsert: true });
  }

  // Seed historical request logs ONLY if RequestLog collection is empty so dashboard charts show rich initial state
  const logsCount = await RequestLog.countDocuments();
  if (logsCount === 0) {
    console.log('[Seed] Seeding initial telemetry logs for empty database...');
    const now = Date.now();
    const samplePaths = [
      { path: '/gateway/users', service: 'users', method: 'GET', statusCode: 200, outcome: 'success' },
      { path: '/gateway/products', service: 'products', method: 'GET', statusCode: 200, outcome: 'success' },
      { path: '/gateway/orders', service: 'orders', method: 'POST', statusCode: 201, outcome: 'success' },
      { path: '/gateway/products', service: 'products', method: 'PUT', statusCode: 200, outcome: 'success' },
      { path: '/gateway/orders', service: 'orders', method: 'GET', statusCode: 429, outcome: 'blocked', errorMessage: 'Rate limit exceeded (sliding_window)' },
      { path: '/gateway/users', service: 'users', method: 'GET', statusCode: 401, outcome: 'unauthorized', errorMessage: 'Invalid API key' },
      { path: '/gateway/payments', service: 'payments', method: 'GET', statusCode: 404, outcome: 'not_found', errorMessage: "No backend service registered for '/gateway/payments'" },
      { path: '/gateway/orders', service: 'orders', method: 'GET', statusCode: 503, outcome: 'failed', errorMessage: 'Order Service is currently unavailable (ECONNREFUSED)' },
    ];

    const seedLogs = [];
    for (let i = 0; i < 48; i++) {
      const hourOffset = Math.floor(i / 4) * 45 * 60 * 1000;
      const sample = samplePaths[i % samplePaths.length];
      seedLogs.push({
        requestId: crypto.randomUUID(),
        method: sample.method,
        path: sample.path,
        service: sample.service,
        statusCode: sample.statusCode,
        outcome: sample.outcome,
        latencyMs: sample.outcome === 'failed' ? 5002 : 14 + (i % 35),
        authType: sample.outcome === 'unauthorized' ? 'none' : 'api_key',
        userId: admin._id,
        userEmail: admin.email,
        apiKeyPrefix: `${demoRawKey.slice(0, 14)}...${demoRawKey.slice(-4)}`,
        clientIp: '127.0.0.1',
        errorMessage: sample.errorMessage || null,
        timestamp: new Date(now - hourOffset - (i % 4) * 5 * 60 * 1000),
      });
    }
    await RequestLog.insertMany(seedLogs);
  }

  console.log('\n[Seed] Completed successfully!');
  console.log('--------------------------------------------------');
  console.log('Admin Login : admin@gateway.dev / Password123!');
  console.log('Dev Login   : dev@gateway.dev   / Password123!');
  console.log(`Demo API Key: ${demoRawKey}`);
  console.log(`Burst Key   : ${strictRawKey} (5 req / 30s)`);
  console.log('--------------------------------------------------');

  await mongoose.connection.close();
}

seed().catch((err) => {
  console.error('[Seed] Failed:', err);
  process.exit(1);
});
