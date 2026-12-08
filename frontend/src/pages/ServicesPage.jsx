import { useCallback, useEffect, useState } from 'react';
import { Database, RefreshCw, RotateCcw, Server, Shield } from 'lucide-react';
import { servicesApi } from '../services/api';
import { HealthBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';

export function ServicesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await servicesApi.getHealth();
      setHealth(res.data);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to fetch service health', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const handleRefreshAll = async () => {
    setLoading(true);
    try {
      await servicesApi.refreshAll();
      await loadHealth();
      showToast('Service health probes completed', 'success');
    } catch (err) {
      showToast(err.response?.data?.error || 'Health probe failed', 'error');
      setLoading(false);
    }
  };

  const handleResetCircuit = async (name) => {
    try {
      const res = await servicesApi.resetCircuit(name);
      showToast(res.data.message, 'success');
      loadHealth();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to reset circuit breaker', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Services &amp; Infrastructure Health
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Monitor downstream microservices, circuit breakers, MongoDB, and Redis connectivity.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Run Health Probes
        </button>
      </div>

      {/* Gateway & Core Infrastructure */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-indigo-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">API Gateway</h2>
            </div>
            <HealthBadge status={health?.gateway?.status || 'unknown'} />
          </div>
          <dl className="mt-4 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Port</dt>
              <dd className="font-mono">{health?.gateway?.port ?? 5000}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Request Timeout</dt>
              <dd className="font-mono">{health?.gateway?.timeoutMs ?? 5000} ms</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Uptime</dt>
              <dd className="font-mono">{health?.gateway?.uptimeSeconds ?? 0}s</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">MongoDB</h2>
            </div>
            <HealthBadge status={health?.infrastructure?.database?.status || 'unknown'} />
          </div>
          <dl className="mt-4 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Database</dt>
              <dd className="font-mono">{health?.infrastructure?.database?.database || 'api_gateway_db'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Ping Latency</dt>
              <dd className="font-mono">
                {health?.infrastructure?.database?.latencyMs != null
                  ? `${health.infrastructure.database.latencyMs} ms`
                  : 'N/A'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-rose-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Redis</h2>
            </div>
            <HealthBadge status={health?.infrastructure?.redis?.status || 'unknown'} />
          </div>
          <dl className="mt-4 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Endpoint</dt>
              <dd className="font-mono">
                {health?.infrastructure?.redis?.host}:{health?.infrastructure?.redis?.port}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Ping Latency</dt>
              <dd className="font-mono">
                {health?.infrastructure?.redis?.latencyMs != null
                  ? `${health.infrastructure.redis.latencyMs} ms`
                  : 'N/A'}
              </dd>
            </div>
            {health?.infrastructure?.redis?.error && (
              <p className="text-[11px] text-rose-500 pt-1">{health.infrastructure.redis.error}</p>
            )}
          </dl>
        </div>
      </div>

      {/* Microservices */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {(health?.services || []).map((svc) => (
          <div
            key={svc.name}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 flex flex-col justify-between space-y-4"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-indigo-500/10 p-2 text-indigo-600 dark:text-indigo-400">
                    <Server className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {svc.label}
                    </h3>
                    <p className="font-mono text-[11px] text-slate-400">{svc.routePrefix}</p>
                  </div>
                </div>
                <HealthBadge status={svc.status} />
              </div>

              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{svc.description}</p>

              <dl className="mt-4 space-y-1.5 text-xs border-t border-slate-200 dark:border-slate-800 pt-3">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Upstream URL</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">{svc.baseUrl}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Circuit Breaker</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      svc.circuitState === 'CLOSED'
                        ? 'text-emerald-500'
                        : svc.circuitState === 'HALF_OPEN'
                          ? 'text-amber-500'
                          : 'text-rose-500'
                    }`}
                  >
                    {svc.circuitState}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Latency</dt>
                  <dd className="font-mono">
                    {svc.lastLatencyMs != null ? `${svc.lastLatencyMs} ms` : 'Unreachable'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Proxied / Failures</dt>
                  <dd className="font-mono">
                    {svc.totalRequests} / {svc.totalFailures}
                  </dd>
                </div>
              </dl>

              {svc.lastError && (
                <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-[11px] text-rose-600 dark:text-rose-400">
                  {svc.lastError}
                </div>
              )}
            </div>

            {isAdmin && svc.circuitState !== 'CLOSED' && (
              <button
                type="button"
                onClick={() => handleResetCircuit(svc.name)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Circuit Breaker
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
