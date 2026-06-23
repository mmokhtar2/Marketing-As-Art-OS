'use client';

import React from 'react';
import { DollarSign, PieChart, TrendingUp, Layers, MousePointer2, Menu } from 'lucide-react';

export default function RevenueAttribution() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Violet-Void', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/24.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#8B5CF6]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER SECTION - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4 text-[#F8FAFC]">
                <DollarSign className="text-[#8B5CF6]" size={36}/> Revenue Attribution
              </h1>
              <div className="text-center mt-3">
                <div className="text-3xl font-black italic text-[#F8FAFC]">$482,400.00</div>
                <div className="text-[10px] font-mono text-[#8B5CF6] uppercase tracking-widest">Total Attributed • Last 30 Days</div>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-8">
              {/* Channel Efficiency Matrix - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-8">
                <h3 className="text-xs font-black uppercase tracking-widest text-[#F5F3FF]/70 mb-8">Channel Efficiency Matrix</h3>
                <div className="space-y-6">
                  {[
                    { channel: 'Meta Ads', rev: '$182K', color: 'bg-[#8B5CF6]', pct: 40 },
                    { channel: 'Google Search', rev: '$124K', color: 'bg-[#8B5CF6]', pct: 28 },
                    { channel: 'TikTok Spark', rev: '$92K', color: 'bg-[#8B5CF6]', pct: 20 },
                    { channel: 'Direct/Email', rev: '$84K', color: 'bg-[#8B5CF6]', pct: 12 },
                  ].map((c, i) => (
                    <div key={i} className="space-y-2">
                      <div className="flex justify-between text-xs font-black uppercase">
                        <span className="text-[#F8FAFC]">{c.channel}</span>
                        <span className="text-[#F5F3FF]/60">{c.rev} ({c.pct}%)</span>
                      </div>
                      <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                        <div className={`h-full ${c.color} transition-all duration-1000 rounded-full`} style={{ width: `${c.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Side Cards - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex-1">
                  <h3 className="text-[10px] font-black text-[#8B5CF6] uppercase tracking-widest mb-5">ROAS Optimization</h3>
                  <div className="text-5xl font-black italic text-[#F8FAFC] mb-2">5.4<span className="text-xl text-[#F5F3FF]/40">x</span></div>
                  <p className="text-xs text-[#F5F3FF]/60 leading-relaxed font-mono italic">Average return on advertising spend across all integrated channels.</p>
                </div>
                
                <div className="bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white rounded-2xl p-8 flex flex-col justify-between group cursor-pointer hover:scale-[1.02] transition-transform shadow-lg">
                  <div className="flex justify-between items-start">
                    <Layers size={24} className="text-white/80"/>
                    <span className="text-[10px] font-black uppercase text-white/80">Deep Audit</span>
                  </div>
                  <h4 className="text-lg font-black uppercase italic mt-5 leading-tight">Generate Detailed Attribution Report</h4>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}