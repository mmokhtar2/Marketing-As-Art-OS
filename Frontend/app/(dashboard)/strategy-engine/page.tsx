'use client';

import React from 'react';
import { Cpu, Zap, ArrowRightCircle, Target, BrainCircuit, BarChart3, ChevronRight, Menu } from 'lucide-react';

export default function StrategyEngine() {
  const tableData = [
    { priority: 'Critical', strategy: 'Micro-Targeting Refinement', logic: 'High bounce rate in Tier 2 cities indicates creative misalignment.', outcome: '+14% CTR', probability: '94%' },
    { priority: 'High', strategy: 'LTV Expansion', logic: 'Post-purchase sequence lacks automated upsell logic.', outcome: '2.1x AOV', probability: '88%' },
    { priority: 'Medium', strategy: 'Brand Sentiment Shift', logic: 'Competitor X is winning on sustainability keywords.', outcome: 'Sentiment Parity', probability: '72%' },
    { priority: 'Optimal', strategy: 'Neural Content Scaling', logic: 'High-performing assets are under-leveraged in KSA markets.', outcome: '+30% Reach', probability: '91%' },
  ];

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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/34.jpg')",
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
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER SECTION - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <div className="flex items-center gap-2 mb-2">
                <BrainCircuit className="text-[#2DD4BF] w-4 h-4 animate-pulse" />
                <span className="text-[10px] uppercase tracking-[0.5em] text-[#2DD4BF]/70 font-bold">Neural OS Decision Layer</span>
              </div>
              <h1 className="text-5xl font-black tracking-tighter uppercase italic flex items-center gap-4 text-[#FFFFFF] text-center">
                Strategy Engine
              </h1>
              <div className="flex gap-6 mt-4">
                <div className="text-center">
                  <p className="text-[9px] text-[#F0FDFA]/50 uppercase tracking-widest mb-1">Active Vectors</p>
                  <p className="text-xl font-mono font-bold text-[#FFFFFF]">04</p>
                </div>
                <div className="h-10 w-[1px] bg-white/20" />
                <div className="text-center">
                  <p className="text-[9px] text-[#F0FDFA]/50 uppercase tracking-widest mb-1">Processing Power</p>
                  <p className="text-xl font-mono font-bold text-[#2DD4BF]">98.2%</p>
                </div>
              </div>
            </div>

            {/* TOP METRIC CARDS - Minimum Blur */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {[
                { label: 'Calculated ROI', val: '4.2x', icon: BarChart3 },
                { label: 'Precision Score', val: '99.1%', icon: Target },
                { label: 'Neural Sync', val: 'Active', icon: Zap },
                { label: 'Engine Version', val: 'v2.0.4', icon: Cpu },
              ].map((m, i) => (
                <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 p-4 rounded-xl group hover:border-[#2DD4BF]/40 transition-all">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-[9px] text-[#F0FDFA]/60 uppercase font-bold tracking-widest">{m.label}</span>
                    <m.icon size={12} className="text-[#2DD4BF]/50 group-hover:text-[#2DD4BF]" />
                  </div>
                  <p className="text-xl font-black tracking-widest italic text-[#FFFFFF]">{m.val}</p>
                </div>
              ))}
            </div>

            {/* STRATEGY TABLE - Minimum Blur */}
            <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-white/15 text-[10px] uppercase tracking-[0.3em] text-[#2DD4BF]/80">
                    <th className="p-6 font-black">Lvl</th>
                    <th className="p-6 font-black">Strategy Vector</th>
                    <th className="p-6 font-black">Mathematical Logic Path</th>
                    <th className="p-6 font-black">Prob.</th>
                    <th className="p-6 font-black text-right">Target Outcome</th>
                  </tr>
                </thead>
                <tbody className="text-xs">
                  {tableData.map((row, i) => (
                    <tr key={i} className="border-t border-white/10 hover:bg-[#2DD4BF]/10 transition-all group">
                      <td className="p-6">
                        <div className={`w-2 h-2 rounded-full ${
                          row.priority === 'Critical' ? 'bg-[#2DD4BF] shadow-lg' : 'bg-white/20'
                        }`} />
                      </td>
                      <td className="p-6">
                        <div className="flex flex-col">
                          <span className="font-black text-[#FFFFFF] text-sm uppercase italic group-hover:text-[#2DD4BF] transition-colors">{row.strategy}</span>
                          <span className="text-[9px] text-[#F0FDFA]/50 uppercase tracking-tighter mt-1">{row.priority} Priority</span>
                        </div>
                      </td>
                      <td className="p-6 text-[#F0FDFA]/70 italic max-w-xl leading-relaxed font-light">
                        {row.logic}
                      </td>
                      <td className="p-6 font-mono text-[#F0FDFA]/50">
                        {row.probability}
                      </td>
                      <td className="p-6 text-right">
                        <div className="flex justify-end items-center gap-3 font-black text-[#2DD4BF] text-sm italic group-hover:translate-x-2 transition-transform">
                          {row.outcome} <ChevronRight size={14} className="text-[#2DD4BF]" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            
            {/* FOOTER CAPTION */}
            <div className="flex justify-center mt-auto pt-4">
              <p className="text-[10px] text-[#F0FDFA]/40 uppercase tracking-[0.8em] font-bold">
                Not Mass-Made. Made by Math.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}