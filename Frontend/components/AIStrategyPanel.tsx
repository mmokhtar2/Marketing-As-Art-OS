'use client';

import React from 'react';
import { Activity, Target, Cpu, Zap } from 'lucide-react';

interface StrategyProps {
  tier?: 'Creator' | 'Growth' | 'Pro' | 'Enterprise';
}

export const AIStrategyPanel: React.FC<StrategyProps> = ({ tier = 'Enterprise' }) => {
  return (
    <div className="relative w-full p-10 rounded-[3rem] border border-white/10 bg-black/40 backdrop-blur-2xl shadow-[0_0_50px_rgba(0,0,0,0.5)]">
      
      {/* HEADER SECTION */}
      <div className="flex justify-between items-start mb-10">
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-black tracking-[0.4em] uppercase text-emerald-500/80">
              Neural OS v4.2 // Mission Control
            </span>
          </div>
          <h2 className="text-5xl font-black tracking-tighter uppercase italic text-white">
            Strategy Engine <span className="text-white/20 font-light">//</span> {tier}
          </h2>
        </div>
        <div className="flex gap-4">
          <div className="bg-white/5 border border-white/10 px-5 py-2 rounded-full backdrop-blur-md">
            <span className="text-[10px] font-mono text-white/50 tracking-widest uppercase">Node: Priority_Alpha</span>
          </div>
        </div>
      </div>

      {/* TACTICAL DATA GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
        <div className="p-8 border border-white/10 bg-white/5 rounded-[2rem] hover:bg-white/10 transition-colors">
          <Target className="text-emerald-400 mb-4" size={28} />
          <p className="text-4xl font-mono font-bold text-white tracking-tighter">+24.6%</p>
          <p className="text-[10px] font-black uppercase tracking-widest text-white/40">Conversion Forecast</p>
        </div>

        <div className="p-8 border border-white/10 bg-white/5 rounded-[2rem] hover:bg-white/10 transition-colors">
          <Activity className="text-emerald-400 mb-4" size={28} />
          <p className="text-4xl font-mono font-bold text-white tracking-tighter">99.9%</p>
          <p className="text-[10px] font-black uppercase tracking-widest text-white/40">System Accuracy</p>
        </div>

        <div className="p-8 border border-white/10 bg-white/5 rounded-[2rem] hover:bg-white/10 transition-colors">
          <Zap className="text-emerald-400 mb-4" size={28} />
          <p className="text-4xl font-mono font-bold text-white tracking-tighter">1.2s</p>
          <p className="text-[10px] font-black uppercase tracking-widest text-white/40">Response Latency</p>
        </div>
      </div>

      {/* VISUALIZATION CORE */}
      <div className="h-[500px] border border-white/10 bg-black/40 rounded-[2.5rem] flex items-center justify-center relative overflow-hidden group">
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle, #fff 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
        
        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <Cpu className="text-emerald-500/40 animate-spin-slow" size={80} />
            <Cpu className="absolute inset-0 text-emerald-400 opacity-20 blur-xl" size={80} />
          </div>
          <p className="text-sm font-mono text-white/60 tracking-[0.5em] uppercase animate-pulse">
            Processing Strategic SWOT Radar...
          </p>
        </div>
      </div>

      {/* FOOTER STRIP */}
      <div className="mt-10 pt-8 border-t border-white/10 flex justify-between items-center">
        <div className="flex gap-8 text-[10px] font-mono text-white/30 tracking-widest uppercase">
          <span>Encrypted: AES-256</span>
          <span>Buffer: Optimized</span>
        </div>
        <span className="text-emerald-500/60 font-black text-xs tracking-[0.2em]">
          RIGHT MOVE. RIGHT TIME. EVERY TIME.
        </span>
      </div>
    </div>
  );
};