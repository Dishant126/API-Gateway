import express from 'express';
import {
  createOrder,
  deleteOrder,
  getOrderById,
  listOrders,
  updateOrder,
} from './orderController.js';

const router = express.Router();

router.get('/', listOrders);
router.get('/:id', getOrderById);
router.post('/', createOrder);
router.put('/:id', updateOrder);
router.delete('/:id', deleteOrder);

export default router;
