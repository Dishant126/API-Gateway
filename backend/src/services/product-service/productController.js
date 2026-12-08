import { Product } from '../../models/Product.js';
import { AppError, asyncHandler } from '../../middleware/errorHandler.js';
import { escapeRegex, parseBoundedInt } from '../../utils/validation.js';

function computeProductStatus(stock) {
  if (stock <= 0) return 'out_of_stock';
  if (stock <= 10) return 'low_stock';
  return 'in_stock';
}

export const listProducts = asyncHandler(async (req, res) => {
  const { category, status, search } = req.query;
  const page = parseBoundedInt(req.query.page, 1, 1, 10000);
  const limit = parseBoundedInt(req.query.limit, 50, 1, 200);

  const filter = {};
  if (category) filter.category = category;
  if (status) filter.status = status;
  if (search) {
    const safeSearch = escapeRegex(String(search).trim());
    if (safeSearch) {
      filter.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { sku: { $regex: safeSearch, $options: 'i' } },
      ];
    }
  }

  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  res.json({
    success: true,
    service: 'product-service',
    count: products.length,
    total,
    page,
    limit,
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
