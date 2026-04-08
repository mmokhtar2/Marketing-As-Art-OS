'use client';

import React from 'react';
import { ShieldCheck, AlertTriangle, Lightbulb, Zap, BrainCircuit, Target } from 'lucide-react';

export default function SWOTAnalysis() {
  const quadrants = [
    {
      title: 'Strengths',
      icon: ShieldCheck,
      color: 'text-emerald-400',
      border: 'border-emerald-500/20',
      bg: 'bg-emerald-500/5',
      items: ['Proprietary ML Models', 'High Brand Authority', 'Agile Content Cycles']
    },
    {
      title: 'Weaknesses',
      icon: AlertTriangle,
      color: 'text-amber-400',
      border: 'border-amber-500/20',
      bg: 'bg-amber-500/5',
      items: ['High Acquisition Costs', 'Initial Data Cold-Start', 'Localized Scaling Gaps']
    },
    {
      title: 'Opportunities',
      icon: Lightbulb,
      color: 'text-blue-400',
      border: 'border-blue-500/20',
      bg: 'bg-blue-500/5',
      items: ['GCC Market Expansion', 'Phygital Integration', 'Automated Micro-Influencers']
    },
    {
      title: 'Threats',
      icon: Zap,
      color: 'text-rose-400',
      border: 'border-rose-500/20',
      bg: 'bg-rose-500/5',
      items: ['Rapid Policy Changes', 'Competitor AI Parity', 'Platform Algorithm Shifts']
    }
  ];

  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white font-sans">
      {/* BACKGROUND */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-30"
        style={{ backgroundImage: "url('/assets/swot.jpg')" }}
      />
      <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.05)_0%,transparent_60%)]" />

      {/* HEADER */}
      <div className="relative z-10 flex justify-between items-center border-b border-white/10 pb-6">
        <div>
          <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-3">
            <BrainCircuit className="text-white/40" /> Strategic SWOT
          </h1>
          <p className="text-[10px] font-mono text-white/40 uppercase tracking-[0.5em] mt-2">Neural Competitive Positioning Matrix</p>
        </div>
        <button className="px-6 py-2 bg-white/5 border border-white/10 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-white hover:text-black transition-all">
          Generate New Insight
        </button>
      </div>

      {/* MATRIX GRID */}
      <div className="relative z-10 flex-1 grid grid-cols-1 md:grid-cols-2 gap-6">
        {quadrants.map((q, i) => (
          <div key={i} className={`relative group overflow-hidden bg-white/[0.02] backdrop-blur-3xl border ${q.border} rounded-[3rem] p-10 transition-all hover:bg-white/[0.05]`}>
            <div className={`absolute top-0 right-0 p-8 opacity-10 group-hover:opacity-20 transition-opacity`}>
              <q.icon size={120} />
            </div>
            
            <div className="flex items-center gap-4 mb-8">
              <div className={`p-3 rounded-2xl ${q.bg} ${q.color}`}>
                <q.icon size={24} />
              </div>
              <h2 className={`text-2xl font-black uppercase tracking-tighter italic ${q.color}`}>{q.title}</h2>
            </div>

            <ul className="space-y-4">
              {q.items.map((item, idx) => (
                <li key={idx} className="flex items-center gap-3 text-sm text-white/70 font-medium">
                  <div className="w-1 h-1 rounded-full bg-white/20" />
                  {item}
                </li>
              ))}
            </ul>

            <div className="mt-10 pt-6 border-t border-white/5">
              <p className="text-[10px] font-mono text-white/30 uppercase leading-relaxed italic">
                AI Inference: High priority factor for Q3 roadmap alignment.
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}