'use client';

import { EmptyState } from '@/components/maa/FigureNote';
import React from 'react';
import { Fingerprint, BarChart3, Target, History, RefreshCw, Menu } from 'lucide-react';

// Truthfulness fix (2026-08-16): this page previously displayed four
// fabricated "Day Zero" metrics (Initial Market Authority 14.2/100, Avg.
// Acquisition Cost $42.10, etc.) plus fake "Verified"/"Locked" status
// indicators, none backed by any query. No baseline-snapshot backend
// endpoint exists in Backend/main.py.
const BASELINE_CONNECTED = false;

export default function BaselineSnapshot() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Minimalist AI', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/25.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#38BDF8]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar and top spacing */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1400px] mx-auto gap-8 px-8 pt-20 pb-8">
          
          {/* HEADER SECTION - Centered Title */}
          <div className="flex flex-col items-center border-b border-white/20 pb-6">
            <div className="text-center">
              <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center justify-center gap-4 text-[#FFFFFF]">
                <Fingerprint className="text-[#38BDF8]" size={36} /> Baseline Snapshot
              </h1>
              <p className="text-[10px] font-mono text-[#BAE6FD]/60 uppercase tracking-[0.5em] mt-2 italic">Neural Zero-Point Calibration</p>
            </div>
            <div className="mt-4">
              <button className="flex items-center gap-2 px-6 py-2 bg-transparent border border-white/30 rounded-full text-[10px] font-black uppercase tracking-widest text-[#FFFFFF] hover:bg-white hover:text-[#075985] transition-all group">
                <RefreshCw size={12} className="group-hover:rotate-180 transition-transform duration-500" /> Recalibrate
              </button>
            </div>
          </div>

          {!BASELINE_CONNECTED && (
            <div className="p-4 border-2 border-amber-500/40 bg-amber-500/10 rounded-2xl">
              <p className="text-amber-400 font-mono text-xs leading-relaxed uppercase tracking-wide">
                <EmptyState message="Connect your channels to set a baseline." href="/settings/integrations" action="Connect data" />
              </p>
            </div>
          )}

          <div className="grid grid-cols-12 gap-8 mt-4">

            {/* Static Metrics at Day Zero - Minimum Blur Cards */}
            <div className="col-span-12 lg:col-span-8 grid grid-cols-2 gap-6">
              {[
                { label: 'Initial Market Authority' },
                { label: 'Avg. Acquisition Cost' },
                { label: 'Funnel Leak Rate' },
                { label: 'Organic Baseline' },
              ].map((stat, i) => (
                <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-8 relative group overflow-hidden hover:border-[#38BDF8]/50 transition-all">
                  {/* Background Icon Detail */}
                  <div className="absolute top-0 right-0 p-6 opacity-[0.05] group-hover:opacity-[0.08] transition-opacity pointer-events-none">
                    <Target size={80} />
                  </div>

                  <div className="text-[10px] font-black text-[#BAE6FD]/60 uppercase tracking-widest mb-2">{stat.label}</div>
                  <div className="text-2xl font-black italic text-white/40">Nothing here yet</div>
                </div>
              ))}
            </div>

            {/* DNA Archive Panel - Minimum Blur */}
            <div className="col-span-12 lg:col-span-4 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-[2.5rem] p-10 flex flex-col">
              <h3 className="text-xs font-black uppercase tracking-widest text-[#38BDF8] mb-8 flex items-center gap-2">
                <History size={16}/> Snapshot Logic
              </h3>

              <div className="space-y-6 flex-1">
                <p className="text-xs text-[#BAE6FD]/40 leading-relaxed italic border-l-2 border-white/20 pl-4">
                  <EmptyState message="A baseline appears once your channels report data." href="/settings/integrations" action="Connect data" />
                </p>

                <div className="space-y-4 pt-6">
                  <div className="flex justify-between text-[10px] font-mono border-b border-white/10 pb-2 uppercase tracking-widest text-[#BAE6FD]/50">
                    <span>Data Integrity</span>
                    <span className="text-white/30 font-bold">Unknown</span>
                  </div>
                  <div className="flex justify-between text-[10px] font-mono border-b border-white/10 pb-2 uppercase tracking-widest text-[#BAE6FD]/50">
                    <span>API Sync Status</span>
                    <span className="text-white/30 font-bold"><a href="/settings/integrations">Connect</a></span>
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