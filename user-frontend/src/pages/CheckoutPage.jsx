import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { ordersApi } from '../services/api';
import { formatINR } from '../utils/currency';

export function CheckoutPage() {
  const { user } = useAuth();
  const { items, subtotal, clearCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [customerName, setCustomerName] = useState(user?.name || '');
  const [shippingAddress, setShippingAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">No items to checkout</h1>
        <Link to="/" className="inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Return to Catalog
        </Link>
      </div>
    );
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const payload = {
        customerName: customerName.trim() || user.name,
        customerEmail: user.email,
        shippingAddress: shippingAddress.trim() || 'Standard Delivery',
        items: items.map((item) => ({
          productId: item.sku || item._id,
          productName: item.name,
          quantity: item.quantity,
          unitPrice: item.price,
        })),
      };

      const res = await ordersApi.create(payload);
      const createdOrder = res.data.data;
      clearCart();
      showToast(`Order ${createdOrder.orderNumber} placed successfully!`, 'success');
      navigate(`/orders/${createdOrder._id}`, { replace: true });
    } catch (err) {
      setError(err.friendlyMessage || 'Could not place order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <Link
        to="/cart"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Cart
      </Link>

      <h1 className="text-2xl font-bold text-slate-900">Checkout</h1>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form
          onSubmit={handlePlaceOrder}
          className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
        >
          <h2 className="text-base font-bold text-slate-900">Shipping &amp; Recipient Details</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Account Email
              </label>
              <input
                type="email"
                disabled
                value={user?.email || ''}
                className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Shipping Address
            </label>
            <textarea
              rows={3}
              required
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Street address, suite, city, postal code..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              Order submission is sent through <code>POST /gateway/orders</code> with your JWT
              token.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? 'Placing Order...' : `Place Order (${formatINR(subtotal)})`}
          </button>
        </form>

        <div className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900">Items in Order</h2>
          <div className="divide-y divide-slate-100 text-xs">
            {items.map((item) => (
              <div key={item._id} className="flex justify-between py-2.5 gap-2">
                <div>
                  <p className="font-semibold text-slate-800">{item.name}</p>
                  <p className="text-slate-400">
                    Qty {item.quantity} × {formatINR(item.price)}
                  </p>
                </div>
                <span className="font-semibold text-slate-900">
                  {formatINR(item.price * item.quantity)}
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-extrabold text-slate-900">
            <span>Total</span>
            <span>{formatINR(subtotal)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
