import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { analyticsApi } from '../services/api';
import { MethodBadge, OutcomeBadge, StatusCodeBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';

export function RequestLogsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState(null);

  const [filters, setFilters] = useState({
    search: '',
    service: '',
    method: '',
    outcome: '',
  });

  const fetchLogs = useCallback(
    async (page = 1) => {
      setLoading(true);
      try {
        const res = await analyticsApi.getLogs({
          page,
          limit: 20,
          ...(filters.search ? { search: filters.search } : {}),
          ...(filters.service ? { service: filters.service } : {}),
          ...(filters.method ? { method: filters.method } : {}),
          ...(filters.outcome ? { outcome: filters.outcome } : {}),
        });
        setLogs(res.data.data);
        setPagination(res.data.pagination);
      } catch (err) {
        showToast(err.response?.data?.error || 'Failed to load request logs', 'error');
      } finally {
        setLoading(false);
      }
    },
    [filters, showToast]
  );

  useEffect(() => {
    fetchLogs(1);
  }, [fetchLogs]);

  const handleClearLogs = async () => {
    if (!window.confirm('Clear all stored request logs from MongoDB?')) return;
    try {
      const res = await analyticsApi.clearLogs();
      showToast(res.data.message, 'success');
      fetchLogs(1);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to clear logs', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Request Logs
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Audit trail of all gateway traffic, rate-limit decisions, and upstream errors.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchLogs(pagination.page)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={handleClearLogs}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Logs
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search path, email, key, error..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <select
          value={filters.service}
          onChange={(e) => setFilters((f) => ({ ...f, service: e.target.value }))}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Services</option>
          <option value="users">User Service</option>
          <option value="products">Product Service</option>
          <option value="orders">Order Service</option>
        </select>

        <select
          value={filters.method}
          onChange={(e) => setFilters((f) => ({ ...f, method: e.target.value }))}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Methods</option>
          <option value="GET">GET</option>
          <option value="POST">POST</option>
          <option value="PUT">PUT</option>
          <option value="DELETE">DELETE</option>
        </select>

        <select
          value={filters.outcome}
          onChange={(e) => setFilters((f) => ({ ...f, outcome: e.target.value }))}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
        >
          <option value="">All Outcomes</option>
          <option value="success">Success</option>
          <option value="blocked">Blocked (429)</option>
          <option value="unauthorized">Unauthorized (401/403)</option>
          <option value="not_found">Not Found (404)</option>
          <option value="failed">Failed (5xx/Error)</option>
        </select>
      </div>

      {/* Logs Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 font-medium">Endpoint</th>
                <th className="px-4 py-3 font-medium">Service</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Outcome</th>
                <th className="px-4 py-3 font-medium">User / API Key</th>
                <th className="px-4 py-3 font-medium text-right">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {logs.map((log) => (
                <tr
                  key={log._id}
                  onClick={() => setSelectedLog(log)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <MethodBadge method={log.method} />
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-800 dark:text-slate-200 max-w-xs truncate">
                    {log.path}
                  </td>
                  <td className="px-4 py-3 capitalize text-slate-600 dark:text-slate-300">
                    {log.service}
                  </td>
                  <td className="px-4 py-3">
                    <StatusCodeBadge code={log.statusCode} />
                  </td>
                  <td className="px-4 py-3">
                    <OutcomeBadge outcome={log.outcome} />
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {log.apiKeyPrefix || log.userEmail || 'Anonymous'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                    {log.latencyMs} ms
                  </td>
                </tr>
              ))}
              {!loading && logs.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No matching request logs found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => fetchLogs(pagination.page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => fetchLogs(pagination.page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Log Detail Modal */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="Request Telemetry Details"
        maxWidth="max-w-2xl"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-slate-400">Request ID</p>
                <p className="font-mono text-slate-900 dark:text-white break-all">
                  {selectedLog.requestId}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Timestamp</p>
                <p className="text-slate-900 dark:text-white">
                  {new Date(selectedLog.timestamp).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Method &amp; Path</p>
                <div className="mt-1 flex items-center gap-2">
                  <MethodBadge method={selectedLog.method} />
                  <span className="font-mono text-slate-900 dark:text-white">{selectedLog.path}</span>
                </div>
              </div>
              <div>
                <p className="text-slate-400">Status &amp; Latency</p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusCodeBadge code={selectedLog.statusCode} />
                  <OutcomeBadge outcome={selectedLog.outcome} />
                  <span className="font-mono">{selectedLog.latencyMs} ms</span>
                </div>
              </div>
              <div>
                <p className="text-slate-400">Upstream Target</p>
                <p className="font-mono text-slate-800 dark:text-slate-200 break-all">
                  {selectedLog.targetUrl || 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Identity ({selectedLog.authType})</p>
                <p className="font-mono text-slate-800 dark:text-slate-200">
                  {selectedLog.apiKeyPrefix || selectedLog.userEmail || 'Anonymous'}
                </p>
              </div>
            </div>

            {selectedLog.rateLimit?.limit && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <p className="font-semibold text-slate-900 dark:text-white mb-2">
                  Rate Limit Decision
                </p>
                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div>Algorithm: {selectedLog.rateLimit.algorithm}</div>
                  <div>Limit: {selectedLog.rateLimit.limit}</div>
                  <div>Remaining: {selectedLog.rateLimit.remaining}</div>
                </div>
              </div>
            )}

            {selectedLog.errorMessage && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-600 dark:text-rose-400">
                <p className="font-semibold mb-1">Error / Rejection Reason</p>
                <p className="font-mono">{selectedLog.errorMessage}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
