import { Product } from '../../models/Product.js';
import { AppError, asyncHandler } from '../../middleware/errorHandler.js';

function computeProductStatus(stock) {
  if (stock <= 0) return 'out_of_stock';
  if (stock <= 10) return 'low_stock';
  return 'in_stock';
}

export const listProducts = asyncHandler(async (req, res) => {
  const { category, status, search } = req.query;
  const filter = {};
  if (category) filter.category = category;
  if (status) filter.status = status;
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { sku: { $regex: search, $options: 'i' } },
    ];
  }

  const products = await Product.find(filter).sort({ createdAt: -1 }).lean();
  res.json({
    success: true,
    service: 'product-service',
    count: products.length,
    data: products,
  });
});

export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id).lean();
  if (!product) {
    throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  }
  res.json({ success: true, service: 'product-service', data: product });
});

export const createProduct = asyncHandler(async (req, res) => {
  const { sku, name, category, price, stock = 0, description } = req.body;
  const status = req.body.status || computeProductStatus(Number(stock));
  const product = await Product.create({ sku, name, category, price, stock, status, description });
  res.status(201).json({ success: true, service: 'product-service', data: product });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const allowed = {};
  for (const key of ['sku', 'name', 'category', 'price', 'stock', 'status', 'description']) {
    if (req.body[key] !== undefined) allowed[key] = req.body[key];
  }
  if (allowed.stock !== undefined && allowed.status === undefined) {
    allowed.status = computeProductStatus(Number(allowed.stock));
  }

  const product = await Product.findByIdAndUpdate(req.params.id, allowed, {
    new: true,
    runValidators: true,
  });
  if (!product) {
    throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  }
  res.json({ success: true, service: 'product-service', data: product });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findByIdAndDelete(req.params.id);
  if (!product) {
    throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  }
  res.json({ success: true, service: 'product-service', message: 'Product deleted', data: product });
});
