import { Cpu, HardDrive, Network, Package, Shield, Wifi } from 'lucide-react';

const CATEGORY_THEMES = {
  Hardware: { bg: 'from-indigo-500 to-blue-600', Icon: Cpu },
  Networking: { bg: 'from-cyan-500 to-teal-600', Icon: Network },
  Security: { bg: 'from-emerald-500 to-green-600', Icon: Shield },
  Storage: { bg: 'from-amber-500 to-orange-600', Icon: HardDrive },
  IoT: { bg: 'from-violet-500 to-purple-600', Icon: Wifi },
};

export function ProductVisual({ product, className = 'h-48' }) {
  if (product?.imageUrl) {
    return (
      <img
        src={product.imageUrl}
        alt={product.name}
        className={`w-full object-cover ${className}`}
      />
    );
  }

  const theme = CATEGORY_THEMES[product?.category] || {
    bg: 'from-slate-600 to-slate-800',
    Icon: Package,
  };
  const Icon = theme.Icon;

  return (
    <div
      className={`relative flex w-full items-center justify-center bg-gradient-to-br ${theme.bg} text-white overflow-hidden ${className}`}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.22),transparent_60%)]" />
      <div className="relative flex flex-col items-center gap-2">
        <div className="rounded-2xl bg-white/15 p-4 backdrop-blur-sm border border-white/20">
          <Icon className="h-10 w-10" />
        </div>
        <span className="font-mono text-[11px] uppercase tracking-wider bg-black/20 px-2.5 py-0.5 rounded-full">
          {product?.sku || product?.category}
        </span>
      </div>
    </div>
  );
}
