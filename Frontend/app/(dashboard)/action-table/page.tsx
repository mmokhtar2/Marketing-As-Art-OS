'use client';

import React from 'react';
import { Target, Zap, Cpu, ArrowRightCircle, ListChecks } from 'lucide-react';

export default function ActionTable() {
  const actions = [
    { p: 'Critical', s: 'Market Penetration', l: 'High demand in luxury sector remains untapped.', t: '20% Revenue Spike' },
    { p: 'High', s: 'Content Saturation', l: 'Increase frequency to overcome algorithmic dampening.', t: '4x Impression Velocity' },
    { p: 'Med', s: 'LTV Optimization', l: 'Upsell sequences for high-tier subscribers.', t: '+12% Retention' },
    { p: 'Critical', s: 'Technical SEO Rebuild', l: 'Core Web Vitals failing in regional nodes.', t: 'Organic Lift' },
  ];

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Matrix-Glass', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/5.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-8 px-8">
          
          {/* HEADER SECTION */}
          <div className="flex justify-between items-center border-b border-white/20 pb-6">
            <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4 text-[#FFFFFF]">
              <ListChecks className="text-[#2DD4BF]" size={36}/> Strategic Action Table
            </h1>
            <div className="flex bg-transparent border border-[#2DD4BF]/40 px-4 py-2 rounded-full text-[#2DD4BF]">
              <Zap size={14} className="mr-2 animate-pulse"/> 
              <span className="text-[10px] font-black uppercase tracking-[0.2em]">Logic Mapping Active</span>
            </div>
          </div>

          {/* STRATEGIC TABLE - Bright and Clean */}
          <div className="bg-white/5 border border-white/20 rounded-[3rem] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/10 text-[10px] uppercase tracking-[0.3em] text-[#CCFBF1]">
                  <th className="p-8 font-black">Priority</th>
                  <th className="p-8 font-black">Core Strategy</th>
                  <th className="p-8 font-black">Neural Logic</th>
                  <th className="p-8 font-black text-right">Target Outcome</th>
                </tr>
              </thead>
              <tbody className="text-xs font-mono">
                {actions.map((action, i) => (
                  <tr key={i} className="border-t border-white/10 hover:bg-white/10 transition-colors group">
                    <td className="p-8">
                      <span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase ${
                        action.p === 'Critical' 
                          ? 'bg-[#2DD4BF]/20 text-[#2DD4BF] border border-[#2DD4BF]/40' 
                          : 'bg-white/10 text-[#CCFBF1]/60 border border-white/20'
                      }`}>
                        {action.p}
                      </span>
                    </td>
                    <td className="p-8 font-black text-[#FFFFFF] uppercase text-sm tracking-tight group-hover:text-[#2DD4BF] transition-colors">
                      {action.s}
                    </td>
                    <td className="p-8 text-[#CCFBF1]/70 italic leading-relaxed max-w-md font-light">
                      {action.l}
                    </td>
                    <td className="p-8 text-right font-black text-[#2DD4BF]">
                      <div className="flex justify-end items-center gap-3 group-hover:translate-x-2 transition-transform italic">
                        {action.t} <ArrowRightCircle size={14} className="text-[#2DD4BF]"/>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* FOOTER */}
          <div className="mt-auto flex justify-center pb-4 opacity-40">
            <p className="text-[10px] uppercase tracking-[1em] font-black italic text-[#FFFFFF]">
              Neural Strategy Grid // v4.0
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}