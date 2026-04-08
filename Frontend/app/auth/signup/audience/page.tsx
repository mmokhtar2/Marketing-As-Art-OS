'use client';

import React from 'react';
import { Target, Users, ArrowRight, ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function AudiencePage() {
  const router = useRouter();

  return (
    <div className="fixed inset-0 h-screen w-full overflow-hidden bg-black font-sans">
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center opacity-40"
        style={{
          backgroundImage: "url('/assets/dna.jpg')", // Ensure you have this asset
          filter: 'brightness(0.75) contrast(1.2) saturate(1.3)',
        }}
      />
      
      {/* Grid Overlay for Tactical Feel */}
      <div className="absolute inset-0 z-10 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:40px_40px]" />
      <div className="absolute inset-0 z-10 bg-gradient-to-br from-black/80 via-black/40 to-black/90" />

      {/* HEADER */}
      <div className="absolute top-10 left-1/2 -translate-x-1/2 z-20 text-center w-full">
        <h1 className="text-5xl font-black text-white tracking-[0.3em] drop-shadow-[0_0_15px_rgba(16,185,129,0.3)]">
          AUDIENCE
        </h1>
        <p className="text-emerald-400 text-xs tracking-[0.4em] mt-2 font-mono">
          NEURAL TARGETING SYSTEM // STAGE 03
        </p>
      </div>

      {/* NAVIGATION - BACK */}
      <button
        onClick={() => router.push('/onboarding/ecosystem-connect')}
        className="absolute top-12 left-10 z-30 flex items-center gap-3 text-slate-400 hover:text-emerald-400 transition-colors uppercase text-[10px] tracking-[0.3em] font-black group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
        Back to Ecosystem
      </button>

      <div className="absolute inset-0 z-20 flex justify-between items-center px-10">
        {/* LEFT PANEL */}
        <div className="w-[420px] bg-white/5 backdrop-blur-xl border border-emerald-500/20 rounded-3xl p-8 shadow-[0_0_40px_rgba(16,185,129,0.05)]">
          <div className="flex items-center gap-3 mb-8">
            <Target className="text-emerald-500" size={24} />
            <h2 className="text-xl font-black text-white uppercase tracking-wider">
              AUDIENCE_TARGET
            </h2>
          </div>

          <div className="space-y-6">
            <div>
              <label className="text-[10px] text-emerald-500 font-black uppercase mb-2 block tracking-widest font-mono">
                Primary_Segment_Focus
              </label>
              <select className="w-full bg-black/60 border border-emerald-500/20 p-4 text-white text-xs font-bold uppercase focus:border-emerald-500 outline-none transition-colors appearance-none">
                <option>High-Net-Worth Individuals (HNWI)</option>
                <option>Tech-Forward Enterprise</option>
                <option>Gen-Z Digital Natives</option>
                <option>Mass-Market Retail</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-emerald-500 font-black uppercase mb-2 block tracking-widest font-mono">
                Geographic_Neural_Zone
              </label>
              <input
                type="text"
                placeholder="DUBAI, UAE // GLOBAL"
                className="w-full bg-black/60 border border-emerald-500/20 p-4 text-white text-xs font-bold uppercase placeholder:opacity-30 focus:border-emerald-500 outline-none transition-colors"
              />
            </div>

            <div>
              <label className="text-[10px] text-emerald-500 font-black uppercase mb-2 block tracking-widest font-mono">
                Psychographic_Pain_Points
              </label>
              <textarea
                rows={4}
                placeholder="INEFFICIENT_MARKETING, LACK_OF_SCALABILITY..."
                className="w-full bg-black/60 border border-emerald-500/20 p-4 text-white text-xs font-bold uppercase placeholder:opacity-30 focus:border-emerald-500 outline-none transition-colors resize-none"
              />
            </div>
          </div>
        </div>

        {/* RIGHT PANEL */}
        <div className="w-[420px] flex flex-col gap-6">
          <div className="bg-white/5 backdrop-blur-xl border border-amber-500/20 rounded-3xl p-8 flex flex-col justify-between min-h-[460px] shadow-[0_0_40px_rgba(245,158,11,0.05)]">
            <div className="text-center mt-10">
              <div className="relative w-24 h-24 mx-auto mb-6">
                <div className="absolute inset-0 border-t-2 border-amber-500/50 rounded-full animate-spin" />
                <Users className="w-full h-full p-6 text-amber-500/40" />
              </div>

              <h3 className="text-amber-500 font-black text-lg uppercase tracking-widest mb-3">
                Neural_Preview_Standby
              </h3>

              <p className="text-[10px] text-slate-400 font-mono tracking-widest uppercase leading-loose max-w-[260px] mx-auto">
                System is ready to cluster your audience segments. Data nodes synced.
              </p>
            </div>

            <button
              onClick={() => router.push('/the-war-room')}
              className="group relative w-full overflow-hidden bg-amber-500/10 border border-amber-500/40 p-5 mt-8 hover:bg-amber-500 transition-all duration-500"
            >
              <div className="absolute inset-0 w-0 bg-amber-500 group-hover:w-full transition-all duration-500 ease-out z-0" />
              <div className="relative z-10 flex items-center justify-between text-amber-500 group-hover:text-black font-black uppercase text-[11px] tracking-[0.4em]">
                <span>Initialize Core OS</span>
                <ArrowRight className="group-hover:translate-x-2 transition-transform" />
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}