import { useState } from 'react';
import { Play, Zap } from 'lucide-react';
import { executeGatewayCall } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { StatusCodeBadge } from '../components/StatusBadge';
import { useToast } from '../components/Toast';

const PRESETS = [
  { label: 'GET Users', method: 'GET', path: '/gateway/users', body: '' },
  {
    label: 'POST User',
    method: 'POST',
    path: '/gateway/users',
    body: JSON.stringify(
      {
        fullName: 'Dishant Bajaj',
        email: `dishant.${Date.now().toString().slice(-4)}@acme.io`,
        department: 'Platform',
        role: 'Member',
      },
      null,
      2
    ),
  },
  { label: 'GET Products', method: 'GET', path: '/gateway/products', body: '' },
  {
    label: 'POST Product',
    method: 'POST',
    path: '/gateway/products',
    body: JSON.stringify(
      {
        sku: `GW-NEW-${Date.now().toString().slice(-4)}`,
        name: 'Gateway Edge Sensor',
        category: 'IoT',
        price: 10999,
        stock: 25,
      },
      null,
      2
    ),
  },
  { label: 'GET Orders', method: 'GET', path: '/gateway/orders', body: '' },
  {
    label: 'POST Order',
    method: 'POST',
    path: '/gateway/orders',
    body: JSON.stringify(
      {
        customerName: 'Dishant Bajaj',
        customerEmail: 'dishant.bajaj@acme.io',
        items: [
          {
            productId: 'GW-PRO-100',
            productName: 'Edge Compute Node X1',
            quantity: 1,
            unitPrice: 42999,
          },
        ],
        shippingAddress: 'Bengaluru Tech Park',
      },
      null,
      2
    ),
  },
  { label: 'Test 404 Route', method: 'GET', path: '/gateway/unknown-service', body: '' },
  { label: 'Test 504 Timeout', method: 'GET', path: '/gateway/products?delay=6000', body: '' },
];

export function PlaygroundPage() {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [method, setMethod] = useState('GET');
  const [path, setPath] = useState('/gateway/products');
  const [authMode, setAuthMode] = useState('jwt');
  const [apiKey, setApiKey] = useState(
    () => sessionStorage.getItem('gw_last_api_key') || 'gw_live_demo_admin_key_1234567890abcdef12345678'
  );
  const [body, setBody] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [burstResults, setBurstResults] = useState([]);

  const applyPreset = (preset) => {
    setMethod(preset.method);
    setPath(preset.path);
    setBody(preset.body);
  };

  const handleSendSingle = async () => {
    setRunning(true);
    setBurstResults([]);
    try {
      const res = await executeGatewayCall({
        method,
        path,
        authMode,
        apiKey,
        jwtToken: token,
        body,
      });
      setResult(res);
    } catch (err) {
      showToast(err.message || 'Request failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleBurstTest = async () => {
    setRunning(true);
    setBurstResults([]);
    const list = [];
    try {
      for (let i = 1; i <= 10; i += 1) {
        const res = await executeGatewayCall({
          method: 'GET',
          path: path.split('?')[0] || '/gateway/products',
          authMode,
          apiKey,
          jwtToken: token,
        });
        list.push({ index: i, ...res });
        setResult(res);
        setBurstResults([...list]);
      }
      const blockedCount = list.filter((r) => r.status === 429).length;
      showToast(
        `Burst test finished: ${list.length - blockedCount} passed, ${blockedCount} blocked (HTTP 429)`,
        blockedCount > 0 ? 'info' : 'success'
      );
    } catch (err) {
      showToast(err.message || 'Burst test error', 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          API Gateway Playground
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Send live authenticated requests through the Gateway, inspect Redis rate-limit headers, and trigger burst tests.
        </p>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => applyPreset(preset)}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Request Builder */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4">
          <div className="flex gap-2">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:text-white"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
            </select>
            <input
              type="text"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="/gateway/products"
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Authentication Mode
              </label>
              <select
                value={authMode}
                onChange={(e) => setAuthMode(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="jwt">JWT Bearer (Current Session)</option>
                <option value="api_key">API Key (x-api-key header)</option>
                <option value="none">No Auth (Test 401)</option>
              </select>
            </div>

            {authMode === 'api_key' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  API Key Value
                </label>
                <input
                  type="text"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="gw_live_..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>
            )}
          </div>

          {authMode === 'api_key' && (
            <div className="flex flex-wrap gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setApiKey('gw_live_demo_admin_key_1234567890abcdef12345678')}
                className="rounded-md bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-600 dark:text-slate-300 hover:text-indigo-500"
              >
                Use Seeded Admin Key
              </button>
              <button
                type="button"
                onClick={() => setApiKey('gw_live_strict_burst_test_9876543210fedcba9876')}
                className="rounded-md bg-amber-500/10 px-2.5 py-1 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
              >
                Use Burst Test Key (5 req / 30s)
              </button>
            </div>
          )}

          {['POST', 'PUT', 'PATCH'].includes(method) && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                JSON Payload
              </label>
              <textarea
                rows={7}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder='{ "name": "Example" }'
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-white"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              disabled={running}
              onClick={handleSendSingle}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? 'Executing...' : 'Send Request'}
            </button>
            <button
              type="button"
              disabled={running}
              onClick={handleBurstTest}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-60"
            >
              <Zap className="h-3.5 w-3.5" />
              Burst Test (10x Rapid)
            </button>
          </div>
        </div>

        {/* Response Inspector */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Gateway Response
            </h2>
            {result && (
              <div className="flex items-center gap-2 text-xs">
                <StatusCodeBadge code={result.status} />
                <span className="font-mono text-slate-500">{result.elapsedMs} ms</span>
              </div>
            )}
          </div>

          {result ? (
            <>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 font-mono text-[11px]">
                <div>Limit: {result.headers.limit ?? 'N/A'}</div>
                <div>Remaining: {result.headers.remaining ?? 'N/A'}</div>
                <div>Backend: {result.headers.backend ?? 'N/A'}</div>
                <div>Retry-After: {result.headers.retryAfter ?? '-'}</div>
                <div className="col-span-2 truncate">Policy: {result.headers.policy ?? 'N/A'}</div>
              </div>

              <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200">
                {typeof result.data === 'string'
                  ? result.data
                  : JSON.stringify(result.data, null, 2)}
              </pre>
            </>
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              Send a request to inspect status, rate-limit headers, and upstream payload.
            </div>
          )}

          {burstResults.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
              <p className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                Burst Sequence ({burstResults.length}/10)
              </p>
              <div className="grid grid-cols-5 gap-2">
                {burstResults.map((item) => (
                  <div
                    key={item.index}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-center font-mono text-[11px]"
                  >
                    <div className="text-slate-400">#{item.index}</div>
                    <StatusCodeBadge code={item.status} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
