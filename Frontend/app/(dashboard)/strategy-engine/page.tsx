'use client';

import React from 'react';
import { Cpu, Zap, ArrowRightCircle, Target, BrainCircuit, BarChart3, ChevronRight } from 'lucide-react';

export default function StrategyEngine() {
  const tableData = [
    { priority: 'Critical', strategy: 'Micro-Targeting Refinement', logic: 'High bounce rate in Tier 2 cities indicates creative misalignment.', outcome: '+14% CTR', probability: '94%' },
    { priority: 'High', strategy: 'LTV Expansion', logic: 'Post-purchase sequence lacks automated upsell logic.', outcome: '2.1x AOV', probability: '88%' },
    { priority: 'Medium', strategy: 'Brand Sentiment Shift', logic: 'Competitor X is winning on sustainability keywords.', outcome: 'Sentiment Parity', probability: '72%' },
    { priority: 'Optimal', strategy: 'Neural Content Scaling', logic: 'High-performing assets are under-leveraged in KSA markets.', outcome: '+30% Reach', probability: '91%' },
  ];

  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale-[0.2]"
        style={{ backgroundImage: "url('/assets/strategy.jpg')" }}
      />
      
      {/* 📡 SCANLINE EFFECT (LAYER 2) */}
      <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.03),rgba(0,255,0,0.01),rgba(0,0,255,0.03))] z-10 bg-[length:100%_2px,3px_100%]" />

      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-20 flex flex-col w-full h-full max-w-[1800px] mx-auto gap-8 transform scale-[0.85] origin-top">
        
        {/* HEADER SECTION */}
        <div className="flex justify-between items-end border-b border-orange-500/30 pb-8">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <BrainCircuit className="text-orange-500 w-4 h-4 animate-pulse" />
              <span className="text-[10px] uppercase tracking-[0.5em] text-orange-500/70 font-bold">Neural OS Decision Layer</span>
            </div>
            <h1 className="text-5xl font-black tracking-tighter uppercase italic flex items-center gap-4 text-transparent bg-clip-text bg-gradient-to-r from-white via-white to-orange-500/50">
              Strategy Engine
            </h1>
          </div>
          
          <div className="flex gap-6 text-right">
            <div>
              <p className="text-[9px] text-gray-500 uppercase tracking-widest mb-1">Active Vectors</p>
              <p className="text-xl font-mono font-bold text-white">04</p>
            </div>
            <div className="h-10 w-[1px] bg-white/20" />
            <div>
              <p className="text-[9px] text-gray-500 uppercase tracking-widest mb-1">Processing Power</p>
              <p className="text-xl font-mono font-bold text-orange-500">98.2%</p>
            </div>
          </div>
        </div>

        {/* TOP METRIC CARDS - Fully Transparent, No Blur */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
           {[
             { label: 'Calculated ROI', val: '4.2x', icon: BarChart3 },
             { label: 'Precision Score', val: '99.1%', icon: Target },
             { label: 'Neural Sync', val: 'Active', icon: Zap },
             { label: 'Engine Version', val: 'v2.0.4', icon: Cpu },
           ].map((m, i) => (
             <div key={i} className="bg-transparent border border-white/10 p-4 rounded-xl group hover:border-orange-500/40 transition-all shadow-[0_0_20px_rgba(0,0,0,0.3)]">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">{m.label}</span>
                  <m.icon size={12} className="text-orange-500/50 group-hover:text-orange-500" />
                </div>
                <p className="text-xl font-black tracking-widest italic">{m.val}</p>
             </div>
           ))}
        </div>

        {/* STRATEGY TABLE - Fully Transparent, No Blur */}
        <div className="bg-transparent border border-white/10 rounded-[2rem] overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 text-[10px] uppercase tracking-[0.3em] text-orange-500/80">
                <th className="p-8 font-black">Lvl</th>
                <th className="p-8 font-black">Strategy Vector</th>
                <th className="p-8 font-black">Mathematical Logic Path</th>
                <th className="p-8 font-black">Prob.</th>
                <th className="p-8 font-black text-right">Target Outcome</th>
              </tr>
            </thead>
            <tbody className="text-xs">
              {tableData.map((row, i) => (
                <tr key={i} className="border-t border-white/5 hover:bg-orange-500/[0.05] transition-all group cursor-crosshair">
                  <td className="p-8">
                    <div className={`w-2 h-2 rounded-full ${
                      row.priority === 'Critical' ? 'bg-orange-500 shadow-[0_0_8px_#f59e0b]' : 'bg-white/20'
                    }`} />
                  </td>
                  <td className="p-8">
                    <div className="flex flex-col">
                      <span className="font-black text-white text-sm uppercase italic group-hover:text-orange-400 transition-colors">{row.strategy}</span>
                      <span className="text-[9px] text-gray-600 uppercase tracking-tighter mt-1">{row.priority} Priority</span>
                    </div>
                  </td>
                  <td className="p-8 text-white/70 italic max-w-xl leading-relaxed font-light">
                    {row.logic}
                  </td>
                  <td className="p-8 font-mono text-white/40">
                    {row.probability}
                  </td>
                  <td className="p-8 text-right">
                    <div className="flex justify-end items-center gap-3 font-black text-orange-400 text-sm italic group-hover:translate-x-2 transition-transform">
                      {row.outcome} <ChevronRight size={14} className="text-orange-500" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {/* FOOTER CAPTION */}
        <div className="flex justify-center mt-auto pb-4">
           <p className="text-[10px] text-gray-600 uppercase tracking-[0.8em] font-bold">
             Not Mass-Made. Made by Math.
           </p>
        </div>

      </div>
    </div>
  );
}