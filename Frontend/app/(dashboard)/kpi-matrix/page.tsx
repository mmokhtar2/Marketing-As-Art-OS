'use client';

import React from 'react';
import { LayoutGrid, ArrowUpRight, ArrowDownRight, Target, Users, MousePointer2, CreditCard } from 'lucide-react';

export default function KPIMatrix() {
  return (
    /* 🔒 h-screen and overflow-hidden prevent any scrolling */
    <div className="relative w-full h-screen flex flex-col p-6 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/kpi.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% and Centered */}
      <div className="relative z-10 flex flex-col w-full max-w-[1800px] mx-auto h-full gap-6 transform scale-[0.85] origin-top animate-in fade-in duration-1000 overflow-hidden">
        
        {/* HEADER - Fully Transparent */}
        <div className="flex-shrink-0 flex justify-between items-end border-b border-white/10 pb-4">
          <div>
            <h1 className="text-4xl font-black tracking-widest uppercase italic text-white">KPI Matrix</h1>
            <p className="text-emerald-400 font-mono text-[10px] mt-2 tracking-[0.3em] uppercase">Deep-Core Performance Attribution</p>
          </div>
          <div className="flex bg-white/5 rounded-full p-1 border border-white/10">
            <button className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase bg-white text-black transition-all">Daily</button>
            <button className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase text-white/40 hover:text-white transition-all">Weekly</button>
            <button className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase text-white/40 hover:text-white transition-all">Monthly</button>
          </div>
        </div>

        {/* TOP KPI CARDS - No Blur, Transparent */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 flex-shrink-0">
          {[
            { label: 'Customer Acquisition Cost', val: '$12.40', trend: '-8.5%', icon: Target, up: false },
            { label: 'Lifetime Value (LTV)', val: '$450.00', trend: '+14.2%', icon: Users, up: true },
            { label: 'Click-Through Rate', val: '4.82%', trend: '+1.2%', icon: MousePointer2, up: true },
            { label: 'ROAS (Aggregated)', val: '5.2x', trend: '+0.4x', icon: CreditCard, up: true },
          ].map((card, i) => (
            <div key={i} className="bg-transparent border border-white/10 rounded-3xl p-6 hover:bg-white/[0.03] transition-all group shadow-[0_0_20px_rgba(0,0,0,0.3)]">
              <div className="flex justify-between mb-4">
                 <div className="p-3 bg-emerald-500/10 rounded-2xl text-emerald-400 group-hover:scale-110 transition-transform duration-500"><card.icon size={20}/></div>
                 <div className={`flex items-center gap-1 text-[10px] font-black ${card.up ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {card.up ? <ArrowUpRight size={14} className="animate-bounce" /> : <ArrowDownRight size={14}/>} {card.trend}
                 </div>
              </div>
              <span className="text-[10px] text-white/40 uppercase tracking-widest mb-1 block font-bold">{card.label}</span>
              <span className="text-4xl font-black font-mono tracking-tighter">{card.val}</span>
            </div>
          ))}
        </div>

        {/* DETAILED MATRIX TABLE - flex-1 allows this to fill the rest of the page height */}
        <div className="flex-1 min-h-0 bg-transparent border border-white/10 rounded-3xl overflow-hidden flex flex-col shadow-[0_0_40px_rgba(0,0,0,0.4)]">
          <div className="overflow-y-auto flex-1 custom-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-20">
                <tr className="bg-white/5 text-[10px] uppercase tracking-widest text-white/50">
                  <th className="p-5 font-black border-b border-white/10">Platform Source</th>
                  <th className="p-5 font-black border-b border-white/10">Impressions</th>
                  <th className="p-5 font-black border-b border-white/10">Conversions</th>
                  <th className="p-5 font-black border-b border-white/10">Spend</th>
                  <th className="p-5 font-black border-b border-white/10">Rev Attribution</th>
                  <th className="p-5 font-black border-b border-white/10 text-right">Efficiency</th>
                </tr>
              </thead>
              <tbody className="text-xs font-mono">
                {[
                  { source: 'Facebook Ads', imp: '1.2M', conv: '12,402', spend: '$8,400', rev: '$42,000', eff: '92%' },
                  { source: 'Google Search', imp: '840K', conv: '8,211', spend: '$5,200', rev: '$31,500', eff: '88%' },
                  { source: 'TikTok Spark', imp: '4.5M', conv: '24,102', spend: '$12,000', rev: '$58,000', eff: '95%' },
                  { source: 'YouTube Video', imp: '2.1M', conv: '4,500', spend: '$9,100', rev: '$22,000', eff: '74%' },
                  { source: 'LinkedIn Post', imp: '150K', conv: '1,200', spend: '$2,400', rev: '$18,500', eff: '81%' },
                ].map((row, i) => (
                  <tr key={i} className="border-t border-white/5 hover:bg-white/[0.03] transition-colors group">
                    <td className="p-5 font-black text-white italic group-hover:text-emerald-400">{row.source}</td>
                    <td className="p-5 text-white/60">{row.imp}</td>
                    <td className="p-5 text-white/60">{row.conv}</td>
                    <td className="p-5 text-white/60">{row.spend}</td>
                    <td className="p-5 text-emerald-400 font-bold">{row.rev}</td>
                    <td className="p-5 text-right font-black text-emerald-400 group-hover:animate-pulse">{row.eff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* FOOTER */}
        <div className="flex-shrink-0 text-center opacity-20 pb-2">
            <p className="text-[8px] font-mono tracking-[0.8em] uppercase italic">
                Neural Performance Layer // Sync: 100%
            </p>
        </div>
      </div>
    </div>
  );
}