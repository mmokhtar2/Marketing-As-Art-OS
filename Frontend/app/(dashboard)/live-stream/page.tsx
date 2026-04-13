'use client';

import React from 'react';
import { Radio, Activity, Eye, MessageSquare, Share2, Globe, Menu } from 'lucide-react';

export default function LiveStream() {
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
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1600px] mx-auto h-full gap-4 px-8 pt-20 pb-8">
          
          {/* HEADER - Centered Title */}
          <div className="flex-shrink-0 flex flex-col items-center gap-4">
            <h1 className="text-4xl font-black tracking-widest uppercase italic text-[#FFFFFF] text-center">Live Stream</h1>
            <p className="text-[#FECACA]/60 text-[10px] font-mono uppercase tracking-wider text-center">Real-time Tactical Intelligence Feed</p>
          </div>

          {/* TOP STATUS BAR - Minimum Blur */}
          <div className="flex-shrink-0 flex justify-between items-center bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 px-3 py-1 bg-[#EF4444] rounded-full shadow-lg">
                <Radio size={12} className="animate-pulse" />
                <span className="text-[10px] font-black uppercase tracking-widest text-[#FFFFFF]">Live Tactical Feed</span>
              </div>
              <span className="text-[10px] font-mono text-[#FECACA]/50 uppercase tracking-tighter">Channel: Global_Aggregate_01</span>
            </div>
            <div className="flex gap-8">
              <div className="flex items-center gap-2"><Eye size={14} className="text-[#FECACA]/50"/><span className="text-xs font-bold font-mono text-[#FFFFFF]">14.2k</span></div>
              <div className="flex items-center gap-2"><MessageSquare size={14} className="text-[#FECACA]/50"/><span className="text-xs font-bold font-mono text-[#FFFFFF]">842</span></div>
              <div className="flex items-center gap-2"><Share2 size={14} className="text-[#FECACA]/50"/><span className="text-xs font-bold font-mono text-[#FFFFFF]">1.1k</span></div>
            </div>
          </div>

          {/* MAIN GRID */}
          <div className="flex-1 grid grid-cols-12 gap-6 min-h-0">
            
            {/* PRIMARY FEED VISUAL - Minimum Blur */}
            <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl relative overflow-hidden group">
              <div className="absolute inset-0 flex items-center justify-center">
                <Activity size={80} className="text-[#FECACA]/10 group-hover:text-[#EF4444]/20 transition-colors duration-700" />
                <div className="absolute bottom-10 left-10 right-10 flex justify-between items-end">
                  <div>
                    <h3 className="text-xl font-black uppercase italic tracking-tighter text-[#FFFFFF]">Neural Overlay Active</h3>
                    <p className="text-[10px] font-mono text-[#EF4444] mt-1 uppercase tracking-widest">Tracking user intent vectors...</p>
                  </div>
                  <div className="flex gap-2">
                    <div className="w-24 h-1 bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-[#EF4444] w-2/3 shadow-lg" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* SIDE LOGS */}
            <div className="col-span-12 lg:col-span-4 flex flex-col gap-4 overflow-hidden h-full">
              
              {/* Event Stream Card - Minimum Blur */}
              <div className="flex-1 min-h-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 flex flex-col overflow-hidden">
                <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-[#FECACA]/60 mb-4 flex items-center gap-2">
                  <Globe size={14} className="text-[#EF4444]"/> Event Stream
                </h3>
                <div className="space-y-4 flex-1 overflow-y-auto pr-2">
                  {[1,2,3,4,5,6,7,8].map((_, i) => (
                    <div key={i} className="flex gap-4 items-start border-b border-white/10 pb-4 hover:border-white/20 transition-colors">
                      <span className="text-[10px] font-mono text-[#EF4444] shrink-0">02:14:0{i}</span>
                      <p className="text-[11px] leading-relaxed text-[#FECACA]/70">
                        <span className="text-[#FFFFFF] font-bold italic">User_849</span> triggered <span className="text-[#EF4444] font-bold">Conversion</span>.
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Efficiency Card - Minimum Blur */}
              <div className="h-32 flex-shrink-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-5 flex flex-col justify-center relative overflow-hidden">
                <div className="absolute inset-0 bg-[#EF4444]/5 pointer-events-none" />
                <span className="text-[10px] font-black text-[#FECACA]/60 uppercase mb-1 tracking-[0.2em]">Live Efficiency</span>
                <div className="text-3xl font-black italic text-[#FFFFFF]">98.4<span className="text-sm text-[#FECACA]/40 ml-1 font-mono">%</span></div>
                <div className="w-full h-1 bg-white/10 rounded-full mt-3 overflow-hidden">
                  <div className="h-full bg-[#EF4444] w-[98.4%] shadow-lg" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}