import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  Ban,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { analyticsApi, servicesApi } from '../services/api';
import { StatCard } from '../components/StatCard';
import { HealthBadge, MethodBadge, OutcomeBadge, StatusCodeBadge } from '../components/StatusBadge';

export function OverviewPage() {
  const [range, setRange] = useState('24h');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [health, setHealth] = useState(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [analyticsRes, healthRes] = await Promise.all([
        analyticsApi.getDashboard(range),
        servicesApi.getHealth(),
      ]);
      setAnalytics(analyticsRes.data);
      setHealth(healthRes.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load dashboard telemetry');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => loadData(true), 6000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadData]);

  const summary = analytics?.summary || {};
  const successRate =
    summary.totalRequests > 0
      ? Math.round((summary.successfulRequests / summary.totalRequests) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Gateway Telemetry Overview
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time traffic metrics, rate limiting enforcement, and downstream service health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 text-xs">
            {['1h', '24h', '7d', 'all'].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setRange(opt)}
                className={`rounded-lg px-2.5 py-1 font-medium uppercase ${
                  range === opt
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
              autoRefresh
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
            }`}
          >
            {autoRefresh ? 'Live: On (6s)' : 'Live: Off'}
          </button>

          <button
            type="button"
            onClick={() => loadData(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total API Requests"
          value={summary.totalRequests?.toLocaleString() ?? '0'}
          subtitle={`Avg latency: ${summary.avgLatencyMs ?? 0} ms`}
          icon={Activity}
          tone="indigo"
        />
        <StatCard
          title="Successful Requests"
          value={summary.successfulRequests?.toLocaleString() ?? '0'}
          subtitle={`${successRate}% success rate (2xx/3xx)`}
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          title="Blocked (Rate Limited)"
          value={summary.blockedRequests?.toLocaleString() ?? '0'}
          subtitle="HTTP 429 enforced by Redis"
          icon={Ban}
          tone="amber"
        />
        <StatCard
          title="Failed Requests"
          value={summary.failedRequests?.toLocaleString() ?? '0'}
          subtitle={`Auth denied: ${summary.unauthorizedRequests ?? 0} · 404: ${summary.notFoundRequests ?? 0}`}
          icon={AlertTriangle}
          tone="rose"
        />
      </div>

      {/* Secondary Quick Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Avg Latency</p>
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {summary.avgLatencyMs ?? 0} ms
            </p>
          </div>
          <Clock className="h-4 w-4 text-slate-400" />
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Active API Keys</p>
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {summary.activeApiKeys ?? 0} / {summary.totalApiKeys ?? 0}
            </p>
          </div>
          <KeyRound className="h-4 w-4 text-slate-400" />
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Unauthorized</p>
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {summary.unauthorizedRequests ?? 0}
            </p>
          </div>
          <ShieldAlert className="h-4 w-4 text-orange-400" />
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Redis Store</p>
            <div className="mt-0.5">
              <HealthBadge status={health?.infrastructure?.redis?.status || 'unknown'} />
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                API Traffic Over Time
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Successful vs rate-limited vs failed requests
              </p>
            </div>
          </div>
          <div className="h-72">
            {analytics?.trafficSeries?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.trafficSeries}>
                  <defs>
                    <linearGradient id="colorSuccess" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorBlocked" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorFailed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="success"
                    name="Success"
                    stroke="#10b981"
                    fillOpacity={1}
                    fill="url(#colorSuccess)"
                  />
                  <Area
                    type="monotone"
                    dataKey="blocked"
                    name="Rate Limited"
                    stroke="#f59e0b"
                    fillOpacity={1}
                    fill="url(#colorBlocked)"
                  />
                  <Area
                    type="monotone"
                    dataKey="failed"
                    name="Errors/Failed"
                    stroke="#f43f5e"
                    fillOpacity={1}
                    fill="url(#colorFailed)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No traffic recorded in this time window yet. Use the API Playground to generate traffic.
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Traffic by Microservice
          </h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
            Request distribution across downstream services
          </p>
          <div className="h-72">
            {analytics?.serviceBreakdown?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.serviceBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                  <XAxis dataKey="service" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Bar dataKey="success" name="Success" stackId="a" fill="#6366f1" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="blocked" name="Blocked" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="failed" name="Failed" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No service metrics yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Service Health Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Backend Microservices &amp; Infrastructure
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live heartbeat checks and circuit breaker status
            </p>
          </div>
          <Link
            to="/services"
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Manage services →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-5">
          {[
            {
              key: 'mongo',
              label: 'MongoDB',
              status: health?.infrastructure?.database?.status,
              meta:
                health?.infrastructure?.database?.latencyMs != null
                  ? `${health.infrastructure.database.latencyMs} ms`
                  : 'Disconnected',
            },
            {
              key: 'redis',
              label: 'Redis Rate Store',
              status: health?.infrastructure?.redis?.status,
              meta:
                health?.infrastructure?.redis?.latencyMs != null
                  ? `${health.infrastructure.redis.latencyMs} ms`
                  : 'Disconnected',
            },
            ...(health?.services || []).map((svc) => ({
              key: svc.name,
              label: svc.label,
              status: svc.status,
              meta: `${svc.lastLatencyMs != null ? `${svc.lastLatencyMs} ms` : 'Unreachable'} · ${svc.circuitState}`,
            })),
          ].map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {item.label}
                </span>
                <HealthBadge status={item.status || 'unknown'} />
              </div>
              <p className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {item.meta}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Recent API Activity */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Recent API Activity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest 10 incoming gateway requests
            </p>
          </div>
          <Link
            to="/logs"
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            View all logs →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 font-medium">Endpoint</th>
                <th className="px-5 py-3 font-medium">Service</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Outcome</th>
                <th className="px-5 py-3 font-medium">Identity</th>
                <th className="px-5 py-3 font-medium text-right">Latency</th>
                <th className="px-5 py-3 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(analytics?.recentLogs || []).map((log) => (
                <tr key={log._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3">
                    <MethodBadge method={log.method} />
                  </td>
                  <td className="px-5 py-3 font-mono text-slate-800 dark:text-slate-200 max-w-xs truncate">
                    {log.path}
                  </td>
                  <td className="px-5 py-3 capitalize text-slate-600 dark:text-slate-300">
                    {log.service}
                  </td>
                  <td className="px-5 py-3">
                    <StatusCodeBadge code={log.statusCode} />
                  </td>
                  <td className="px-5 py-3">
                    <OutcomeBadge outcome={log.outcome} />
                  </td>
                  <td className="px-5 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {log.apiKeyPrefix || log.userEmail || 'Anonymous'}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-slate-600 dark:text-slate-300">
                    {log.latencyMs} ms
                  </td>
                  <td className="px-5 py-3 text-right text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </td>
                </tr>
              ))}
              {(!analytics?.recentLogs || analytics.recentLogs.length === 0) && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-400">
                    No gateway requests logged yet.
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
