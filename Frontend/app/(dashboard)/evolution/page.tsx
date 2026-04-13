'use client';

import React from 'react';
import { Milestone, TrendingUp, ShieldCheck, Zap, History, ChevronRight, Menu } from 'lucide-react';

export default function BrandEvolution() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Bio-Metric', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/13.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#84CC16]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-center text-[#FFFFFF]">
                Brand Evolution
              </h1>
              <p className="text-[#84CC16] font-mono text-[10px] mt-2 tracking-[0.3em] uppercase text-center">
                Tracking DNA Progression & Market Authority
              </p>
              <div className="flex items-center gap-4 bg-white/10 backdrop-blur-[2px] border border-white/20 px-4 py-2 rounded-full mt-4">
                <span className="text-[10px] font-bold text-[#ECFCCB]/60 uppercase">Current Phase:</span>
                <span className="text-xs font-black text-[#84CC16] uppercase tracking-widest">Market Penetration</span>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-6">
              
              {/* Brand Equity Score - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col items-center justify-center relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[#84CC16]/50 to-transparent" />
                <h3 className="text-[11px] font-black text-[#ECFCCB]/60 uppercase tracking-widest mb-8">Equity Growth Index</h3>
                <div className="relative w-40 h-40 flex items-center justify-center">
                  <svg className="w-full h-full transform -rotate-90">
                    <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
                    <circle cx="80" cy="80" r="70" fill="none" stroke="#84CC16" strokeWidth="4" strokeDasharray="440" strokeDashoffset="110" strokeLinecap="round" />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-4xl font-black italic text-[#FFFFFF]">75.4</span>
                    <span className="text-[10px] font-mono text-[#84CC16]">+12.2%</span>
                  </div>
                </div>
                <p className="text-[11px] text-[#ECFCCB]/60 font-mono mt-8 text-center uppercase tracking-tighter italic">
                  "Your brand authority has shifted from 'Emerging' to 'Contender' in the high-tech sector."
                </p>
              </div>

              {/* Historical vs Future Trajectory - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8">
                <h3 className="text-[11px] font-black text-[#84CC16] uppercase tracking-widest mb-6 flex items-center gap-2">
                  <History size={14}/> Progression Timeline
                </h3>
                <div className="space-y-6">
                  {[
                    { phase: 'Phase 01: Core Launch', date: 'Jan 2024', status: 'Completed', detail: 'Established baseline DNA and initial market entry.' },
                    { phase: 'Phase 02: Expansion', date: 'June 2024', status: 'Active', detail: 'Scaling multi-channel presence and influencer integration.' },
                    { phase: 'Phase 03: Dominance', date: 'Jan 2025', status: 'Locked', detail: 'Automated global optimization and sector leadership.' }
                  ].map((item, i) => (
                    <div key={i} className={`flex items-start gap-6 p-4 rounded-xl border ${
                      item.status === 'Active' 
                        ? 'border-[#84CC16]/30 bg-[#84CC16]/10' 
                        : 'border-white/15 bg-white/5'
                    }`}>
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        item.status === 'Completed' 
                          ? 'bg-[#84CC16]/20 text-[#84CC16]' 
                          : item.status === 'Active' 
                            ? 'bg-[#84CC16]/20 text-[#84CC16] animate-pulse' 
                            : 'bg-white/10 text-white/30'
                      }`}>
                        {item.status === 'Completed' ? <ShieldCheck size={20}/> : <Zap size={20}/>}
                      </div>
                      <div className="flex-1">
                        <div className="flex justify-between items-center mb-1">
                          <h4 className="text-sm font-black uppercase text-[#FFFFFF]">{item.phase}</h4>
                          <span className="text-[10px] font-mono text-[#ECFCCB]/50">{item.date}</span>
                        </div>
                        <p className="text-xs text-[#ECFCCB]/60 leading-relaxed">{item.detail}</p>
                      </div>
                      <ChevronRight size={16} className="text-[#ECFCCB]/30 self-center" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}