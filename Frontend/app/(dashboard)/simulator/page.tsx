'use client';

import React, { useState } from 'react';
import { Cpu, Play, RefreshCcw, Sliders, TrendingUp, DollarSign } from 'lucide-react';

export default function ScenarioSimulator() {
  const [spend, setSpend] = useState(20);

  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/simulator.jpg')" }}
      />
      
      <div className="relative z-10 flex flex-col w-full max-w-[1600px] mx-auto gap-8">
        <div className="flex justify-between items-center border-b border-white/10 pb-6">
          <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4">
            <Cpu className="text-blue-400" size={36}/> Scenario Simulator
          </h1>
          <button className="flex items-center gap-3 px-8 py-3 bg-blue-600 text-white font-black text-xs uppercase italic tracking-widest rounded-full hover:scale-105 transition-all shadow-[0_0_30px_rgba(37,99,235,0.4)]">
            <Play size={14}/> Run Neural Simulation
          </button>
        </div>

        <div className="grid grid-cols-12 gap-8">
          {/* Controls Panel */}
          <div className="col-span-12 lg:col-span-4 bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[3rem] p-10 flex flex-col gap-10">
             <h3 className="text-[10px] font-black uppercase text-white/40 tracking-[0.3em] flex items-center gap-2"><Sliders size={14}/> Variables</h3>
             
             <div className="space-y-8">
                <div className="space-y-4">
                   <div className="flex justify-between text-xs font-black uppercase">
                      <span>Ad-Spend Increase</span>
                      <span className="text-blue-400">+{spend}%</span>
                   </div>
                   <input 
                    type="range" 
                    min="0" max="200" 
                    value={spend} 
                    onChange={(e) => setSpend(parseInt(e.target.value))}
                    className="w-full h-1 bg-white/10 appearance-none rounded-full cursor-pointer accent-blue-500"
                   />
                </div>
                {['Audience Expansion', 'Market Volatility', 'Content Multiplier'].map((v, i) => (
                  <div key={i} className="flex justify-between items-center border-b border-white/5 pb-4">
                     <span className="text-xs text-white/60">{v}</span>
                     <div className="w-12 h-6 bg-white/5 rounded-full border border-white/10" />
                  </div>
                ))}
             </div>

             <button className="mt-auto flex items-center justify-center gap-2 text-[10px] font-black uppercase text-white/40 hover:text-white transition-colors">
                <RefreshCcw size={12}/> Reset Parameters
             </button>
          </div>

          {/* Outcome Forecast */}
          <div className="col-span-12 lg:col-span-8 bg-white/[0.02] border border-white/10 rounded-[3rem] p-10 flex flex-col gap-8 relative overflow-hidden">
             <div className="absolute top-0 right-0 p-10 opacity-5"><TrendingUp size={400}/></div>
             
             <h3 className="text-[10px] font-black uppercase text-blue-400 tracking-widest">Projected Impact Analysis</h3>
             
             <div className="grid grid-cols-2 gap-8 flex-1 items-center">
                <div className="space-y-2">
                   <div className="text-[10px] font-black text-white/40 uppercase">Revenue Projection</div>
                   <div className="text-6xl font-black italic">+${(spend * 12.4).toFixed(1)}K</div>
                   <div className="text-xs text-emerald-400 font-mono">Confidence Score: 94.2%</div>
                </div>
                <div className="space-y-6">
                   {[
                     { label: 'ROI (Expected)', val: '4.8x' },
                     { label: 'Break-Even Period', val: '14 Days' },
                     { label: 'Market Share Delta', val: '+2.4%' }
                   ].map((item, i) => (
                     <div key={i} className="flex justify-between border-b border-white/5 pb-2">
                        <span className="text-xs text-white/60">{item.label}</span>
                        <span className="text-sm font-black italic">{item.val}</span>
                     </div>
                   ))}
                </div>
             </div>

             <div className="p-6 bg-blue-500/5 border border-blue-500/20 rounded-2xl">
                <p className="text-xs text-white/60 italic leading-relaxed">"Simulation suggests that increasing ad-spend by <span className="text-blue-400">{spend}%</span> will likely saturate current lookalike audiences. AI recommends activating secondary 'Interest-based' tiers before execution."</p>
             </div>
          </div>
        </div>
      </div>
    </div>
  );
}