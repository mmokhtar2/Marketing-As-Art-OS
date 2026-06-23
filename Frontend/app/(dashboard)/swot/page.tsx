'use client';

import React from 'react';
import { ShieldCheck, AlertTriangle, Lightbulb, Zap, BrainCircuit, Target, Menu } from 'lucide-react';

export default function SWOTAnalysis() {
  const quadrants = [
    {
      title: 'Strengths',
      icon: ShieldCheck,
      color: 'text-[#EF4444]',
      border: 'border-[#EF4444]/30',
      bg: 'bg-[#EF4444]/10',
      items: ['Proprietary ML Models', 'High Brand Authority', 'Agile Content Cycles']
    },
    {
      title: 'Weaknesses',
      icon: AlertTriangle,
      color: 'text-[#FECACA]',
      border: 'border-[#FECACA]/30',
      bg: 'bg-[#FECACA]/10',
      items: ['High Acquisition Costs', 'Initial Data Cold-Start', 'Localized Scaling Gaps']
    },
    {
      title: 'Opportunities',
      icon: Lightbulb,
      color: 'text-[#EF4444]',
      border: 'border-[#EF4444]/30',
      bg: 'bg-[#EF4444]/10',
      items: ['GCC Market Expansion', 'Phygital Integration', 'Automated Micro-Influencers']
    },
    {
      title: 'Threats',
      icon: Zap,
      color: 'text-[#FECACA]',
      border: 'border-[#FECACA]/30',
      bg: 'bg-[#FECACA]/10',
      items: ['Rapid Policy Changes', 'Competitor AI Parity', 'Platform Algorithm Shifts']
    }
  ];

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Danger-Close', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      {/* Background - Full frame cover */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/23.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#EF4444]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-3 text-[#FFFFFF]">
                <BrainCircuit className="text-[#EF4444]" /> Strategic SWOT
              </h1>
              <p className="text-[10px] font-mono text-[#FECACA]/60 uppercase tracking-[0.5em] mt-2 text-center">Neural Competitive Positioning Matrix</p>
              <button className="mt-4 px-6 py-2 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-full text-[10px] font-black uppercase tracking-widest text-[#FFFFFF] hover:bg-[#EF4444] hover:text-white transition-all">
                Generate New Insight
              </button>
            </div>

            {/* MATRIX GRID - Minimum Blur */}
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-6">
              {quadrants.map((q, i) => (
                <div key={i} className={`relative group overflow-hidden bg-white/10 backdrop-blur-[2px] border ${q.border} rounded-3xl p-8 transition-all hover:bg-white/15`}>
                  <div className={`absolute top-0 right-0 p-6 opacity-10 group-hover:opacity-20 transition-opacity`}>
                    <q.icon size={100} />
                  </div>
                  
                  <div className="flex items-center gap-4 mb-6">
                    <div className={`p-3 rounded-xl ${q.bg} ${q.color}`}>
                      <q.icon size={22} />
                    </div>
                    <h2 className={`text-2xl font-black uppercase tracking-tighter italic ${q.color}`}>{q.title}</h2>
                  </div>

                  <ul className="space-y-3">
                    {q.items.map((item, idx) => (
                      <li key={idx} className="flex items-center gap-3 text-sm text-[#FECACA]/80 font-medium">
                        <div className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                        {item}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8 pt-5 border-t border-white/15">
                    <p className="text-[10px] font-mono text-[#FECACA]/50 uppercase leading-relaxed italic">
                      AI Inference: High priority factor for Q3 roadmap alignment.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}