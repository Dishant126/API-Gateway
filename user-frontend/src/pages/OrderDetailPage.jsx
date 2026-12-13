import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Package, XCircle } from 'lucide-react';
import { ordersApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatINR } from '../utils/currency';

export function OrderDetailPage() {
  const { id } = useParams();
  const { showToast } = useToast();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ordersApi.getById(id);
      setOrder(res.data.data);
    } catch (err) {
      setError(err.friendlyMessage || 'Failed to load order details');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const handleCancelOrder = async () => {
    if (!window.confirm('Cancel this pending order?')) return;
    setCancelling(true);
    try {
      const res = await ordersApi.update(order._id, { status: 'cancelled' });
      setOrder(res.data.data);
      showToast('Order cancelled', 'info');
    } catch (err) {
      showToast(err.friendlyMessage || 'Failed to cancel order', 'error');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error || 'Order not found'}
        </div>
        <Link to="/orders" className="text-sm font-semibold text-indigo-600 hover:underline">
          ← Back to My Orders
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <Link
        to="/orders"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to My Orders
      </Link>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <Package className="h-5 w-5 text-indigo-600" />
              <h1 className="font-mono text-xl font-bold text-slate-900">{order.orderNumber}</h1>
              <span className="rounded-full bg-indigo-50 px-3 py-0.5 text-xs font-semibold capitalize text-indigo-700">
                {order.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Placed on {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>

          {order.status === 'pending' && (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancelOrder}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <XCircle className="h-4 w-4" />
              {cancelling ? 'Cancelling...' : 'Cancel Order'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
          <div className="rounded-xl bg-slate-50 p-4 space-y-1">
            <p className="font-semibold text-slate-700">Customer</p>
            <p className="text-slate-900 font-medium">{order.customerName}</p>
            <p className="text-slate-500">{order.customerEmail}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 space-y-1">
            <p className="font-semibold text-slate-700 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-indigo-600" />
              Shipping Address
            </p>
            <p className="text-slate-900">{order.shippingAddress}</p>
          </div>
        </div>

        <div>
          <h2 className="mb-3 text-sm font-bold text-slate-900">Order Items</h2>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">SKU / ID</th>
                  <th className="px-4 py-3 font-medium text-right">Qty</th>
                  <th className="px-4 py-3 font-medium text-right">Unit Price</th>
                  <th className="px-4 py-3 font-medium text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(order.items || []).map((item, idx) => (
                  <tr key={`${item.productId}-${idx}`}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{item.productName}</td>
                    <td className="px-4 py-3 font-mono text-slate-500">{item.productId}</td>
                    <td className="px-4 py-3 text-right">{item.quantity}</td>
                    <td className="px-4 py-3 text-right">{formatINR(item.unitPrice)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatINR(item.quantity * item.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <div className="text-right">
            <span className="text-xs text-slate-500">Order Total</span>
            <p className="text-2xl font-extrabold text-slate-900">
              {formatINR(order.totalAmount)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
