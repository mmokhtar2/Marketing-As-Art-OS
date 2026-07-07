"use client";
import React from "react";
import Panel from "./Panel";

export default function BrainHero() {
  return (
    <Panel className="min-h-[350px] flex flex-col items-center justify-center border-[#f59e0b]/20 shadow-[0_0_50px_rgba(245,158,11,0.05)]">
      {/* Neural Link Status Indicator */}
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <span className="text-[8px] font-black text-[#f59e0b] uppercase tracking-widest">Neural Link</span>
        <div className="h-2 w-2 rounded-full bg-[#f59e0b] shadow-[0_0_10px_#f59e0b] animate-pulse" />
      </div>
      
      <div className="flex flex-col items-center gap-8">
        {/* Technical Spinning Ring */}
        <div className="relative h-56 w-56 flex items-center justify-center rounded-full border border-white/5">
          {/* Inner Glow */}
          <div className="absolute inset-4 rounded-full bg-[#f59e0b]/5 blur-2xl" />
          
          {/* Rotating Outer Ring */}
          <div className="absolute inset-0 rounded-full border-t-2 border-b-2 border-[#f59e0b]/40 animate-[spin_4s_linear_infinite]" />
          <div className="absolute inset-2 rounded-full border-l border-r border-white/10 animate-[spin_10s_linear_infinite_reverse]" />
          
          <div className="text-center z-10">
            <p className="text-[10px] text-zinc-500 uppercase tracking-[0.5em] font-black mb-1">Intelligence</p>
            <p className="text-6xl font-black text-white tracking-tighter italic">98.2<span className="text-[#f59e0b] text-3xl">%</span></p>
            <p className="text-[8px] text-[#f59e0b] uppercase mt-2 font-mono tracking-[0.3em] font-bold">Accuracy Rating</p>
          </div>
        </div>
        
        {/* Module Status Badges */}
        <div className="flex gap-4">
          <div className="flex items-center gap-2 px-4 py-1.5 border border-emerald-500/20 bg-emerald-500/5 rounded-sm">
            <div className="h-1 w-1 bg-emerald-500 rounded-full" />
            <span className="text-[9px] font-black text-emerald-500 uppercase tracking-widest">System Live</span>
          </div>
          <div className="flex items-center gap-2 px-4 py-1.5 border border-[#f59e0b]/20 bg-[#f59e0b]/5 rounded-sm">
            <span className="text-[9px] font-black text-[#f59e0b] uppercase tracking-widest">Model v4.2</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}