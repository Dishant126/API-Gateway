import { env } from '../../config/env.js';
import { startMicroservice } from '../shared/createServiceApp.js';
import userRoutes from './userRoutes.js';

startMicroservice({
  name: 'user-service',
  port: env.userServicePort,
  mountPath: '/users',
  router: userRoutes,
}).catch((err) => {
  console.error('[user-service] Failed to start:', err);
  process.exit(1);
});
