import { useCallback, useEffect, useState } from 'react';
import { Database, Gauge, RefreshCw, RotateCcw, Save } from 'lucide-react';
import { rateLimitsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';

export function RateLimitsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [configs, setConfigs] = useState([]);
  const [buckets, setBuckets] = useState([]);
  const [redisConnected, setRedisConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, bucketRes] = await Promise.all([
        rateLimitsApi.list(),
        rateLimitsApi.getRedisBuckets(),
      ]);
      setConfigs(cfgRes.data.data);
      setBuckets(bucketRes.data.buckets || []);
      setRedisConnected(Boolean(bucketRes.data.redisConnected));
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to load rate limit configuration', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateLocalField = (key, field, value) => {
    setConfigs((prev) =>
      prev.map((item) => (item.key === key ? { ...item, [field]: value } : item))
    );
  };

  const handleSave = async (cfg) => {
    setSavingKey(cfg.key);
    try {
      await rateLimitsApi.update(cfg.key, {
        enabled: cfg.enabled,
        algorithm: cfg.algorithm,
        maxRequests: Number(cfg.maxRequests),
        windowSeconds: Number(cfg.windowSeconds),
        bucketCapacity: Number(cfg.bucketCapacity),
        refillRatePerSec: Number(cfg.refillRatePerSec),
      });
      showToast(`Saved rate limit policy "${cfg.key}"`, 'success');
      loadAll();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update rate limit policy', 'error');
    } finally {
      setSavingKey('');
    }
  };

  const handleResetBuckets = async (key = null) => {
    try {
      const res = await rateLimitsApi.resetRedisBuckets(key);
      showToast(res.data.message, 'success');
      loadAll();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to reset Redis counters', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Rate Limit Configuration
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure Redis-backed Sliding Window and Token Bucket policies globally or per service.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {!isAdmin && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-700 dark:text-amber-300">
          You are signed in as a Developer. Modifying global rate limit rules requires Admin role.
        </div>
      )}

      {/* Policy Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {configs.map((cfg) => (
          <div
            key={cfg.key}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="rounded-lg bg-indigo-500/10 p-2 text-indigo-600 dark:text-indigo-400">
                  <Gauge className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white capitalize">
                    {cfg.scope === 'global'
                      ? 'Global Default Policy'
                      : `${cfg.serviceName} Service Override`}
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">{cfg.key}</p>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <span className="text-slate-500 dark:text-slate-400">
                  {cfg.enabled ? 'Enabled' : 'Disabled'}
                </span>
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={cfg.enabled}
                  onChange={(e) => updateLocalField(cfg.key, 'enabled', e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Algorithm
                </label>
                <select
                  disabled={!isAdmin}
                  value={cfg.algorithm}
                  onChange={(e) => updateLocalField(cfg.key, 'algorithm', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="sliding_window">Sliding Window</option>
                  <option value="token_bucket">Token Bucket</option>
                </select>
              </div>

              {cfg.algorithm === 'sliding_window' ? (
                <>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Max Requests
                    </label>
                    <input
                      type="number"
                      min={1}
                      disabled={!isAdmin}
                      value={cfg.maxRequests}
                      onChange={(e) => updateLocalField(cfg.key, 'maxRequests', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Window (Seconds)
                    </label>
                    <input
                      type="number"
                      min={1}
                      disabled={!isAdmin}
                      value={cfg.windowSeconds}
                      onChange={(e) => updateLocalField(cfg.key, 'windowSeconds', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Bucket Capacity
                    </label>
                    <input
                      type="number"
                      min={1}
                      disabled={!isAdmin}
                      value={cfg.bucketCapacity}
                      onChange={(e) => updateLocalField(cfg.key, 'bucketCapacity', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Refill (Tokens / sec)
                    </label>
                    <input
                      type="number"
                      min={0.1}
                      step={0.1}
                      disabled={!isAdmin}
                      value={cfg.refillRatePerSec}
                      onChange={(e) =>
                        updateLocalField(cfg.key, 'refillRatePerSec', e.target.value)
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </>
              )}
            </div>

            {isAdmin && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={savingKey === cfg.key}
                  onClick={() => handleSave(cfg)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingKey === cfg.key ? 'Saving...' : 'Save Policy'}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Live Redis Inspector */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-rose-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Redis Rate-Limit Buckets
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Redis Status:{' '}
                <span className={redisConnected ? 'text-emerald-500 font-medium' : 'text-rose-500'}>
                  {redisConnected ? 'Connected' : 'Disconnected'}
                </span>
              </p>
            </div>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => handleResetBuckets()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Flush All Rate Limit Keys
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3 font-medium">Redis Key</th>
                <th className="px-5 py-3 font-medium">Algorithm</th>
                <th className="px-5 py-3 font-medium">Current State</th>
                <th className="px-5 py-3 font-medium">TTL</th>
                {isAdmin && <th className="px-5 py-3 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {buckets.map((b) => (
                <tr key={b.key}>
                  <td className="px-5 py-3 font-mono text-slate-800 dark:text-slate-200">{b.key}</td>
                  <td className="px-5 py-3 capitalize text-slate-600 dark:text-slate-300">
                    {b.algorithm.replace('_', ' ')}
                  </td>
                  <td className="px-5 py-3 font-mono text-slate-600 dark:text-slate-300">
                    {b.algorithm === 'token_bucket'
                      ? `${b.tokensRemaining} tokens remaining`
                      : `${b.requestsInWindow} reqs in window`}
                  </td>
                  <td className="px-5 py-3 font-mono text-slate-500">{b.ttlSeconds}s</td>
                  {isAdmin && (
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleResetBuckets(b.key)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Reset
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {buckets.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="px-5 py-8 text-center text-slate-400">
                    No active rate limit keys in Redis right now. Send requests via the API Playground to populate Redis buckets.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
