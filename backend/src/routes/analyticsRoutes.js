import express from 'express';
import {
  clearRequestLogs,
  getDashboardAnalytics,
  getRequestLogs,
} from '../controllers/analyticsController.js';
import { authenticateJWT, requireAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authenticateJWT);
router.get('/dashboard', getDashboardAnalytics);
router.get('/logs', getRequestLogs);
router.delete('/logs', requireAdmin, clearRequestLogs);

export default router;
