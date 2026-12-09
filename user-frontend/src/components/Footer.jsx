import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { onGatewayTelemetry } from '../services/api';

export function Footer() {
  const [lastCall, setLastCall] = useState(null);

  useEffect(() => {
    return onGatewayTelemetry((info) => setLastCall(info));
  }, []);

  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 text-xs text-slate-500">
        <div>
          <span className="font-semibold text-slate-700">PulseStore Client App</span> — Every
          request routed via API Gateway (`:5000`) to User (`:5001`), Product (`:5002`), and Order
          (`:5003`) microservices.
        </div>
        {lastCall ? (
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-600">
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
            <span>Last Gateway Call: {lastCall.service || 'gateway'}</span>
            <span>· HTTP {lastCall.status}</span>
            {lastCall.remaining !== null && <span>· Quota left: {lastCall.remaining}</span>}
          </div>
        ) : (
          <div className="font-mono text-[11px] text-slate-400">
            Port 5174 → API Gateway Port 5000
          </div>
        )}
      </div>
    </footer>
  );
}
