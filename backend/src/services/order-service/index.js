import { env } from '../../config/env.js';
import { startMicroservice } from '../shared/createServiceApp.js';
import orderRoutes from './orderRoutes.js';

startMicroservice({
  name: 'order-service',
  port: env.orderServicePort,
  mountPath: '/orders',
  router: orderRoutes,
}).catch((err) => {
  console.error('[order-service] Failed to start:', err);
  process.exit(1);
});
