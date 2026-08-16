'use client';

import React from 'react';
import { ShieldCheck, Zap, TrendingUp, Users, Search, Activity, Menu } from 'lucide-react';

// Truthfulness fix (2026-08-16): this page previously displayed a fabricated
// "Neural Authority Index" score of 84.2 and four fabricated percentage
// scores (Organic Traffic 88%, Conversion Velocity 91%, etc.) with zero
// backend wiring. No `/api/dominance` or equivalent endpoint exists — this
// business capability overlaps conceptually with the spec's
// /market-opportunity competitor-scoring section, which is a real, separate
// page. Rather than invent a new backend contract or silently fabricate
// scores, this now shows an honest NOT CONNECTED state.
const DOMINANCE_METRICS_CONNECTED = false;

const scores = [
  { label: 'Organic Traffic', icon: Search, color: 'text-[#C7D2FE]' },
  { label: 'Brand Engagement', icon: Activity, color: 'text-[#E0E7FF]' },
  { label: 'Conversion Velocity', icon: Zap, color: 'text-[#C7D2FE]' },
  { label: 'Community Trust', icon: Users, color: 'text-[#E0E7FF]' },
];

export default function MarketDominance() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Soft-Data', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/16.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#C7D2FE]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1400px] mx-auto gap-8 px-8 pt-16 pb-8 h-full justify-center">

          {!DOMINANCE_METRICS_CONNECTED && (
            <div className="p-4 border-2 border-amber-500/40 bg-amber-500/10 rounded-2xl text-center">
              <p className="text-amber-400 font-mono text-xs leading-relaxed uppercase tracking-wide">
                NOT CONNECTED · This score has no backend source yet. See /market-opportunity for real competitor scoring.
              </p>
            </div>
          )}

          {/* HEADER SECTION - Centered Title */}
          <div className="text-center border-b border-white/20 pb-10">
            <h1 className="text-[10px] font-black tracking-[0.5em] uppercase text-[#E0E7FF]/60 mb-4">
              Neural Authority Index
            </h1>
            <div className="text-[10rem] font-black italic leading-none text-white/30 drop-shadow-[0_0_50px_rgba(199,210,254,0.15)]">
              —
            </div>
            <p className="text-xs font-mono text-[#C7D2FE]/60 uppercase tracking-widest mt-4 flex items-center justify-center gap-2">
              <ShieldCheck size={14} /> NOT CONNECTED
            </p>
          </div>

          {/* GRID SECTION - Minimum Blur */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {scores.map((s, i) => (
              <div
                key={i}
                className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 text-center transition-all hover:border-[#C7D2FE]/50 hover:bg-white/15 group"
              >
                {/* Icon Container */}
                <div className={`p-4 rounded-full bg-white/10 inline-flex mb-5 transition-transform group-hover:scale-110 duration-500 ${s.color}`}>
                  <s.icon size={24}/>
                </div>

                {/* Label */}
                <h3 className="text-[10px] font-black uppercase text-[#E0E7FF]/60 tracking-widest mb-2">
                  {s.label}
                </h3>

                {/* Value */}
                <div className="text-2xl font-black italic tabular-nums text-white/40">
                  NOT CONNECTED
                </div>

                {/* Progress Bar - static, no fabricated fill */}
                <div className="w-full h-1 bg-white/10 rounded-full mt-6 overflow-hidden">
                  <div className="h-full bg-white/10 rounded-full" style={{ width: '0%' }} />
                </div>
              </div>
            ))}
          </div>

          {/* FOOTER */}
          <div className="text-center opacity-40 mt-4">
            <p className="text-[8px] font-mono tracking-[0.8em] uppercase italic text-[#FFFFFF]">
              Mathematical Sovereignty // GCC Node Active
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
