'use client';

import React, { useState } from 'react';
import { Rocket, ShieldCheck, Zap, Loader2, Menu } from 'lucide-react';
import { FigureNote, NotComputed, RoadmapLabel } from '@/components/maa';

export default function AutomationPage() {
  const [status, setStatus] = useState("READY");

  const initiateLaunch = () => {
    setStatus("LAUNCHING");
    setTimeout(() => setStatus("LIVE"), 3000);
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Flow-State', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/12.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center">
        <div className="flex flex-col items-center justify-center space-y-20 w-full">
          <RoadmapLabel feature="Whole screen" />

          {/* CENTER LAUNCH BUTTON */}
          <div className="relative group">
            <div className={`absolute -inset-10 bg-[#00D1FF] rounded-full blur-3xl opacity-20 transition-all duration-1000 ${status === 'LAUNCHING' ? 'animate-pulse opacity-60' : 'group-hover:opacity-40'}`} />
            
            <button 
              onClick={initiateLaunch}
              disabled={status !== "READY"}
              className={`relative w-80 h-80 rounded-full border-2 border-white/20 flex flex-col items-center justify-center transition-all duration-500 overflow-hidden ${status === 'READY' ? 'hover:border-[#00D1FF] hover:scale-105' : ''}`}
            >
              {status === "READY" && (
                <>
                  <Rocket className="text-[#00D1FF] mb-4" size={64} />
                  <span className="text-xl font-black italic uppercase tracking-[0.3em] text-[#F1F5F9]">Launch</span>
                </>
              )}
              {status === "LAUNCHING" && <Loader2 className="text-[#00D1FF] animate-spin" size={64} />}
              {status === "LIVE" && <ShieldCheck className="text-[#00D1FF]" size={64} />}
            </button>
          </div>

          {/* STATUS CARDS - Minimum Blur */}
          <div className="grid grid-cols-3 gap-8 w-full max-w-6xl">
            {/* DATA-TRUTHFULNESS FIX (§9): these three cards previously rendered
                "Passed" / "Verified" / "0 ms Delay" as literals. Nothing on this
                page fetches anything — there is no validation service, no market
                sync and no latency probe wired to it — so those strings asserted
                a verified, zero-latency system that had never been measured.
                A false all-clear on a system-health surface is worse than a wrong
                KPI: it tells the operator not to investigate. Each slot now reads
                NOT AVAILABLE behind the standard disclosure chip until a real
                probe populates it. */}
            {[
              { label: "Neural Validation" },
              { label: "Market Sync" },
              { label: "API Handshake" }
            ].map((stat, i) => (
              <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 p-10 rounded-3xl text-center">
                <p className="text-[10px] font-black uppercase text-[#E0F7FA]/50 tracking-[0.5em] mb-2">{stat.label}</p>
                <p className="text-2xl font-black italic uppercase text-[#E0F7FA]">
                  <NotComputed />
                </p>
                <div className="mt-3 flex justify-center">
                  <FigureNote kind="not-connected" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}