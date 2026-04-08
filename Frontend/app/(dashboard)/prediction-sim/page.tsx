'use client';

import React, { useState } from 'react';
import { Sliders, TrendingUp, Play, DollarSign, Activity } from 'lucide-react';

export default function PredictionSim() {
  const [budget, setBudget] = useState(50);

  return (
    /* 🔒 h-screen and overflow-hidden ensures no scrolling. Removed bg-black for transparency. */
    <div className="relative w-full h-screen flex flex-col p-8 overflow-hidden text-white">
      
      {/* 🖼️ BACKGROUND LAYER (The only non-transparent element) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/prsim.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% and Locked to Viewport Height */}
      <div className="relative z-10 flex flex-col w-full max-w-[1600px] mx-auto h-full gap-8 transform scale-[0.85] origin-top overflow-hidden animate-in fade-in duration-1000">
        
        {/* HEADER SECTION - Fully Transparent */}
        <div className="flex-shrink-0 flex justify-between items-center border-b border-white/10 pb-6">
          <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4">
            <Activity className="text-blue-400 animate-pulse" size={36} /> Prediction Sim
          </h1>
          <button className="flex items-center gap-3 px-8 py-3 bg-blue-600 text-white font-black text-xs uppercase italic tracking-widest rounded-full hover:scale-105 transition-all shadow-[0_0_30px_rgba(37,99,235,0.4)] active:scale-95">
            <Play size={14}/> Start Simulation
          </button>
        </div>

        {/* MAIN CONTENT GRID */}
        <div className="flex-1 grid grid-cols-12 gap-8 min-h-0 overflow-hidden">
          
          {/* Simulation Controls - FULLY TRANSPARENT, NO BLUR */}
          <div className="col-span-12 lg:col-span-4 bg-transparent border border-white/10 rounded-[2.5rem] p-10 flex flex-col gap-10 shadow-[0_0_40px_rgba(0,0,0,0.3)]">
            <h3 className="text-[10px] font-black uppercase text-white/40 tracking-widest flex items-center gap-2">
              <Sliders size={14} className="text-blue-400"/> Variable Inputs
            </h3>
            
            <div className="space-y-12">
               <div className="space-y-4">
                  <div className="flex justify-between text-xs font-black uppercase">
                     <span>Budget Injection</span>
                     <span className="text-blue-400 font-mono tracking-widest">${budget}K</span>
                  </div>
                  <input 
                    type="range" min="0" max="500" value={budget} 
                    onChange={(e) => setBudget(parseInt(e.target.value))}
                    className="w-full h-1 bg-white/10 appearance-none rounded-full cursor-pointer accent-blue-500 hover:accent-blue-400 transition-all"
                  />
               </div>
               
               {['Market Volatility', 'Competitor Pressure', 'Ad Efficiency'].map((v, i) => (
                  <div key={i} className="flex justify-between items-center border-b border-white/5 pb-4 group hover:border-white/20 transition-colors">
                     <span className="text-xs text-white/60 group-hover:text-white transition-colors">{v}</span>
                     <div className="w-10 h-5 bg-white/5 rounded-full border border-white/10 group-hover:border-blue-500/50 transition-all" />
                  </div>
               ))}
            </div>
          </div>

          {/* Result Forecast - FULLY TRANSPARENT, NO BLUR */}
          <div className="col-span-12 lg:col-span-8 bg-transparent border border-white/10 rounded-[2.5rem] p-10 flex flex-col gap-8 relative overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.4)]">
             <div className="absolute top-0 right-0 p-10 opacity-5 pointer-events-none">
                <TrendingUp size={300} className="text-white" />
             </div>
             
             <h3 className="text-[10px] font-black uppercase text-blue-400 tracking-widest">Neural Outcome Projection</h3>
             
             <div className="flex-1 flex flex-col justify-center gap-4">
                <div className="text-[10rem] font-black italic tracking-tighter leading-none text-transparent bg-clip-text bg-gradient-to-b from-white to-white/10 drop-shadow-[0_0_30px_rgba(255,255,255,0.1)]">
                    +{ (budget * 4.2).toFixed(1) }<span className="text-4xl text-white/20 ml-2 italic">%</span>
                </div>
                <p className="text-sm font-mono text-white/40 uppercase tracking-widest">Expected Revenue Growth Delta</p>
             </div>

             <div className="p-6 bg-white/[0.03] border border-white/10 rounded-2xl text-xs italic text-white/60 hover:border-blue-500/40 transition-colors duration-500">
                <span className="text-blue-400 font-black not-italic mr-2">AI INFERENCE:</span> 
                "Under this scenario, diminishing returns on Meta Ads start at the 14-day mark. Channel diversification is required to maintain current ROI velocity."
             </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="flex-shrink-0 text-center opacity-20 pb-2">
            <p className="text-[8px] font-mono tracking-[1em] uppercase italic">
                Mathematical Simulations // Node: DXB-Alpha
            </p>
        </div>

      </div>
    </div>
  );
}