import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
} from 'lucide-react';
import { productsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { ProductVisual } from '../components/ProductVisual';
import { formatINR } from '../utils/currency';

const HAS_ENV_KEY = Boolean(import.meta.env.VITE_GATEWAY_API_KEY);

export function HomePage() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { addItem } = useCart();
  const { showToast } = useToast();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [stockFilter, setStockFilter] = useState('all');

  const canQueryGateway = isAuthenticated || HAS_ENV_KEY;

  const fetchProducts = useCallback(async () => {
    if (!canQueryGateway) return;
    setLoading(true);
    setError('');
    try {
      const res = await productsApi.list();
      setProducts(res.data.data || []);
    } catch (err) {
      setError(err.friendlyMessage || 'Failed to fetch products from API Gateway');
    } finally {
      setLoading(false);
    }
  }, [canQueryGateway]);

  useEffect(() => {
    if (!authLoading && canQueryGateway) {
      fetchProducts();
    }
  }, [authLoading, canQueryGateway, fetchProducts]);

  const categories = useMemo(() => {
    const unique = new Set(products.map((p) => p.category).filter(Boolean));
    return ['All', ...Array.from(unique)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (stockFilter === 'in_stock' && p.stock <= 0) return false;
      if (stockFilter === 'low_stock' && p.status !== 'low_stock') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          p.name?.toLowerCase().includes(q) ||
          p.sku?.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [products, category, stockFilter, search]);

  const handleAddToCart = (product) => {
    if (product.stock <= 0) {
      showToast('This product is currently out of stock', 'error');
      return;
    }
    addItem(product, 1);
    showToast(`Added "${product.name}" to cart`, 'success');
  };

  return (
    <div className="space-y-10 pb-14">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-slate-900 text-white">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-600/30 via-slate-900 to-cyan-500/20" />
        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="max-w-2xl space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium text-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
              Live Microservices Storefront · Routed via API Gateway (:5000)
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              Edge &amp; Cloud Infrastructure Hardware
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Browse real inventory from the Product Service, manage your profile in the User
              Service, and place verified orders through the Order Service — all authenticated,
              rate-limited, and logged through the centralized API Gateway.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 shadow-lg shadow-indigo-600/25"
              >
                Browse Products
                <ArrowRight className="h-4 w-4" />
              </a>
              {!isAuthenticated && (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/20"
                >
                  Sign in to Shop
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Section */}
      <section id="catalog" className="mx-auto max-w-7xl px-4 sm:px-6 space-y-6">
        {!authLoading && !canQueryGateway ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-12 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Sign in to access the protected Product Catalog
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-500">
              The API Gateway enforces JWT or API Key authentication on all{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">/gateway/products</code>{' '}
              requests. Sign in or create an account to fetch live products from the Product
              Service.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
              >
                Sign in
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Create Account
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Search & Filters */}
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between shadow-sm">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products by name, SKU, or description..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                        category === cat
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <select
                  value={stockFilter}
                  onChange={(e) => setStockFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">All Availability</option>
                  <option value="in_stock">In Stock Only</option>
                  <option value="low_stock">Low Stock</option>
                </select>

                <button
                  type="button"
                  onClick={fetchProducts}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={fetchProducts}
                  className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Product Grid */}
            {loading ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="h-44 rounded-xl bg-slate-200" />
                    <div className="mt-4 h-4 w-2/3 rounded bg-slate-200" />
                    <div className="mt-2 h-3 w-full rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                No products match your current search or filter criteria.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredProducts.map((product) => {
                  const outOfStock = product.stock <= 0;
                  return (
                    <article
                      key={product._id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md"
                    >
                      <Link to={`/products/${product._id}`} className="block overflow-hidden">
                        <ProductVisual
                          product={product}
                          className="h-44 transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </Link>

                      <div className="flex flex-1 flex-col p-5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-indigo-600">{product.category}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              outOfStock
                                ? 'bg-rose-50 text-rose-700'
                                : product.status === 'low_stock'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {outOfStock ? 'Out of stock' : `${product.stock} in stock`}
                          </span>
                        </div>

                        <Link
                          to={`/products/${product._id}`}
                          className="mt-2 text-base font-bold text-slate-900 hover:text-indigo-600 line-clamp-1"
                        >
                          {product.name}
                        </Link>

                        <p className="mt-1.5 flex-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                          {product.description || 'Enterprise-grade infrastructure component.'}
                        </p>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                          <span className="text-lg font-extrabold text-slate-900">
                            {formatINR(product.price)}
                          </span>

                          <div className="flex items-center gap-2">
                            <Link
                              to={`/products/${product._id}`}
                              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Details
                            </Link>
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => handleAddToCart(product)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                            >
                              <ShoppingCart className="h-3.5 w-3.5" />
                              Add
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-center gap-2 pt-2 text-xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <span>
                Showing {filteredProducts.length} real product(s) fetched via{' '}
                <code>GET /gateway/products</code>
              </span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
