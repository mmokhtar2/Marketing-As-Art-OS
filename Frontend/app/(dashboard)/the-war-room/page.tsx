'use client';

import React from 'react';
import { 
  Target, Activity, Cpu, TrendingUp, Radar, AlertTriangle, 
  User, Filter, Zap, Crosshair, Globe, PieChart, BarChart, Menu
} from 'lucide-react';

export default function WarRoom() {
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
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered Title */}
            <div className="flex flex-col items-center justify-center w-full">
              <div className="flex items-center gap-2 bg-white/10 backdrop-blur-[2px] border border-[#8B5CF6]/30 px-5 py-1.5 rounded-full mb-4">
                <User size={14} className="text-[#8B5CF6]" />
                <span className="text-[11px] font-mono text-[#8B5CF6] font-bold tracking-[0.2em]">OPERATOR_ID: MAA-OS-01</span>
              </div>
              <h2 className="text-6xl font-black text-[#F8FAFC] tracking-[0.2em] uppercase italic drop-shadow-lg leading-none text-center">
                WAR ROOM
              </h2>
              <div className="w-48 h-1 bg-gradient-to-r from-transparent via-[#8B5CF6] to-transparent mt-6 rounded-full opacity-60" />
            </div>

            {/* MAIN BENTO GRID */}
            <div className="grid grid-cols-12 gap-6 w-full">
                
              {/* ROW 1: CORE METRICS & ALERTS - Minimum Blur */}
              <div className="col-span-12 lg:col-span-3 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 transition-all">
                <h3 className="text-[11px] font-black text-[#8B5CF6] flex items-center gap-2 mb-6 uppercase tracking-widest">
                  <Activity size={14}/> Baseline Snapshot
                </h3>
                <div className="space-y-5">
                  {[
                    { label: 'Total Revenue', value: '$124,500', trend: '+12.4%', color: 'text-[#8B5CF6]' },
                    { label: 'Current ROAS', value: '4.2x', trend: '+0.8x', color: 'text-[#8B5CF6]' },
                    { label: 'Avg. CPA', value: '$14.20', trend: '-$2.10', color: 'text-[#F5F3FF]' },
                    { label: 'Conversion Rate', value: '3.8%', trend: '+0.4%', color: 'text-[#8B5CF6]' }
                  ].map((m, i) => (
                    <div key={i} className="flex flex-col border-b border-white/10 pb-3">
                      <span className="text-[10px] uppercase tracking-wider text-[#F5F3FF]/60 mb-1">{m.label}</span>
                      <div className="flex justify-between items-end">
                        <span className="text-xl font-bold font-mono text-[#F8FAFC]">{m.value}</span>
                        <span className={`text-[10px] font-bold ${m.color}`}>{m.trend}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* System Core Visual - Minimum Blur */}
              <div className="col-span-12 lg:col-span-6 flex flex-col items-center justify-center relative bg-white/10 backdrop-blur-[2px] rounded-2xl border border-white/20 py-8">
                <div className="absolute w-[300px] h-[300px] border border-[#8B5CF6]/30 rounded-full animate-[spin_10s_linear_infinite]" />
                <div className="absolute w-[200px] h-[200px] border border-[#8B5CF6]/50 rounded-full animate-[spin_7s_linear_infinite_reverse] border-dashed" />
                <div className="relative z-10 flex flex-col items-center">
                  <span className="text-2xl font-black text-[#F8FAFC] drop-shadow-lg">SYSTEM_OPTIMAL</span>
                  <span className="text-[10px] font-mono text-[#8B5CF6] mt-2 tracking-[0.5em] uppercase">Autonomous Layer Active</span>
                </div>
              </div>

              {/* Trend & Opportunity Radar - Minimum Blur */}
              <div className="col-span-12 lg:col-span-3 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 transition-all">
                <h3 className="text-[11px] font-black text-[#8B5CF6] flex items-center gap-2 mb-6 uppercase tracking-widest">
                  <Zap size={14}/> Opportunity Radar
                </h3>
                <div className="space-y-4">
                  <div className="bg-[#8B5CF6]/10 border border-[#8B5CF6]/30 p-3 rounded-xl">
                    <div className="flex items-center gap-2 mb-2">
                      <TrendingUp size={12} className="text-[#8B5CF6]" />
                      <span className="text-[10px] font-bold text-[#8B5CF6] uppercase">Trend Detected</span>
                    </div>
                    <p className="text-xs text-[#F5F3FF]/80 leading-relaxed">TikTok engagement in your industry increased 40% this month. Recommend shifting $2k budget from FB.</p>
                  </div>
                  <div className="bg-[#8B5CF6]/10 border border-[#8B5CF6]/30 p-3 rounded-xl">
                    <div className="flex items-center gap-2 mb-2">
                      <Crosshair size={12} className="text-[#8B5CF6]" />
                      <span className="text-[10px] font-bold text-[#8B5CF6] uppercase">Competitor Gap</span>
                    </div>
                    <p className="text-xs text-[#F5F3FF]/80 leading-relaxed">Competitor B paused Google Ads on "Premium Wellness". CPC is down 15%. Recommend immediate strike.</p>
                  </div>
                </div>
              </div>

              {/* ROW 2: COMPETITIVE INTELLIGENCE - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                <h3 className="text-[11px] font-black text-[#8B5CF6] flex items-center gap-2 mb-6 uppercase tracking-widest">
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
                    <div key={i} className="bg-white/5 border border-white/15 p-4 rounded-xl flex flex-col justify-between">
                      <span className="text-[10px] uppercase text-[#F5F3FF]/60 mb-2">{intel.name}</span>
                      <div>
                        <div className="text-sm font-bold text-[#F8FAFC] mb-1">{intel.stat}</div>
                        <div className="text-[9px] font-mono text-[#8B5CF6] uppercase tracking-wider">{intel.status}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Funnel Leak Detection - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 bg-white/10 backdrop-blur-[2px] border border-[#8B5CF6]/30 rounded-2xl p-6 transition-all relative overflow-hidden">
                <h3 className="text-[11px] font-black text-[#8B5CF6] flex items-center gap-2 mb-6 uppercase tracking-widest relative z-10">
                  <Filter size={14}/> Funnel Intelligence
                </h3>
                <div className="space-y-2 relative z-10">
                  <div className="flex justify-between text-xs items-center p-2 rounded bg-white/10">
                    <span className="text-[#F5F3FF]/80">1. Landing Page</span>
                    <span className="font-mono text-[#F8FAFC]">14,200</span>
                  </div>
                  <div className="flex justify-between text-xs items-center p-2 rounded bg-white/10">
                    <span className="text-[#F5F3FF]/80">2. Product Page</span>
                    <span className="font-mono text-[#F8FAFC]">8,400 <span className="text-[#8B5CF6] text-[10px]">(-40%)</span></span>
                  </div>
                  <div className="flex justify-between text-xs items-center p-2 rounded border border-[#8B5CF6]/50 bg-[#8B5CF6]/10 animate-pulse">
                    <span className="text-[#8B5CF6] font-bold flex items-center gap-2"><AlertTriangle size={12}/> 3. Checkout (LEAK)</span>
                    <span className="font-mono text-[#8B5CF6]">1,200 <span className="text-[10px]">(-85%)</span></span>
                  </div>
                  <div className="flex justify-between text-xs items-center p-2 rounded bg-white/10">
                    <span className="text-[#F5F3FF]/80">4. Purchase</span>
                    <span className="font-mono text-[#8B5CF6]">480</span>
                  </div>
                </div>
              </div>

              {/* ROW 3: REVENUE & PREDICTION - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                <h3 className="text-[11px] font-black text-[#8B5CF6] flex items-center gap-2 mb-6 uppercase tracking-widest">
                  <PieChart size={14}/> Revenue Attribution
                </h3>
                <div className="space-y-4">
                  {[
                    { channel: 'Organic Search (SEO)', percentage: 45, rev: '$56,025', color: 'bg-[#8B5CF6]' },
                    { channel: 'Paid Social (Ads)', percentage: 35, rev: '$43,575', color: 'bg-[#8B5CF6]' },
                    { channel: 'Direct / Email', percentage: 20, rev: '$24,900', color: 'bg-[#8B5CF6]' }
                  ].map((attr, i) => (
                    <div key={i}>
                      <div className="flex justify-between text-[11px] text-[#F5F3FF]/70 mb-1">
                        <span>{attr.channel}</span>
                        <span className="font-mono text-[#F8FAFC]">{attr.rev}</span>
                      </div>
                      <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                        <div className={`h-full ${attr.color}`} style={{ width: `${attr.percentage}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Scenario Simulator - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                <h3 className="text-[11px] font-black text-[#8B5CF6] flex items-center gap-2 mb-6 uppercase tracking-widest">
                  <BarChart size={14}/> Prediction Simulator (What-If Engine)
                </h3>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="bg-white/5 border border-white/15 rounded-xl p-4">
                    <div className="text-[10px] text-[#F5F3FF]/60 uppercase tracking-widest mb-2">Simulation Action</div>
                    <div className="text-sm text-[#F8FAFC] font-medium mb-4">"If I increase Paid Ads budget by $5,000..."</div>
                    <div className="text-[10px] text-[#8B5CF6] uppercase tracking-widest mb-1">Predicted Impact</div>
                    <div className="text-xl font-mono text-[#8B5CF6] font-bold">+ $24,500 Rev</div>
                  </div>
                  <div className="bg-white/5 border border-white/15 rounded-xl p-4">
                    <div className="text-[10px] text-[#F5F3FF]/60 uppercase tracking-widest mb-2">Simulation Action</div>
                    <div className="text-sm text-[#F8FAFC] font-medium mb-4">"If I publish 20 SEO articles this month..."</div>
                    <div className="text-[10px] text-[#8B5CF6] uppercase tracking-widest mb-1">Predicted Impact</div>
                    <div className="text-xl font-mono text-[#8B5CF6] font-bold">+ 60K Traffic</div>
                  </div>
                  <div className="bg-white/5 border border-white/15 rounded-xl p-4">
                    <div className="text-[10px] text-[#F5F3FF]/60 uppercase tracking-widest mb-2">Simulation Action</div>
                    <div className="text-sm text-[#F8FAFC] font-medium mb-4">"If I launch a macro-influencer campaign..."</div>
                    <div className="text-[10px] text-[#8B5CF6] uppercase tracking-widest mb-1">Predicted Impact</div>
                    <div className="text-xl font-mono text-[#8B5CF6] font-bold">+ 20K Followers</div>
                  </div>
                </div>
              </div>
            </div>

            {/* BOTTOM OPTIMIZATION BAR - Minimum Blur */}
            <div className="h-16 border border-[#8B5CF6]/40 bg-white/10 backdrop-blur-[2px] rounded-2xl flex items-center justify-between px-8 mx-auto w-full">
              <div className="flex items-center gap-3 text-[#8B5CF6] text-[10px] font-bold uppercase tracking-widest">
                <div className="w-2 h-2 rounded-full bg-[#8B5CF6] animate-pulse shadow-lg" />
                Autonomous Execution Engine: STANDBY
              </div>
              <div className="flex gap-4">
                <button className="px-8 py-2.5 bg-[#8B5CF6] text-[#4C1D95] font-black text-[10px] rounded-full uppercase tracking-wider hover:bg-[#7C3AED] hover:scale-105 transition-all shadow-lg">
                  Initialize Strategy Gen
                </button>
                <button className="px-8 py-2.5 bg-white text-[#4C1D95] font-black text-[10px] rounded-full uppercase tracking-wider hover:bg-gray-100 hover:scale-105 transition-all">
                  Engage Auto-Optimization
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}