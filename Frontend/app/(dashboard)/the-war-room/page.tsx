'use client';

import React from 'react';
import { 
  Target, Activity, Cpu, TrendingUp, Radar, AlertTriangle, 
  User, Filter, Zap, Crosshair, Globe, PieChart, BarChart 
} from 'lucide-react';

export default function WarRoom() {
  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      
      {/* 1. PAGE-SPECIFIC BACKGROUND - Full Opacity and Coverage */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-60"
        style={{ backgroundImage: "url('/assets/wr.png')" }}
      />
      
      {/* Grid Overlay for Texture */}
      <div className="absolute inset-0 z-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:40px_40px] pointer-events-none" />

      {/* 2. CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 flex flex-col w-full h-full gap-8 max-w-[1800px] mx-auto transform scale-[0.85] origin-top">
        
        {/* HEADER */}
        <div className="flex flex-col items-center justify-center w-full mt-2">
          <div className="flex items-center gap-2 bg-transparent border border-emerald-500/30 px-5 py-1.5 rounded-full mb-4 shadow-[0_0_15px_rgba(16,185,129,0.2)]">
            <User size={14} className="text-emerald-400" />
            <span className="text-[11px] font-mono text-emerald-400 font-bold tracking-[0.2em]">OPERATOR_ID: MAA-OS-01</span>
          </div>
          <h2 className="text-6xl font-black text-white tracking-[0.4em] uppercase italic drop-shadow-[0_0_40px_rgba(0,0,0,0.8)] leading-none">
            WAR ROOM
          </h2>
          <div className="w-48 h-1 bg-gradient-to-r from-transparent via-emerald-500 to-transparent mt-6 rounded-full opacity-50" />
        </div>

        {/* MAIN BENTO GRID */}
        <div className="grid grid-cols-12 gap-6 w-full">
            
          {/* ROW 1: CORE METRICS & ALERTS */}
          <div className="col-span-12 lg:col-span-3 bg-transparent border border-white/10 rounded-[2rem] p-6 transition-all">
            <h3 className="text-[11px] font-black text-blue-400 flex items-center gap-2 mb-6 uppercase tracking-widest">
              <Activity size={14}/> Baseline Snapshot
            </h3>
            <div className="space-y-5">
              {[
                { label: 'Total Revenue', value: '$124,500', trend: '+12.4%', color: 'text-emerald-400' },
                { label: 'Current ROAS', value: '4.2x', trend: '+0.8x', color: 'text-emerald-400' },
                { label: 'Avg. CPA', value: '$14.20', trend: '-$2.10', color: 'text-blue-400' },
                { label: 'Conversion Rate', value: '3.8%', trend: '+0.4%', color: 'text-emerald-400' }
              ].map((m, i) => (
                <div key={i} className="flex flex-col border-b border-white/5 pb-3">
                  <span className="text-[10px] uppercase tracking-wider text-white/50 mb-1">{m.label}</span>
                  <div className="flex justify-between items-end">
                    <span className="text-xl font-bold font-mono text-white">{m.value}</span>
                    <span className={`text-[10px] font-bold ${m.color}`}>{m.trend}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* System Core Visual - Image/Icon removed, Animations kept */}
          <div className="col-span-12 lg:col-span-6 flex flex-col items-center justify-center relative bg-transparent rounded-[2rem] border border-white/5">
              <div className="absolute w-[350px] h-[350px] border border-emerald-500/20 rounded-full animate-[spin_10s_linear_infinite]" />
              <div className="absolute w-[250px] h-[250px] border border-emerald-500/40 rounded-full animate-[spin_7s_linear_infinite_reverse] border-dashed" />
              {/* Central text kept for context, but icon removed */}
              <div className="relative z-10 flex flex-col items-center">
                <span className="text-3xl font-black text-white drop-shadow-[0_0_20px_rgba(16,185,129,0.4)]">SYSTEM_OPTIMAL</span>
                <span className="text-[10px] font-mono text-emerald-400 mt-2 tracking-[0.5em] uppercase">Autonomous Layer Active</span>
              </div>
          </div>

          {/* Trend & Opportunity Radar */}
          <div className="col-span-12 lg:col-span-3 bg-transparent border border-white/10 rounded-[2rem] p-6 transition-all">
            <h3 className="text-[11px] font-black text-amber-400 flex items-center gap-2 mb-6 uppercase tracking-widest">
              <Zap size={14}/> Opportunity Radar
            </h3>
            <div className="space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp size={12} className="text-amber-400" />
                  <span className="text-[10px] font-bold text-amber-400 uppercase">Trend Detected</span>
                </div>
                <p className="text-xs text-white/80 leading-relaxed">TikTok engagement in your industry increased 40% this month. Recommend shifting $2k budget from FB.</p>
              </div>
              <div className="bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Crosshair size={12} className="text-emerald-400" />
                  <span className="text-[10px] font-bold text-emerald-400 uppercase">Competitor Gap</span>
                </div>
                <p className="text-xs text-white/80 leading-relaxed">Competitor B paused Google Ads on "Premium Wellness". CPC is down 15%. Recommend immediate strike.</p>
              </div>
            </div>
          </div>

          {/* ROW 2: COMPETITIVE INTELLIGENCE */}
          <div className="col-span-12 lg:col-span-8 bg-transparent border border-white/10 rounded-[2rem] p-6">
            <h3 className="text-[11px] font-black text-purple-400 flex items-center gap-2 mb-6 uppercase tracking-widest">
              <Radar size={14}/> Competitive Intelligence (8-Point Analysis)
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { name: 'Market Position', stat: 'Leader (Top 2)', status: 'Stable' },
                { name: 'Traffic Analysis', stat: '145k/mo', status: '+12% vs Avg' },
                { name: 'Marketing Strategies', stat: 'Heavy Social/Video', status: 'Identified' },
                { name: 'Ad Campaigns', stat: '14 Active Arrays', status: 'High Spend' },
                { name: 'Content Performance', stat: '4.2% Engagement', status: 'Beating 3/5' },
                { name: 'Growth Trends', stat: '+8% MoM', status: 'Lagging Us' },
                { name: 'SEO Strength', stat: 'Domain Auth 68', status: 'Vulnerable' },
                { name: 'Customer Engagement', stat: 'High Sentiment', status: 'Monitoring' }
              ].map((intel, i) => (
                <div key={i} className="bg-transparent border border-white/5 p-4 rounded-xl flex flex-col justify-between">
                  <span className="text-[10px] uppercase text-white/40 mb-2">{intel.name}</span>
                  <div>
                    <div className="text-sm font-bold text-white mb-1">{intel.stat}</div>
                    <div className="text-[9px] font-mono text-purple-400 uppercase tracking-wider">{intel.status}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Funnel Leak Detection */}
          <div className="col-span-12 lg:col-span-4 bg-transparent border border-rose-500/20 rounded-[2rem] p-6 transition-all relative overflow-hidden">
             <h3 className="text-[11px] font-black text-rose-400 flex items-center gap-2 mb-6 uppercase tracking-widest relative z-10">
              <Filter size={14}/> Funnel Intelligence
            </h3>
            <div className="space-y-2 relative z-10">
              <div className="flex justify-between text-xs items-center p-2 rounded bg-white/5">
                <span className="text-white/70">1. Landing Page</span>
                <span className="font-mono">14,200</span>
              </div>
              <div className="flex justify-between text-xs items-center p-2 rounded bg-white/5">
                <span className="text-white/70">2. Product Page</span>
                <span className="font-mono">8,400 <span className="text-rose-400 text-[10px]">(-40%)</span></span>
              </div>
              <div className="flex justify-between text-xs items-center p-2 rounded border border-rose-500/40 bg-rose-500/10 animate-pulse">
                <span className="text-rose-400 font-bold flex items-center gap-2"><AlertTriangle size={12}/> 3. Checkout (LEAK)</span>
                <span className="font-mono text-rose-400">1,200 <span className="text-[10px]">(-85%)</span></span>
              </div>
              <div className="flex justify-between text-xs items-center p-2 rounded bg-white/5">
                <span className="text-white/70">4. Purchase</span>
                <span className="font-mono text-emerald-400">480</span>
              </div>
            </div>
          </div>

          {/* ROW 3: REVENUE & PREDICTION */}
          <div className="col-span-12 lg:col-span-4 bg-transparent border border-white/10 rounded-[2rem] p-6">
            <h3 className="text-[11px] font-black text-white flex items-center gap-2 mb-6 uppercase tracking-widest">
              <PieChart size={14}/> Revenue Attribution
            </h3>
            <div className="space-y-4">
               {[
                 { channel: 'Organic Search (SEO)', percentage: 45, rev: '$56,025', color: 'bg-emerald-500' },
                 { channel: 'Paid Social (Ads)', percentage: 35, rev: '$43,575', color: 'bg-blue-500' },
                 { channel: 'Direct / Email', percentage: 20, rev: '$24,900', color: 'bg-purple-500' }
               ].map((attr, i) => (
                 <div key={i}>
                   <div className="flex justify-between text-[11px] text-white/70 mb-1">
                     <span>{attr.channel}</span>
                     <span className="font-mono">{attr.rev}</span>
                   </div>
                   <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                     <div className={`h-full ${attr.color}`} style={{ width: `${attr.percentage}%` }} />
                   </div>
                 </div>
               ))}
            </div>
          </div>

          {/* Scenario Simulator */}
          <div className="col-span-12 lg:col-span-8 bg-transparent border border-white/10 rounded-[2rem] p-6">
            <h3 className="text-[11px] font-black text-emerald-400 flex items-center gap-2 mb-6 uppercase tracking-widest">
              <BarChart size={14}/> Prediction Simulator (What-If Engine)
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
               <div className="bg-transparent border border-white/5 rounded-xl p-4">
                 <div className="text-[10px] text-white/50 uppercase tracking-widest mb-2">Simulation Action</div>
                 <div className="text-sm text-white font-medium mb-4">"If I increase Paid Ads budget by $5,000..."</div>
                 <div className="text-[10px] text-emerald-400 uppercase tracking-widest mb-1">Predicted Impact</div>
                 <div className="text-xl font-mono text-emerald-400 font-bold">+ $24,500 Rev</div>
               </div>
               <div className="bg-transparent border border-white/5 rounded-xl p-4">
                 <div className="text-[10px] text-white/50 uppercase tracking-widest mb-2">Simulation Action</div>
                 <div className="text-sm text-white font-medium mb-4">"If I publish 20 SEO articles this month..."</div>
                 <div className="text-[10px] text-emerald-400 uppercase tracking-widest mb-1">Predicted Impact</div>
                 <div className="text-xl font-mono text-emerald-400 font-bold">+ 60K Traffic</div>
               </div>
               <div className="bg-transparent border border-white/5 rounded-xl p-4">
                 <div className="text-[10px] text-white/50 uppercase tracking-widest mb-2">Simulation Action</div>
                 <div className="text-sm text-white font-medium mb-4">"If I launch a macro-influencer campaign..."</div>
                 <div className="text-[10px] text-emerald-400 uppercase tracking-widest mb-1">Predicted Impact</div>
                 <div className="text-xl font-mono text-emerald-400 font-bold">+ 20K Followers</div>
               </div>
            </div>
          </div>

        </div>

        {/* BOTTOM OPTIMIZATION BAR */}
        <div className="h-16 border border-emerald-500/30 bg-transparent rounded-[2rem] flex items-center justify-between px-8 mx-auto w-full shadow-[0_0_20px_rgba(16,185,129,0.1)]">
          <div className="flex items-center gap-3 text-emerald-400 text-[10px] font-bold uppercase tracking-widest">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_rgba(16,185,129,1)]" />
            Autonomous Execution Engine: STANDBY
          </div>
          <div className="flex gap-4">
            <button className="px-8 py-2.5 bg-emerald-500 text-black font-black text-[10px] rounded-full uppercase tracking-wider hover:bg-emerald-400 hover:scale-105 transition-all shadow-[0_0_15px_rgba(16,185,129,0.4)]">
              Initialize Strategy Gen
            </button>
            <button className="px-8 py-2.5 bg-white text-black font-black text-[10px] rounded-full uppercase tracking-wider hover:bg-gray-200 hover:scale-105 transition-all">
              Engage Auto-Optimization
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}