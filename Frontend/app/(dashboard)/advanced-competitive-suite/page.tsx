'use client';

import React from 'react';
import { Radar, Hexagon, Layers, Compass, Zap, Target } from 'lucide-react';

export default function AdvancedCompetitiveSuite() {
  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/ACS.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 flex flex-col w-full h-full max-w-[1800px] mx-auto gap-8 transform scale-[0.85] origin-top">
        
        {/* HEADER SECTION */}
        <div className="flex justify-between items-center border-b border-white/10 pb-6">
          <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4">
            <Compass className="text-amber-400" size={36}/> Competitive Intelligence Suite
          </h1>
          <div className="flex gap-4">
            <button className="px-6 py-2 bg-transparent border border-white/20 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-white/5 transition-all">
              Radar Scan
            </button>
            <button className="px-6 py-2 bg-amber-500 text-black rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-amber-400 transition-all">
              Live Map
            </button>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-8 h-[600px]">
          
          {/* Market Position Map (X/Y) - Fully Transparent, No Blur */}
          <div className="col-span-12 lg:col-span-8 bg-transparent border border-white/10 rounded-[3rem] p-10 relative overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.2)]">
             <div className="absolute inset-10 border-l border-b border-white/10 flex items-center justify-center">
                <span className="absolute bottom-[-25px] text-[9px] uppercase font-mono text-white/40 tracking-[0.2em]">Value Perception</span>
                <span className="absolute left-[-45px] rotate-[-90deg] text-[9px] uppercase font-mono text-white/40 tracking-[0.2em]">Innovation Scale</span>
                
                {/* Competitor Nodes */}
                <div className="absolute top-1/4 right-1/4 group cursor-pointer z-20">
                   <div className="w-12 h-12 bg-amber-500/20 border border-amber-500 rounded-full flex items-center justify-center animate-pulse shadow-[0_0_15px_rgba(245,158,11,0.4)]">
                      <span className="text-[10px] font-black">YOU</span>
                   </div>
                </div>

                {[1,2,3].map((_, i) => (
                  <div 
                    key={i} 
                    className="absolute w-8 h-8 bg-white/5 border border-white/20 rounded-full flex items-center justify-center hover:border-white/50 transition-all" 
                    style={{ top: `${i * 20 + 30}%`, left: `${i * 15 + 20}%` }}
                  >
                    <span className="text-[8px] font-black opacity-60">COMP_{i}</span>
                  </div>
                ))}
             </div>
          </div>

          {/* Strategy Heatmap Sidebar - Fully Transparent, No Blur */}
          <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
             <div className="bg-transparent border border-white/10 rounded-[2rem] p-8 flex-1 hover:border-white/20 transition-all">
                <h3 className="text-[10px] font-black text-amber-400 uppercase tracking-widest mb-6 flex items-center gap-2">
                  <Hexagon size={14}/> Strategy Heatmap
                </h3>
                <div className="space-y-4">
                  {['Ad-Spend Strategy', 'Content Velocity', 'Feature Parity', 'Price Dominance'].map((item, i) => (
                    <div key={i} className="flex justify-between items-center text-xs">
                      <span className="text-white/60 tracking-wider font-mono">{item}</span>
                      <span className={`font-black uppercase tracking-tighter ${i === 0 ? 'text-amber-500' : 'text-emerald-400'}`}>
                        {i === 0 ? 'Aggressive' : 'Stable'}
                      </span>
                    </div>
                  ))}
                </div>
             </div>

             <div className="bg-transparent border border-white/10 rounded-[2rem] p-8 flex-1 hover:border-white/20 transition-all">
                <h3 className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-4 flex items-center gap-2">
                  <Target size={14}/> Gap Analysis
                </h3>
                <p className="text-xs text-white/50 italic leading-relaxed font-light">
                  "Competitors are currently under-indexing in 'Sustainable Tech' keywords. Strategic pivot recommended for next 14 days."
                </p>
             </div>
          </div>

        </div>
      </div>
    </div>
  );
}