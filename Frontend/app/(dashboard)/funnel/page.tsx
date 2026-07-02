'use client';

import React from 'react';
import { Filter, AlertTriangle, Menu } from 'lucide-react';

export default function FunnelIntelligence() {
  const stages = [
    { name: 'Awareness', volume: '1.2M', drop: '40%', status: 'Stable' },
    { name: 'Interest', volume: '720K', drop: '82%', status: 'Leak Detected' },
    { name: 'Decision', volume: '130K', drop: '15%', status: 'Optimized' },
    { name: 'Action', volume: '110K', drop: '0%', status: 'Target' },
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
                      <div className="text-2xl font-black italic text-[#F8FAFC]">{stage.volume}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-mono text-[#EEF2FF]/50 uppercase mb-1">Drop-off</div>
                      <div className={`text-sm font-black ${stage.drop === '82%' ? 'text-[#6366F1] animate-pulse' : 'text-[#F8FAFC]'}`}>
                        {stage.drop}
                      </div>
                    </div>
                  </div>
                  
                  {stage.status === 'Leak Detected' && (
                    <div className="absolute -right-4 top-1/2 -translate-y-1/2 bg-[#6366F1] text-[#312E81] font-black text-[9px] px-3 py-1 rounded-full uppercase flex items-center gap-2 shadow-lg">
                      <AlertTriangle size={10}/> Leak Detected
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Right Side: Diagnosis Card - Minimum Blur */}
            <div className="col-span-12 lg:col-span-5 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-10 flex flex-col gap-8">
              <h3 className="text-sm font-black uppercase tracking-widest text-[#EEF2FF]/70">Neural Leak Diagnosis</h3>
              <div className="space-y-6">
                <div className="p-6 bg-[#6366F1]/10 border border-[#6366F1]/30 rounded-2xl">
                  <p className="text-xs italic text-[#6366F1] leading-relaxed uppercase font-black mb-2">Stage: Interest -{'>'} Decision</p>
                  <p className="text-xs text-[#EEF2FF]/80 leading-relaxed">Checkout friction identified on mobile devices. AI recommends implementing 1-click checkout to recover ~40K monthly conversions.</p>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-white/10 border border-white/20 rounded-xl text-center">
                    <div className="text-xl font-black text-[#6366F1]">92%</div>
                    <div className="text-[9px] uppercase text-[#EEF2FF]/50 mt-1 font-bold">Flow Score</div>
                  </div>
                  <div className="p-4 bg-white/10 border border-white/20 rounded-xl text-center">
                    <div className="text-xl font-black text-[#10B981]">14%</div>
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