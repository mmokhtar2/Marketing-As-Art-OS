'use client';

import React, { useState } from 'react';
import { Cpu, Play, RefreshCcw, Sliders, TrendingUp, DollarSign, Menu } from 'lucide-react';

export default function ScenarioSimulator() {
  const [spend, setSpend] = useState(20);

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Teal-Tactical', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/18.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#2DD4BF]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER SECTION - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4 text-[#FFFFFF]">
                <Cpu className="text-[#2DD4BF]" size={36}/> Scenario Simulator
              </h1>
              <button className="mt-4 flex items-center gap-3 px-8 py-3 bg-[#2DD4BF] text-[#0F766E] font-black text-xs uppercase italic tracking-widest rounded-full hover:scale-105 transition-all shadow-lg">
                <Play size={14}/> Run Neural Simulation
              </button>
            </div>

            <div className="grid grid-cols-12 gap-8">
              {/* Controls Panel - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-8 flex flex-col gap-8">
                <h3 className="text-[10px] font-black uppercase text-[#F0FDFA]/70 tracking-[0.3em] flex items-center gap-2">
                  <Sliders size={14} className="text-[#2DD4BF]"/> Variables
                </h3>
                
                <div className="space-y-8">
                  <div className="space-y-3">
                    <div className="flex justify-between text-xs font-black uppercase">
                      <span className="text-[#F0FDFA]/80">Ad-Spend Increase</span>
                      <span className="text-[#2DD4BF]">+{spend}%</span>
                    </div>
                    <input 
                      type="range" 
                      min="0" max="200" 
                      value={spend} 
                      onChange={(e) => setSpend(parseInt(e.target.value))}
                      className="w-full h-1 bg-white/10 appearance-none rounded-full cursor-pointer accent-[#2DD4BF]"
                    />
                  </div>
                  {['Audience Expansion', 'Market Volatility', 'Content Multiplier'].map((v, i) => (
                    <div key={i} className="flex justify-between items-center border-b border-white/10 pb-4">
                      <span className="text-xs text-[#F0FDFA]/70">{v}</span>
                      <div className="w-12 h-6 bg-white/10 rounded-full border border-white/20" />
                    </div>
                  ))}
                </div>

                <button className="mt-auto flex items-center justify-center gap-2 text-[10px] font-black uppercase text-[#F0FDFA]/50 hover:text-[#2DD4BF] transition-colors">
                  <RefreshCcw size={12}/> Reset Parameters
                </button>
              </div>

              {/* Outcome Forecast - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-8 flex flex-col gap-6 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-5">
                  <TrendingUp size={360} className="text-white"/>
                </div>
                
                <h3 className="text-[10px] font-black uppercase text-[#2DD4BF] tracking-widest">Projected Impact Analysis</h3>
                
                <div className="grid grid-cols-2 gap-6 flex-1 items-center">
                  <div className="space-y-2">
                    <div className="text-[10px] font-black text-[#F0FDFA]/60 uppercase">Revenue Projection</div>
                    <div className="text-5xl font-black italic text-[#FFFFFF]">+${(spend * 12.4).toFixed(1)}K</div>
                    <div className="text-xs text-[#2DD4BF] font-mono">Confidence Score: 94.2%</div>
                  </div>
                  <div className="space-y-5">
                    {[
                      { label: 'ROI (Expected)', val: '4.8x' },
                      { label: 'Break-Even Period', val: '14 Days' },
                      { label: 'Market Share Delta', val: '+2.4%' }
                    ].map((item, i) => (
                      <div key={i} className="flex justify-between border-b border-white/10 pb-2">
                        <span className="text-xs text-[#F0FDFA]/70">{item.label}</span>
                        <span className="text-sm font-black italic text-[#FFFFFF]">{item.val}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-5 bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 rounded-xl">
                  <p className="text-xs text-[#F0FDFA]/80 italic leading-relaxed">
                    "Simulation suggests that increasing ad-spend by <span className="text-[#2DD4BF] font-bold">{spend}%</span> will likely saturate current lookalike audiences. AI recommends activating secondary 'Interest-based' tiers before execution."
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}