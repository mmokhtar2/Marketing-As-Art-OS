'use client';

import React from 'react';
import { ShieldCheck, Zap, TrendingUp, Users, Search, Activity } from 'lucide-react';

export default function MarketDominance() {
  const scores = [
    { label: 'Organic Traffic', val: 88, icon: Search, color: 'text-blue-400' },
    { label: 'Brand Engagement', val: 74, icon: Activity, color: 'text-rose-400' },
    { label: 'Conversion Velocity', val: 91, icon: Zap, color: 'text-amber-400' },
    { label: 'Community Trust', val: 82, icon: Users, color: 'text-emerald-400' },
  ];

  return (
    /* 🔒 h-screen and overflow-hidden ensures no vertical or horizontal scrolling */
    <div className="relative w-full h-screen flex flex-col p-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-30"
        style={{ backgroundImage: "url('/assets/MDS.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect and centered */}
      <div className="relative z-10 flex flex-col w-full max-w-[1400px] mx-auto h-full justify-center gap-8 transform scale-[0.85] origin-top animate-in fade-in duration-1000">
        
        {/* HEADER SECTION - FULLY TRANSPARENT */}
        <div className="text-center border-b border-white/10 pb-12">
          <h1 className="text-[10px] font-black tracking-[0.5em] uppercase text-white/40 mb-4">
            Neural Authority Index
          </h1>
          <div className="text-[10rem] font-black italic leading-none text-transparent bg-clip-text bg-gradient-to-b from-white to-white/10 drop-shadow-[0_0_50px_rgba(255,255,255,0.2)]">
            84.2
          </div>
          <p className="text-xs font-mono text-emerald-400 uppercase tracking-widest mt-4 flex items-center justify-center gap-2">
            <ShieldCheck size={14} className="animate-pulse" /> Market Dominance: Elite Status
          </p>
        </div>

        {/* GRID SECTION - REMOVED BLUR, FULLY TRANSPARENT */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {scores.map((s, i) => (
            <div 
              key={i} 
              className="bg-transparent border border-white/10 rounded-[2.5rem] p-8 text-center transition-all hover:border-white/30 hover:bg-white/[0.02] group shadow-[0_0_30px_rgba(0,0,0,0.3)]"
            >
              {/* Icon Container */}
              <div className={`p-4 rounded-full bg-white/5 inline-flex mb-6 transition-transform group-hover:scale-110 duration-500 ${s.color}`}>
                <s.icon size={24}/>
              </div>
              
              {/* Label */}
              <h3 className="text-[10px] font-black uppercase text-white/40 tracking-widest mb-2">
                {s.label}
              </h3>
              
              {/* Value */}
              <div className="text-3xl font-black italic tabular-nums">
                {s.val}<span className="text-sm text-white/20 ml-1 font-mono">%</span>
              </div>
              
              {/* Progress Bar Animation */}
              <div className="w-full h-1 bg-white/5 rounded-full mt-6 overflow-hidden">
                <div 
                  className={`h-full ${s.color.replace('text', 'bg')} transition-all duration-[1500ms] ease-out shadow-[0_0_10px_currentColor]`} 
                  style={{ 
                    width: `${s.val}%`,
                    boxShadow: `0 0 10px ${s.color === 'text-blue-400' ? '#60a5fa' : s.color === 'text-rose-400' ? '#fb7185' : s.color === 'text-amber-400' ? '#fbbf24' : '#34d399'}`
                  }} 
                />
              </div>
            </div>
          ))}
        </div>

        {/* FOOTER - NOT MASS-MADE. MADE BY MATH. */}
        <div className="text-center opacity-20">
            <p className="text-[8px] font-mono tracking-[0.8em] uppercase italic">
                Mathematical Sovereignty // GCC Node Active
            </p>
        </div>

      </div>
    </div>
  );
}