'use client';

interface MetricProps {
  label: string;
  value: string | number;
  trend: string;
  color?: 'blue' | 'emerald' | 'rose';
}

export default function MetricCard({ label, value, trend, color = 'blue' }: MetricProps) {
  const colorMap = {
    blue: 'text-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.3)]',
    emerald: 'text-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.3)]',
    rose: 'text-rose-500 shadow-[0_0_15px_rgba(244,63,94,0.3)]',
  };

  return (
    <div className="bg-slate-900/40 border border-white/5 p-5 rounded-2xl backdrop-blur-sm">
      <p className="text-[9px] text-slate-500 font-black uppercase tracking-[0.3em] mb-2">{label}</p>
      <div className="flex items-end justify-between">
        <h3 className="text-2xl font-black italic text-white tracking-tighter">{value}</h3>
        <span className={`text-[10px] font-bold uppercase ${colorMap[color]}`}>
          {trend}
        </span>
      </div>
    </div>
  );
}