'use client';

import { EmptyState } from '@/components/maa/FigureNote';
import React from 'react';
import { Filter, AlertTriangle, Menu } from 'lucide-react';

// Truthfulness fix (2026-08-16): this page previously showed fabricated
// funnel volumes (1.2M -> 110K), a fabricated 82% "Leak Detected" drop-off,
// a fabricated "AI recommends 1-click checkout to recover ~40K monthly
// conversions" quote, and fabricated "92% Flow Score" / "14% Recovery Pot."
// scores — none backed by any query. No funnel-stage backend endpoint
// exists.
const FUNNEL_CONNECTED = false;

export default function FunnelIntelligence() {
  const stages: { name: string; status?: string }[] = [
    { name: 'Awareness' },
    { name: 'Interest' },
    { name: 'Decision' },
    { name: 'Action' },
  ];

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Night-Vision', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/22.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#6366F1]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1600px] mx-auto h-full gap-8 px-8 pt-20 pb-8">
          
          {/* HEADER - Centered Title */}
          <div className="flex flex-col items-center border-b border-white/20 pb-6">
            <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4 text-[#F8FAFC]">
              <Filter className="text-[#6366F1]" size={36}/> Funnel Intelligence
            </h1>
          </div>

          {!FUNNEL_CONNECTED && (
            <div className="p-4 border-2 border-amber-500/40 bg-amber-500/10 rounded-2xl">
              <p className="text-amber-400 font-mono text-xs leading-relaxed uppercase tracking-wide">
                <EmptyState message="Connect your channels to see your funnel." href="/settings/integrations" action="Connect data" />
              </p>
            </div>
          )}

          <div className="flex-1 grid grid-cols-12 gap-8 items-center">
            {/* Left Side: Funnel Stages - Minimum Blur */}
            <div className="col-span-12 lg:col-span-7 flex flex-col gap-4">
              {stages.map((stage, i) => (
                <div
                  key={i}
                  className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 relative transition-all duration-500 hover:scale-[1.02] hover:bg-white/15"
                  style={{ width: `${100 - i * 10}%`, marginLeft: `${i * 5}%` }}
                >
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="text-xs font-black uppercase text-[#6366F1] tracking-widest">{stage.name}</h3>
                      <div className="text-lg font-black italic text-white/40">Nothing here yet</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-mono text-[#EEF2FF]/50 uppercase mb-1">Drop-off</div>
                      <div className="text-sm font-black text-white/30">—</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Right Side: Diagnosis Card - Minimum Blur */}
            <div className="col-span-12 lg:col-span-5 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-10 flex flex-col gap-8">
              <h3 className="text-sm font-black uppercase tracking-widest text-[#EEF2FF]/70">Neural Leak Diagnosis</h3>
              <div className="space-y-6">
                <div className="p-6 bg-white/5 border border-white/10 rounded-2xl">
                  <p className="text-xs text-[#EEF2FF]/40 leading-relaxed"><EmptyState message="Leak diagnosis needs funnel data." href="/settings/integrations" action="Connect data" /></p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-white/10 border border-white/20 rounded-xl text-center">
                    <div className="text-sm font-black text-white/30">—</div>
                    <div className="text-[9px] uppercase text-[#EEF2FF]/50 mt-1 font-bold">Flow Score</div>
                  </div>
                  <div className="p-4 bg-white/10 border border-white/20 rounded-xl text-center">
                    <div className="text-sm font-black text-white/30">—</div>
                    <div className="text-[9px] uppercase text-[#EEF2FF]/50 mt-1 font-bold">Recovery Pot.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}