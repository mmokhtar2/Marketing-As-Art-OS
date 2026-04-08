'use client';

import React from 'react';
import { ShieldAlert, Zap, Target, AlertTriangle, Plus } from 'lucide-react';

const categories = [
  { id: 'S', title: 'Strengths', icon: ShieldAlert, color: 'text-emerald-400', border: 'border-emerald-500/30' },
  { id: 'W', title: 'Weaknesses', icon: AlertTriangle, color: 'text-amber-500', border: 'border-amber-500/30' },
  { id: 'O', title: 'Opportunities', icon: Zap, color: 'text-emerald-400', border: 'border-emerald-500/30' },
  { id: 'T', title: 'Threats', icon: Target, color: 'text-red-500', border: 'border-red-500/30' }
];

export default function SWOTWorkspace() {
  return (
    <div className="w-full max-w-[1200px] h-[85vh] flex flex-col gap-6 animate-in fade-in duration-700">
      <div className="flex justify-between items-end border-b border-white/10 pb-4">
        <h2 className="text-3xl font-black text-white tracking-tighter uppercase italic">SWOT_STRATEGY_WAR_ROOM</h2>
        <p className="text-emerald-500 text-[10px] font-mono tracking-[0.3em] uppercase">Engine: NLP_Cluster_v4.2</p>
      </div>

      <div className="grid grid-cols-2 gap-4 flex-1">
        {categories.map((cat) => (
          <div key={cat.id} className={`glass-panel p-6 border-t-2 ${cat.border} bg-white/[0.01] flex flex-col backdrop-blur-md`}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <cat.icon size={20} className={cat.color} />
                <h3 className={`text-lg font-black uppercase tracking-widest ${cat.color}`}>{cat.title}</h3>
              </div>
              <Plus size={14} className="text-white/20 cursor-pointer hover:text-white" />
            </div>
            <div className="flex-1 bg-black/20 border border-white/5 p-4 rounded italic text-[10px] text-slate-500 uppercase font-bold tracking-tighter">
              Awaiting Neural Data Scrape...
            </div>
          </div>
        ))}
      </div>

      <button className="w-full py-4 bg-emerald-500 text-black font-black uppercase tracking-[0.4em] text-xs shadow-[0_0_30px_rgba(16,185,129,0.2)]">
        Lock Intelligence Map
      </button>
    </div>
  );
}