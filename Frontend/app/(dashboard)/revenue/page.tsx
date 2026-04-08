'use client';

import React from 'react';
import { DollarSign, PieChart, TrendingUp, Layers, MousePointer2 } from 'lucide-react';

export default function RevenueAttribution() {
  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/revenue.jpg')" }}
      />
      
      <div className="relative z-10 flex flex-col w-full max-w-[1600px] mx-auto gap-8">
        <div className="flex justify-between items-center border-b border-white/10 pb-6">
          <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4">
            <DollarSign className="text-emerald-400" size={36}/> Revenue Attribution
          </h1>
          <div className="text-right">
             <div className="text-4xl font-black italic">$482,400.00</div>
             <div className="text-[10px] font-mono text-emerald-400 uppercase tracking-widest">Total Attributed • Last 30 Days</div>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-8">
          <div className="col-span-12 lg:col-span-8 bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[3rem] p-10">
            <h3 className="text-xs font-black uppercase tracking-widest text-white/50 mb-10">Channel Efficiency Matrix</h3>
            <div className="space-y-8">
              {[
                { channel: 'Meta Ads', rev: '$182K', color: 'bg-blue-500', pct: 40 },
                { channel: 'Google Search', rev: '$124K', color: 'bg-emerald-500', pct: 28 },
                { channel: 'TikTok Spark', rev: '$92K', color: 'bg-rose-500', pct: 20 },
                { channel: 'Direct/Email', rev: '$84K', color: 'bg-purple-500', pct: 12 },
              ].map((c, i) => (
                <div key={i} className="space-y-2">
                  <div className="flex justify-between text-xs font-black uppercase">
                    <span>{c.channel}</span>
                    <span className="text-white/40">{c.rev} ({c.pct}%)</span>
                  </div>
                  <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                    <div className={`h-full ${c.color} transition-all duration-1000`} style={{ width: `${c.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
             <div className="bg-white/[0.03] backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-8 flex-1">
                <h3 className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-6">ROAS Optimization</h3>
                <div className="text-5xl font-black italic mb-2">5.4<span className="text-xl text-white/20">x</span></div>
                <p className="text-xs text-white/40 leading-relaxed font-mono italic">Average return on advertising spend across all integrated channels.</p>
             </div>
             <div className="bg-emerald-500 text-black rounded-[2.5rem] p-8 flex flex-col justify-between group cursor-pointer hover:scale-[1.02] transition-transform">
                <div className="flex justify-between items-start">
                   <Layers size={24}/>
                   <span className="text-[10px] font-black uppercase">Deep Audit</span>
                </div>
                <h4 className="text-lg font-black uppercase italic mt-4 leading-tight">Generate Detailed Attribution Report</h4>
             </div>
          </div>
        </div>
      </div>
    </div>
  );
}