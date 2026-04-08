'use client';

import React from 'react';
import { Target, Zap, Cpu, ArrowRightCircle, ListChecks } from 'lucide-react';

export default function ActionTable() {
  const actions = [
    { p: 'Critical', s: 'Market Penetration', l: 'High demand in luxury sector remains untapped.', t: '20% Revenue Spike' },
    { p: 'High', s: 'Content Saturation', l: 'Increase frequency to overcome algorithmic dampening.', t: '4x Impression Velocity' },
    { p: 'Med', s: 'LTV Optimization', l: 'Upsell sequences for high-tier subscribers.', t: '+12% Retention' },
    { p: 'Critical', s: 'Technical SEO Rebuild', l: 'Core Web Vitals failing in regional nodes.', t: 'Organic Lift' },
  ];

  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale-[0.2]"
        style={{ backgroundImage: "url('/assets/actiontable.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 flex flex-col w-full h-full max-w-[1800px] mx-auto gap-8 transform scale-[0.85] origin-top">
        
        {/* HEADER SECTION */}
        <div className="flex justify-between items-center border-b border-white/10 pb-6">
          <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4">
            <ListChecks className="text-emerald-400" size={36}/> Strategic Action Table
          </h1>
          <div className="flex bg-transparent border border-emerald-500/40 px-4 py-2 rounded-full text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.2)]">
            <Zap size={14} className="mr-2 animate-pulse"/> 
            <span className="text-[10px] font-black uppercase tracking-[0.2em]">Logic Mapping Active</span>
          </div>
        </div>

        {/* STRATEGIC TABLE - Fully Transparent, No Blur */}
        <div className="bg-transparent border border-white/10 rounded-[3rem] overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.3)]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 text-[10px] uppercase tracking-[0.3em] text-white/50">
                <th className="p-8 font-black">Priority</th>
                <th className="p-8 font-black">Core Strategy</th>
                <th className="p-8 font-black">Neural Logic</th>
                <th className="p-8 font-black text-right">Target Outcome</th>
              </tr>
            </thead>
            <tbody className="text-xs font-mono">
              {actions.map((action, i) => (
                <tr key={i} className="border-t border-white/5 hover:bg-white/[0.04] transition-colors group">
                  <td className="p-8">
                    <span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase ${
                      action.p === 'Critical' 
                        ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30 shadow-[0_0_10px_rgba(244,63,94,0.1)]' 
                        : 'bg-white/5 text-white/40 border border-white/10'
                    }`}>
                      {action.p}
                    </span>
                  </td>
                  <td className="p-8 font-black text-white uppercase text-sm tracking-tight group-hover:text-emerald-400 transition-colors">
                    {action.s}
                  </td>
                  <td className="p-8 text-white/60 italic leading-relaxed max-w-md font-light">
                    {action.l}
                  </td>
                  <td className="p-8 text-right font-black text-emerald-400">
                    <div className="flex justify-end items-center gap-3 group-hover:translate-x-2 transition-transform italic">
                      {action.t} <ArrowRightCircle size={14} className="text-emerald-500"/>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* FOOTER - Visual Balance */}
        <div className="mt-auto flex justify-center pb-4 opacity-20">
          <p className="text-[10px] uppercase tracking-[1em] font-black italic">Neural Strategy Grid // v4.0</p>
        </div>

      </div>
    </div>
  );
}