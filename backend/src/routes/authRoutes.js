import express from 'express';
import { getMe, login, register } from '../controllers/authController.js';
import { authenticateJWT } from '../middleware/authMiddleware.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.get('/me', authenticateJWT, getMe);

export default router;
