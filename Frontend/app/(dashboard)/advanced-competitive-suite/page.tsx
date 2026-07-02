'use client';

import React from 'react';
import { Radar, Hexagon, Layers, Compass, Zap, Target, Menu } from 'lucide-react';

export default function AdvancedCompetitiveSuite() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Soft-Data', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      {/* Background - Full frame cover - UPDATED BG LINK */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/5.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#C7D2FE]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar and top spacing */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-8 px-8 pt-20 pb-8">
          
          {/* HEADER SECTION - Centered Title */}
          <div className="flex flex-col items-center border-b border-white/20 pb-6 gap-4">
            <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4 text-[#FFFFFF]">
              <Compass className="text-[#C7D2FE]" size={36}/> Competitive Intelligence Suite
            </h1>
            <div className="flex gap-4">
              <button className="px-6 py-2 bg-transparent border border-white/30 rounded-full text-[10px] font-black uppercase tracking-widest text-[#FFFFFF] hover:bg-white/10 transition-all">
                Radar Scan
              </button>
              <button className="px-6 py-2 bg-[#C7D2FE] text-[#3730A3] rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-[#E0E7FF] transition-all">
                Live Map
              </button>
            </div>
          </div>

          <div className="grid grid-cols-12 gap-8 h-[550px] mt-4">
            
            {/* Market Position Map (X/Y) - Minimum Blur */}
            <div className="col-span-12 lg:col-span-8 bg-white/5 backdrop-blur-[2px] border border-white/20 rounded-[3rem] p-10 relative overflow-hidden">
               <div className="absolute inset-10 border-l border-b border-white/20 flex items-center justify-center">
                  <span className="absolute bottom-[-25px] text-[9px] uppercase font-mono text-[#E0E7FF]/60 tracking-[0.2em]">Value Perception</span>
                  <span className="absolute left-[-45px] rotate-[-90deg] text-[9px] uppercase font-mono text-[#E0E7FF]/60 tracking-[0.2em]">Innovation Scale</span>
                  
                  {/* Competitor Nodes */}
                  <div className="absolute top-1/4 right-1/4 group cursor-pointer z-20">
                     <div className="w-12 h-12 bg-[#C7D2FE]/30 border border-[#C7D2FE] rounded-full flex items-center justify-center animate-pulse">
                        <span className="text-[10px] font-black text-[#FFFFFF]">YOU</span>
                     </div>
                  </div>

                  {[1,2,3].map((_, i) => (
                    <div 
                      key={i} 
                      className="absolute w-8 h-8 bg-white/10 border border-white/30 rounded-full flex items-center justify-center hover:border-white/60 transition-all" 
                      style={{ top: `${i * 20 + 30}%`, left: `${i * 15 + 20}%` }}
                    >
                      <span className="text-[8px] font-black text-[#E0E7FF]/80">COMP_{i}</span>
                    </div>
                  ))}
               </div>
            </div>

            {/* Strategy Heatmap Sidebar - Minimum Blur */}
            <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
               <div className="bg-white/5 backdrop-blur-[2px] border border-white/20 rounded-[2rem] p-8 flex-1 hover:border-white/40 transition-all">
                  <h3 className="text-[10px] font-black text-[#C7D2FE] uppercase tracking-widest mb-6 flex items-center gap-2">
                    <Hexagon size={14}/> Strategy Heatmap
                  </h3>
                  <div className="space-y-4">
                    {['Ad-Spend Strategy', 'Content Velocity', 'Feature Parity', 'Price Dominance'].map((item, i) => (
                      <div key={i} className="flex justify-between items-center text-xs">
                        <span className="text-[#E0E7FF]/70 tracking-wider font-mono">{item}</span>
                        <span className={`font-black uppercase tracking-tighter ${i === 0 ? 'text-[#C7D2FE]' : 'text-[#2DD4BF]'}`}>
                          {i === 0 ? 'Aggressive' : 'Stable'}
                        </span>
                      </div>
                    ))}
                  </div>
               </div>

               <div className="bg-white/5 backdrop-blur-[2px] border border-white/20 rounded-[2rem] p-8 flex-1 hover:border-white/40 transition-all">
                  <h3 className="text-[10px] font-black text-[#E0E7FF]/60 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <Target size={14}/> Gap Analysis
                  </h3>
                  <p className="text-xs text-[#E0E7FF]/70 italic leading-relaxed font-light">
                    "Competitors are currently under-indexing in 'Sustainable Tech' keywords. Strategic pivot recommended for next 14 days."
                  </p>
               </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}