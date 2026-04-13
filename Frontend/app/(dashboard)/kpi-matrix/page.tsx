'use client';

import React from 'react';
import { LayoutGrid, ArrowUpRight, ArrowDownRight, Target, Users, MousePointer2, CreditCard, Menu } from 'lucide-react';

export default function KPIMatrix() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Sky-Horizon', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/40.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#38BDF8]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto h-full gap-6 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered Title */}
            <div className="flex-shrink-0 flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-[#FFFFFF] text-center">KPI Matrix</h1>
              <p className="text-[#38BDF8] font-mono text-[10px] mt-2 tracking-[0.3em] uppercase text-center">Deep-Core Performance Attribution</p>
              <div className="flex bg-white/10 backdrop-blur-[2px] rounded-full p-1 border border-white/20 mt-4">
                <button className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase bg-[#38BDF8] text-[#0C4A6E] transition-all">Daily</button>
                <button className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase text-[#E0F2FE]/60 hover:text-[#FFFFFF] transition-all">Weekly</button>
                <button className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase text-[#E0F2FE]/60 hover:text-[#FFFFFF] transition-all">Monthly</button>
              </div>
            </div>

            {/* TOP KPI CARDS - Minimum Blur */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 flex-shrink-0">
              {[
                { label: 'Customer Acquisition Cost', val: '$12.40', trend: '-8.5%', icon: Target, up: false },
                { label: 'Lifetime Value (LTV)', val: '$450.00', trend: '+14.2%', icon: Users, up: true },
                { label: 'Click-Through Rate', val: '4.82%', trend: '+1.2%', icon: MousePointer2, up: true },
                { label: 'ROAS (Aggregated)', val: '5.2x', trend: '+0.4x', icon: CreditCard, up: true },
              ].map((card, i) => (
                <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 hover:bg-white/15 transition-all group">
                  <div className="flex justify-between mb-4">
                    <div className="p-3 bg-[#38BDF8]/20 rounded-xl text-[#38BDF8] group-hover:scale-110 transition-transform duration-500">
                      <card.icon size={20}/>
                    </div>
                    <div className={`flex items-center gap-1 text-[10px] font-black ${card.up ? 'text-[#38BDF8]' : 'text-[#F43F5E]'}`}>
                      {card.up ? <ArrowUpRight size={14} className="animate-bounce" /> : <ArrowDownRight size={14}/>} {card.trend}
                    </div>
                  </div>
                  <span className="text-[10px] text-[#E0F2FE]/60 uppercase tracking-widest mb-1 block font-bold">{card.label}</span>
                  <span className="text-4xl font-black font-mono tracking-tighter text-[#FFFFFF]">{card.val}</span>
                </div>
              ))}
            </div>

            {/* DETAILED MATRIX TABLE - Minimum Blur */}
            <div className="flex-1 min-h-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl overflow-hidden flex flex-col">
              <div className="overflow-y-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-20">
                    <tr className="bg-white/15 text-[10px] uppercase tracking-widest text-[#E0F2FE]/80">
                      <th className="p-5 font-black border-b border-white/20">Platform Source</th>
                      <th className="p-5 font-black border-b border-white/20">Impressions</th>
                      <th className="p-5 font-black border-b border-white/20">Conversions</th>
                      <th className="p-5 font-black border-b border-white/20">Spend</th>
                      <th className="p-5 font-black border-b border-white/20">Rev Attribution</th>
                      <th className="p-5 font-black border-b border-white/20 text-right">Efficiency</th>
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
                      <tr key={i} className="border-t border-white/10 hover:bg-white/10 transition-colors group">
                        <td className="p-5 font-black text-[#FFFFFF] italic group-hover:text-[#38BDF8]">{row.source}</td>
                        <td className="p-5 text-[#E0F2FE]/70">{row.imp}</td>
                        <td className="p-5 text-[#E0F2FE]/70">{row.conv}</td>
                        <td className="p-5 text-[#E0F2FE]/70">{row.spend}</td>
                        <td className="p-5 text-[#38BDF8] font-bold">{row.rev}</td>
                        <td className="p-5 text-right font-black text-[#38BDF8] group-hover:animate-pulse">{row.eff}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* FOOTER */}
            <div className="flex-shrink-0 text-center opacity-40 pb-2">
              <p className="text-[8px] font-mono tracking-[0.8em] uppercase italic text-[#FFFFFF]">
                Neural Performance Layer // Sync: 100%
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}