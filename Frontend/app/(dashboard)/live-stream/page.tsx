'use client';

import React from 'react';
import { Radio, Activity, Eye, MessageSquare, Share2, Globe } from 'lucide-react';

export default function LiveStream() {
  return (
    /* 🔒 h-screen and overflow-hidden prevent the page from ever scrolling */
    <div className="relative w-full h-screen flex flex-col p-6 gap-4 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/live.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% & Forced to fit Viewport */}
      <div className="relative z-10 flex flex-col w-full max-w-[1600px] mx-auto h-full max-h-full gap-4 transform scale-[0.85] origin-top overflow-hidden">
        
        {/* TOP STATUS BAR */}
        <div className="flex-shrink-0 flex justify-between items-center bg-transparent border border-white/20 rounded-2xl p-4 shadow-[0_0_20px_rgba(0,0,0,0.3)]">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1 bg-rose-600 rounded-full shadow-[0_0_15px_rgba(225,29,72,0.4)]">
              <Radio size={12} className="animate-pulse" />
              <span className="text-[10px] font-black uppercase tracking-widest">Live Tactical Feed</span>
            </div>
            <span className="text-[10px] font-mono text-white/40 uppercase tracking-tighter">Channel: Global_Aggregate_01</span>
          </div>
          <div className="flex gap-8">
            <div className="flex items-center gap-2"><Eye size={14} className="text-white/40"/><span className="text-xs font-bold font-mono">14.2k</span></div>
            <div className="flex items-center gap-2"><MessageSquare size={14} className="text-white/40"/><span className="text-xs font-bold font-mono">842</span></div>
            <div className="flex items-center gap-2"><Share2 size={14} className="text-white/40"/><span className="text-xs font-bold font-mono">1.1k</span></div>
          </div>
        </div>

        {/* MAIN GRID - flex-1 allows this section to expand to fill remaining height */}
        <div className="flex-1 grid grid-cols-12 gap-6 min-h-0 overflow-hidden">
          
          {/* PRIMARY FEED VISUAL */}
          <div className="col-span-12 lg:col-span-8 bg-transparent border border-white/10 rounded-[2.5rem] relative overflow-hidden group shadow-[0_0_40px_rgba(0,0,0,0.5)]">
            <div className="absolute inset-0 flex items-center justify-center">
               <Activity size={80} className="text-white/5 group-hover:text-emerald-500/10 transition-colors duration-700" />
               <div className="absolute bottom-10 left-10 right-10 flex justify-between items-end">
                  <div>
                    <h3 className="text-xl font-black uppercase italic tracking-tighter">Neural Overlay Active</h3>
                    <p className="text-[10px] font-mono text-emerald-400 mt-1 uppercase tracking-widest">Tracking user intent vectors...</p>
                  </div>
                  <div className="flex gap-2">
                    <div className="w-24 h-1 bg-white/10 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 w-2/3 shadow-[0_0_10px_rgba(16,185,129,0.5)]" />
                    </div>
                  </div>
               </div>
            </div>
          </div>

          {/* SIDE LOGS - flex-col with overflow-hidden ensures internal scrolling only */}
          <div className="col-span-12 lg:col-span-4 flex flex-col gap-4 overflow-hidden h-full">
            
            {/* Event Stream Card - flex-1 takes up top space */}
            <div className="flex-1 min-h-0 bg-transparent border border-white/10 rounded-[2rem] p-6 flex flex-col overflow-hidden shadow-[0_0_20px_rgba(0,0,0,0.2)]">
               <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-white/40 mb-4 flex items-center gap-2">
                 <Globe size={14} className="text-emerald-500"/> Event Stream
               </h3>
               {/* Internal Scrollbar only for this list */}
               <div className="space-y-4 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                 {[1,2,3,4,5,6,7,8,9,10].map((_, i) => (
                   <div key={i} className="flex gap-4 items-start border-b border-white/5 pb-4 hover:border-white/10 transition-colors">
                      <span className="text-[10px] font-mono text-rose-500 shrink-0">02:14:0{i}</span>
                      <p className="text-[11px] leading-relaxed text-white/60">
                        <span className="text-white font-bold italic">User_849</span> triggered <span className="text-emerald-400 font-bold">Conversion</span>.
                      </p>
                   </div>
                 ))}
               </div>
            </div>

            {/* Efficiency Card - Fixed height at the bottom */}
            <div className="h-32 flex-shrink-0 bg-transparent border border-white/10 rounded-[2rem] p-5 flex flex-col justify-center shadow-[0_0_20px_rgba(0,0,0,0.2)] relative overflow-hidden">
               <div className="absolute inset-0 bg-blue-600/5 pointer-events-none" />
               <span className="text-[10px] font-black text-white/40 uppercase mb-1 tracking-[0.2em]">Live Efficiency</span>
               <div className="text-3xl font-black italic">98.4<span className="text-sm text-white/20 ml-1 font-mono">%</span></div>
               <div className="w-full h-1 bg-white/10 rounded-full mt-3 overflow-hidden">
                  <div className="h-full bg-blue-500 w-[98.4%] shadow-[0_0_10px_rgba(59,130,246,0.5)]" />
               </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}