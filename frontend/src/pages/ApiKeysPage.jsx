import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, Power, Settings2, Trash2 } from 'lucide-react';
import { apiKeysApi } from '../services/api';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

const initialForm = {
  name: '',
  overrideEnabled: false,
  algorithm: 'sliding_window',
  maxRequests: 20,
  windowSeconds: 60,
  bucketCapacity: 20,
  refillRatePerSec: 1,
};

export function ApiKeysPage() {
  const { showToast } = useToast();
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState('');
  const [copied, setCopied] = useState(false);

  const loadKeys = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiKeysApi.list();
      setKeys(res.data.data);
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to load API keys', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        rateLimitOverride: {
          enabled: form.overrideEnabled,
          algorithm: form.algorithm,
          maxRequests: Number(form.maxRequests),
          windowSeconds: Number(form.windowSeconds),
          bucketCapacity: Number(form.bucketCapacity),
          refillRatePerSec: Number(form.refillRatePerSec),
        },
      };
      const res = await apiKeysApi.create(payload);
      setNewlyCreatedKey(res.data.rawKey);
      // Save convenience copy in sessionStorage for Playground auto-fill during this session
      sessionStorage.setItem('gw_last_api_key', res.data.rawKey);
      showToast('API key generated successfully', 'success');
      setCreateOpen(false);
      setForm(initialForm);
      loadKeys();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to create API key', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (keyItem) => {
    const ov = keyItem.rateLimitOverride || {};
    setEditTarget(keyItem);
    setForm({
      name: keyItem.name,
      overrideEnabled: Boolean(ov.enabled),
      algorithm: ov.algorithm || 'sliding_window',
      maxRequests: ov.maxRequests || 20,
      windowSeconds: ov.windowSeconds || 60,
      bucketCapacity: ov.bucketCapacity || 20,
      refillRatePerSec: ov.refillRatePerSec || 1,
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setSaving(true);
    try {
      await apiKeysApi.update(editTarget._id, {
        name: form.name,
        rateLimitOverride: {
          enabled: form.overrideEnabled,
          algorithm: form.algorithm,
          maxRequests: Number(form.maxRequests),
          windowSeconds: Number(form.windowSeconds),
          bucketCapacity: Number(form.bucketCapacity),
          refillRatePerSec: Number(form.refillRatePerSec),
        },
      });
      showToast('API key updated', 'success');
      setEditTarget(null);
      loadKeys();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update API key', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (keyItem) => {
    try {
      await apiKeysApi.update(keyItem._id, { isActive: !keyItem.isActive });
      showToast(
        keyItem.isActive ? `Revoked key "${keyItem.name}"` : `Activated key "${keyItem.name}"`,
        'info'
      );
      loadKeys();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to update key status', 'error');
    }
  };

  const handleDelete = async (keyItem) => {
    if (!window.confirm(`Permanently delete API key "${keyItem.name}"?`)) return;
    try {
      await apiKeysApi.remove(keyItem._id);
      showToast('API key deleted', 'success');
      loadKeys();
    } catch (err) {
      showToast(err.response?.data?.error || 'Failed to delete key', 'error');
    }
  };

  const copyRawKey = async () => {
    await navigator.clipboard.writeText(newlyCreatedKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const renderRateLimitFields = () => (
    <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
      <label className="flex items-center justify-between cursor-pointer">
        <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
          Custom Per-Key Rate Limit Override
        </span>
        <input
          type="checkbox"
          checked={form.overrideEnabled}
          onChange={(e) => setForm((f) => ({ ...f, overrideEnabled: e.target.checked }))}
          className="h-4 w-4 rounded accent-indigo-600"
        />
      </label>

      {form.overrideEnabled && (
        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Algorithm</label>
            <select
              value={form.algorithm}
              onChange={(e) => setForm((f) => ({ ...f, algorithm: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            >
              <option value="sliding_window">Sliding Window</option>
              <option value="token_bucket">Token Bucket</option>
            </select>
          </div>

          {form.algorithm === 'sliding_window' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Max Requests
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.maxRequests}
                  onChange={(e) => setForm((f) => ({ ...f, maxRequests: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Window (Seconds)
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.windowSeconds}
                  onChange={(e) => setForm((f) => ({ ...f, windowSeconds: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Bucket Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.bucketCapacity}
                  onChange={(e) => setForm((f) => ({ ...f, bucketCapacity: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Refill Rate (tokens/sec)
                </label>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={form.refillRatePerSec}
                  onChange={(e) => setForm((f) => ({ ...f, refillRatePerSec: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            API Key Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Issue hashed API keys, revoke compromised keys, and assign per-key rate limits.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setForm(initialForm);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Generate API Key
        </button>
      </div>

      {newlyCreatedKey && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                New API Key Generated — Copy it now (it cannot be viewed again)
              </p>
              <code className="mt-1 block break-all font-mono text-xs text-slate-900 dark:text-white">
                {newlyCreatedKey}
              </code>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={copyRawKey}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Key'}
              </button>
              <button
                type="button"
                onClick={() => setNewlyCreatedKey('')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3 font-medium">Name</th>
                <th className="px-5 py-3 font-medium">Prefix</th>
                <th className="px-5 py-3 font-medium">Owner</th>
                <th className="px-5 py-3 font-medium">Rate Limit Policy</th>
                <th className="px-5 py-3 font-medium">Usage</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {keys.map((item) => {
                const ov = item.rateLimitOverride;
                const policyLabel = ov?.enabled
                  ? ov.algorithm === 'token_bucket'
                    ? `Token Bucket (${ov.bucketCapacity}, ${ov.refillRatePerSec}/s)`
                    : `Sliding (${ov.maxRequests} / ${ov.windowSeconds}s)`
                  : 'Inherits Global';

                return (
                  <tr key={item._id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2">
                        <KeyRound className="h-3.5 w-3.5 text-indigo-500" />
                        <span>{item.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-slate-600 dark:text-slate-300">
                      {item.keyPrefix}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                      {item.userId?.email || 'Unknown'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {policyLabel}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                      <div>{item.usageCount?.toLocaleString() || 0} reqs</div>
                      <div className="text-[11px] text-slate-400">
                        {item.lastUsedAt
                          ? `Last: ${new Date(item.lastUsedAt).toLocaleDateString()}`
                          : 'Never used'}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          item.isActive
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {item.isActive ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          title="Configure per-key rate limit"
                          onClick={() => openEditModal(item)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title={item.isActive ? 'Revoke key' : 'Activate key'}
                          onClick={() => handleToggleActive(item)}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete key"
                          onClick={() => handleDelete(item)}
                          className="rounded-lg border border-rose-500/30 p-1.5 text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && keys.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-400">
                    No API keys created yet. Generate one to authenticate gateway requests.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Key Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Generate New API Key">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Key Label
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Mobile Client Production"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {renderRateLimitFields()}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Generating...' : 'Generate Key'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Key Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Key: ${editTarget?.name || ''}`}
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Key Label
            </label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {renderRateLimitFields()}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
