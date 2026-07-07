'use client';

import React, { useState } from 'react';
import { Sliders, TrendingUp, Play, DollarSign, Activity, Menu } from 'lucide-react';

export default function PredictionSim() {
  const [budget, setBudget] = useState(50);

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Rose-Glow', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/11.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#F43F5E]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto h-full gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER SECTION - Centered Title */}
            <div className="flex-shrink-0 flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4 text-[#F1F5F9]">
                <Activity className="text-[#F43F5E] animate-pulse" size={36} /> Prediction Sim
              </h1>
              <button className="mt-4 flex items-center gap-3 px-8 py-3 bg-[#F43F5E] text-white font-black text-xs uppercase italic tracking-widest rounded-full hover:scale-105 transition-all shadow-lg active:scale-95">
                <Play size={14}/> Start Simulation
              </button>
            </div>

            {/* MAIN CONTENT GRID */}
            <div className="flex-1 grid grid-cols-12 gap-8 min-h-0">
              
              {/* Simulation Controls - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col gap-8">
                <h3 className="text-[10px] font-black uppercase text-[#FFE4E6]/70 tracking-widest flex items-center gap-2">
                  <Sliders size={14} className="text-[#F43F5E]"/> Variable Inputs
                </h3>
                
                <div className="space-y-10">
                  <div className="space-y-3">
                    <div className="flex justify-between text-xs font-black uppercase">
                      <span className="text-[#FFE4E6]/80">Budget Injection</span>
                      <span className="text-[#F43F5E] font-mono tracking-widest">${budget}K</span>
                    </div>
                    <input 
                      type="range" min="0" max="500" value={budget} 
                      onChange={(e) => setBudget(parseInt(e.target.value))}
                      className="w-full h-1 bg-white/10 appearance-none rounded-full cursor-pointer accent-[#F43F5E] hover:accent-[#F43F5E] transition-all"
                    />
                  </div>
                  
                  {['Market Volatility', 'Competitor Pressure', 'Ad Efficiency'].map((v, i) => (
                    <div key={i} className="flex justify-between items-center border-b border-white/10 pb-4 group hover:border-[#F43F5E]/40 transition-colors">
                      <span className="text-xs text-[#FFE4E6]/70 group-hover:text-[#FFFFFF] transition-colors">{v}</span>
                      <div className="w-10 h-5 bg-white/10 rounded-full border border-white/20 group-hover:border-[#F43F5E]/50 transition-all" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Result Forecast - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col gap-6 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
                  <TrendingUp size={280} className="text-white" />
                </div>
                
                <h3 className="text-[10px] font-black uppercase text-[#F43F5E] tracking-widest">Neural Outcome Projection</h3>
                
                <div className="flex-1 flex flex-col justify-center gap-3">
                  <div className="text-[8rem] font-black italic tracking-tighter leading-none text-[#FFFFFF] drop-shadow-lg">
                    +{ (budget * 4.2).toFixed(1) }<span className="text-3xl text-[#FFE4E6]/40 ml-2 italic">%</span>
                  </div>
                  <p className="text-sm font-mono text-[#FFE4E6]/60 uppercase tracking-widest">Expected Revenue Growth Delta</p>
                </div>

                <div className="p-5 bg-white/10 border border-white/20 rounded-xl text-xs italic text-[#FFE4E6]/70 hover:border-[#F43F5E]/40 transition-colors duration-500">
                  <span className="text-[#F43F5E] font-black not-italic mr-2">AI INFERENCE:</span> 
                  "Under this scenario, diminishing returns on Meta Ads start at the 14-day mark. Channel diversification is required to maintain current ROI velocity."
                </div>
              </div>
            </div>

            {/* FOOTER */}
            <div className="flex-shrink-0 text-center opacity-40 pb-2">
              <p className="text-[8px] font-mono tracking-[1em] uppercase italic text-[#F1F5F9]">
                Mathematical Simulations // Node: DXB-Alpha
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}