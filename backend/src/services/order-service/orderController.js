import crypto from 'crypto';
import { Order } from '../../models/Order.js';
import { AppError, asyncHandler } from '../../middleware/errorHandler.js';
import { parseBoundedInt } from '../../utils/validation.js';

export const listOrders = asyncHandler(async (req, res) => {
  const { status, customerEmail } = req.query;
  const page = parseBoundedInt(req.query.page, 1, 1, 10000);
  const limit = parseBoundedInt(req.query.limit, 50, 1, 200);

  const filter = {};
  if (status) filter.status = status;
  if (customerEmail) filter.customerEmail = String(customerEmail).toLowerCase().trim();

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
  ]);

  res.json({
    success: true,
    service: 'order-service',
    count: orders.length,
    total,
    page,
    limit,
    data: orders,
  });
});

export const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).lean();
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }
  res.json({ success: true, service: 'order-service', data: order });
});

export const createOrder = asyncHandler(async (req, res) => {
  const { customerName, customerEmail, items, status, shippingAddress } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Order must contain at least one item', 400, 'INVALID_ORDER_ITEMS');
  }

  const totalAmount = items.reduce(
    (sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0),
    0
  );

  const orderNumber =
    req.body.orderNumber ||
    `ORD-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const order = await Order.create({
    orderNumber,
    customerName,
    customerEmail,
    items,
    totalAmount: Math.round(totalAmount * 100) / 100,
    status: status || 'pending',
    shippingAddress,
  });

  res.status(201).json({ success: true, service: 'order-service', data: order });
});

export const updateOrder = asyncHandler(async (req, res) => {
  const allowed = {};
  for (const key of ['customerName', 'customerEmail', 'items', 'status', 'shippingAddress']) {
    if (req.body[key] !== undefined) allowed[key] = req.body[key];
  }
  if (Array.isArray(allowed.items)) {
    allowed.totalAmount =
      Math.round(
        allowed.items.reduce(
          (sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0),
          0
        ) * 100
      ) / 100;
  }

  const order = await Order.findByIdAndUpdate(req.params.id, allowed, {
    new: true,
    runValidators: true,
  });
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }
  res.json({ success: true, service: 'order-service', data: order });
});

export const deleteOrder = asyncHandler(async (req, res) => {
  const order = await Order.findByIdAndDelete(req.params.id);
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }
  res.json({ success: true, service: 'order-service', message: 'Order deleted', data: order });
});
