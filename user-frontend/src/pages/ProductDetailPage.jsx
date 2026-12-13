import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Minus, Plus, ShieldCheck, ShoppingCart } from 'lucide-react';
import { productsApi } from '../services/api';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { ProductVisual } from '../components/ProductVisual';
import { formatINR } from '../utils/currency';

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addItem } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await productsApi.getById(id);
        if (active) setProduct(res.data.data);
      } catch (err) {
        if (active) setError(err.friendlyMessage || 'Product could not be loaded');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-sm text-rose-700">
          {error || 'Product not found'}
        </div>
        <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600">
          <ArrowLeft className="h-4 w-4" />
          Back to Catalog
        </Link>
      </div>
    );
  }

  const outOfStock = product.stock <= 0;

  const handleAdd = (goToCart = false) => {
    addItem(product, quantity);
    showToast(`Added ${quantity} × "${product.name}" to cart`, 'success');
    if (goToCart) navigate('/cart');
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Catalog
      </Link>

      <div className="grid grid-cols-1 gap-8 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 md:grid-cols-2 shadow-sm">
        <div className="overflow-hidden rounded-2xl border border-slate-100">
          <ProductVisual product={product} className="h-72 sm:h-full min-h-[280px]" />
        </div>

        <div className="flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                {product.category}
              </span>
              <span className="font-mono text-xs text-slate-400">SKU: {product.sku}</span>
            </div>

            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {product.name}
            </h1>

            <p className="text-3xl font-extrabold text-slate-900">
              {formatINR(product.price)}
            </p>

            <p className="text-sm text-slate-600 leading-relaxed">
              {product.description || 'Enterprise hardware module served via Product Service.'}
            </p>

            <div className="flex items-center gap-2 text-xs">
              <CheckCircle2
                className={`h-4 w-4 ${outOfStock ? 'text-rose-500' : 'text-emerald-500'}`}
              />
              <span className={outOfStock ? 'font-semibold text-rose-600' : 'text-slate-700'}>
                {outOfStock
                  ? 'Currently out of stock'
                  : `${product.stock} unit(s) available (${product.status.replace('_', ' ')})`}
              </span>
            </div>
          </div>

          <div className="space-y-4 border-t border-slate-100 pt-5">
            {!outOfStock && (
              <div className="flex items-center gap-4">
                <span className="text-xs font-semibold text-slate-700">Quantity</span>
                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="p-2 text-slate-600 hover:text-slate-900"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-10 text-center text-sm font-semibold">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(product.stock, q + 1))}
                    className="p-2 text-slate-600 hover:text-slate-900"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => handleAdd(false)}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
              >
                <ShoppingCart className="h-4 w-4" />
                Add to Cart
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => handleAdd(true)}
                className="flex-1 rounded-xl border border-indigo-600 px-5 py-3 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
              >
                Buy Now
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              Fetched live via <code className="text-slate-600">GET /gateway/products/{product._id}</code>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
