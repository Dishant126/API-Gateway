import { env } from '../../config/env.js';
import { startMicroservice } from '../shared/createServiceApp.js';
import productRoutes from './productRoutes.js';

startMicroservice({
  name: 'product-service',
  port: env.productServicePort,
  mountPath: '/products',
  router: productRoutes,
}).catch((err) => {
  console.error('[product-service] Failed to start:', err);
  process.exit(1);
});
