import express from 'express';
import {
  createApiKey,
  deleteApiKey,
  listApiKeys,
  updateApiKey,
} from '../controllers/apiKeyController.js';
import { authenticateJWT } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authenticateJWT);
router.get('/', listApiKeys);
router.post('/', createApiKey);
router.put('/:id', updateApiKey);
router.delete('/:id', deleteApiKey);

export default router;
