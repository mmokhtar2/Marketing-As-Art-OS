  'use client';
  import Panel from './Panel';

  export default function TrafficMix() {
    return (
      <Panel title="Traffic Intelligence // 24H">
        <div className="py-4">
          <div className="flex items-baseline gap-2">
            <h2 className="text-4xl font-black italic text-white">21,850</h2>
            <span className="text-[10px] text-emerald-500 font-black">+14.2%</span>
          </div>
          <p className="text-[9px] text-slate-500 font-black uppercase tracking-widest mt-1">Total Daily Visitors</p>
          
          {/* Simple Visual Sparkline */}
          <div className="mt-6 h-12 flex items-end gap-1">
            {[40, 70, 45, 90, 65, 80, 95, 100, 85].map((h, i) => (
              <div 
                key={i} 
                className="flex-1 bg-blue-600/20 rounded-t-sm hover:bg-blue-500/50 transition-all cursor-crosshair" 
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          
          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/5 pt-4">
            <div>
              <p className="text-[8px] text-slate-500 uppercase font-bold">Organic Mix</p>
              <p className="text-xs font-black text-white italic">64.2%</p>
            </div>
            <div>
              <p className="text-[8px] text-slate-500 uppercase font-bold">Paid Reach</p>
              <p className="text-xs font-black text-white italic">35.8%</p>
            </div>
          </div>
        </div>
      </Panel>
    );
  }