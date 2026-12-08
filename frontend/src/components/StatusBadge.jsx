export function MethodBadge({ method }) {
  const colors = {
    GET: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25',
    POST: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    PUT: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    PATCH: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/25',
    DELETE: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
        colors[method] || 'bg-slate-500/10 text-slate-500 border-slate-500/25'
      }`}
    >
      {method}
    </span>
  );
}

export function StatusCodeBadge({ code }) {
  let cls = 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/25';
  if (code >= 200 && code < 300) {
    cls = 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25';
  } else if (code === 429) {
    cls = 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25';
  } else if (code >= 400 && code < 500) {
    cls = 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25';
  } else if (code >= 500) {
    cls = 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25';
  }

  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${cls}`}>
      {code}
    </span>
  );
}

export function HealthBadge({ status }) {
  const map = {
    healthy: {
      cls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      dot: 'bg-emerald-500',
      label: 'Healthy',
    },
    degraded: {
      cls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
      dot: 'bg-amber-500',
      label: 'Degraded',
    },
    down: {
      cls: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
      dot: 'bg-rose-500',
      label: 'Down',
    },
    unknown: {
      cls: 'bg-slate-500/10 text-slate-500 border-slate-500/25',
      dot: 'bg-slate-400',
      label: 'Unknown',
    },
  };

  const cfg = map[status] || map.unknown;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

export function OutcomeBadge({ outcome }) {
  const map = {
    success: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    blocked: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    unauthorized: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25',
    not_found: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/25',
    failed: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${
        map[outcome] || map.failed
      }`}
    >
      {String(outcome || 'unknown').replace('_', ' ')}
    </span>
  );
}
