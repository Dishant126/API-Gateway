import express from 'express';
import {
  getSystemHealth,
  refreshServiceHealth,
  resetCircuitBreaker,
} from '../controllers/serviceController.js';
import { authenticateJWT, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authenticateJWT);
router.get('/health', getSystemHealth);
router.post('/refresh', refreshServiceHealth);
router.post('/:name/refresh', refreshServiceHealth);
router.post('/:name/reset-circuit', requireAdmin, resetCircuitBreaker);

export default router;
