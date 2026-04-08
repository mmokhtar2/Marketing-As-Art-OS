'use client';

import React from 'react';
import { Milestone, TrendingUp, ShieldCheck, Zap, History, ChevronRight } from 'lucide-react';

export default function BrandEvolution() {
  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      {/* BACKGROUND */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/evolution.jpg')" }}
      />
      <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(0,0,0,0.8)_100%)]" />

      {/* CONTENT */}
      <div className="relative z-10 flex flex-col w-full h-full gap-8 max-w-[1600px] mx-auto">
        <div className="flex justify-between items-end border-b border-white/10 pb-4">
          <div>
            <h1 className="text-4xl font-black tracking-widest uppercase italic text-white drop-shadow-[0_0_15px_rgba(255,255,255,0.3)]">Brand Evolution</h1>
            <p className="text-emerald-400 font-mono text-[10px] mt-2 tracking-[0.3em] uppercase">Tracking DNA Progression & Market Authority</p>
          </div>
          <div className="flex items-center gap-4 bg-white/5 backdrop-blur-md border border-white/10 px-4 py-2 rounded-full">
            <span className="text-[10px] font-bold text-white/40 uppercase">Current Phase:</span>
            <span className="text-xs font-black text-emerald-400 uppercase tracking-widest">Market Penetration</span>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-6">
          {/* Brand Equity Score */}
          <div className="col-span-12 lg:col-span-4 bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-8 flex flex-col items-center justify-center relative overflow-hidden">
             <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-emerald-500/50 to-transparent" />
             <h3 className="text-[11px] font-black text-white/40 uppercase tracking-widest mb-8">Equity Growth Index</h3>
             <div className="relative w-40 h-40 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90">
                  <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="4" />
                  <circle cx="80" cy="80" r="70" fill="none" stroke="#10b981" strokeWidth="4" strokeDasharray="440" strokeDashoffset="110" strokeLinecap="round" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-4xl font-black italic">75.4</span>
                  <span className="text-[10px] font-mono text-emerald-400">+12.2%</span>
                </div>
             </div>
             <p className="text-[11px] text-white/40 font-mono mt-8 text-center uppercase tracking-tighter italic">"Your brand authority has shifted from 'Emerging' to 'Contender' in the high-tech sector."</p>
          </div>

          {/* Historical vs Future Trajectory */}
          <div className="col-span-12 lg:col-span-8 bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-8">
            <h3 className="text-[11px] font-black text-blue-400 uppercase tracking-widest mb-6 flex items-center gap-2"><History size={14}/> Progression Timeline</h3>
            <div className="space-y-6">
              {[
                { phase: 'Phase 01: Core Launch', date: 'Jan 2024', status: 'Completed', detail: 'Established baseline DNA and initial market entry.' },
                { phase: 'Phase 02: Expansion', date: 'June 2024', status: 'Active', detail: 'Scaling multi-channel presence and influencer integration.' },
                { phase: 'Phase 03: Dominance', date: 'Jan 2025', status: 'Locked', detail: 'Automated global optimization and sector leadership.' }
              ].map((item, i) => (
                <div key={i} className={`flex items-start gap-6 p-4 rounded-2xl border ${item.status === 'Active' ? 'border-blue-500/30 bg-blue-500/5' : 'border-white/5 bg-black/20'}`}>
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${item.status === 'Completed' ? 'bg-emerald-500/20 text-emerald-400' : item.status === 'Active' ? 'bg-blue-500/20 text-blue-400 animate-pulse' : 'bg-white/5 text-white/20'}`}>
                    {item.status === 'Completed' ? <ShieldCheck size={20}/> : <Zap size={20}/>}
                  </div>
                  <div className="flex-1">
                    <div className="flex justify-between items-center mb-1">
                      <h4 className="text-sm font-black uppercase text-white">{item.phase}</h4>
                      <span className="text-[10px] font-mono text-white/40">{item.date}</span>
                    </div>
                    <p className="text-xs text-white/50 leading-relaxed">{item.detail}</p>
                  </div>
                  <ChevronRight size={16} className="text-white/20 self-center" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}