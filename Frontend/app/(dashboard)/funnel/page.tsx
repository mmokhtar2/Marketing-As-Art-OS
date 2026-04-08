'use client';

import React from 'react';
import { Filter, AlertTriangle } from 'lucide-react';

export default function FunnelIntelligence() {
  const stages = [
    { name: 'Awareness', volume: '1.2M', drop: '40%', status: 'Stable' },
    { name: 'Interest', volume: '720K', drop: '82%', status: 'Leak Detected' },
    { name: 'Decision', volume: '130K', drop: '15%', status: 'Optimized' },
    { name: 'Action', volume: '110K', drop: '0%', status: 'Target' },
  ];

  return (
    <div className="relative w-full min-h-screen flex flex-col overflow-hidden bg-black text-white">
      {/* FIXED BACKGROUND SECTION 
          1. Path changed to relative '/assets/funnel.jpg'
          2. Opacity increased to 0.6 for better visibility
      */}
      <div 
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-60"
        style={{ backgroundImage: "url('/assets/funnel.jpg')" }}
      />
      
      {/* Zoomed Wrapper - Keeping everything transparent to let the image through */}
      <div className="relative z-10 flex flex-col w-full max-w-[1600px] mx-auto h-full p-8 gap-8 transform scale-[0.85] origin-top">
        
        <div className="flex justify-between items-center border-b border-white/10 pb-6 bg-transparent">
          <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4">
            <Filter className="text-purple-400" size={36}/> Funnel Intelligence
          </h1>
        </div>

        <div className="flex-1 grid grid-cols-12 gap-8 items-center bg-transparent">
          {/* Left Side: Funnel Stages (Transparent Cards) */}
          <div className="col-span-12 lg:col-span-7 flex flex-col gap-4">
            {stages.map((stage, i) => (
              <div 
                key={i} 
                className="bg-white/[0.06] border border-white/10 rounded-2xl p-6 relative transition-all duration-500 hover:scale-[1.02] hover:bg-white/[0.1]"
                style={{ width: `${100 - i * 10}%`, marginLeft: `${i * 5}%` }}
              >
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-xs font-black uppercase text-purple-400 tracking-widest">{stage.name}</h3>
                    <div className="text-2xl font-black italic">{stage.volume}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-mono text-white/40 uppercase mb-1">Drop-off</div>
                    <div className={`text-sm font-black ${stage.drop === '82%' ? 'text-rose-500 animate-pulse' : 'text-white'}`}>
                      {stage.drop}
                    </div>
                  </div>
                </div>
                
                {stage.status === 'Leak Detected' && (
                  <div className="absolute -right-4 top-1/2 -translate-y-1/2 bg-rose-500 text-black font-black text-[9px] px-3 py-1 rounded-full uppercase flex items-center gap-2">
                    <AlertTriangle size={10}/> Leak Detected
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Right Side: Diagnosis Card (Transparent) */}
          <div className="col-span-12 lg:col-span-5 bg-white/[0.04] border border-white/10 rounded-[3rem] p-10 flex flex-col gap-8">
            <h3 className="text-sm font-black uppercase tracking-widest text-white/60">Neural Leak Diagnosis</h3>
            <div className="space-y-6">
              <div className="p-6 bg-rose-500/10 border border-rose-500/20 rounded-2xl">
                 <p className="text-xs italic text-rose-400 leading-relaxed uppercase font-black mb-2">Stage: Interest -{'>'} Decision</p>
                 <p className="text-xs text-white/80 leading-relaxed">Checkout friction identified on mobile devices. AI recommends implementing 1-click checkout to recover ~40K monthly conversions.</p>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-white/5 border border-white/5 rounded-xl text-center">
                  <div className="text-xl font-black text-purple-400">92%</div>
                  <div className="text-[9px] uppercase text-white/40 mt-1 font-bold">Flow Score</div>
                </div>
                <div className="p-4 bg-white/5 border border-white/5 rounded-xl text-center">
                  <div className="text-xl font-black text-emerald-400">14%</div>
                  <div className="text-[9px] uppercase text-white/40 mt-1 font-bold">Recovery Pot.</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}