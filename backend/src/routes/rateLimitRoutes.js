import express from 'express';
import {
  getRateLimitConfigs,
  inspectRedisBuckets,
  resetRedisBuckets,
  updateRateLimitConfig,
} from '../controllers/rateLimitController.js';
import { authenticateJWT, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authenticateJWT);
router.get('/', getRateLimitConfigs);
router.put('/:key', requireAdmin, updateRateLimitConfig);
router.get('/redis/buckets', inspectRedisBuckets);
router.post('/redis/reset', requireAdmin, resetRedisBuckets);

export default router;
