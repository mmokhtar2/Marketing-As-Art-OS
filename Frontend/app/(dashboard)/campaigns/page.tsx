'use client';

import React, { useState } from 'react';
import { 
  Rocket, 
  Plus, 
  Search, 
  Filter, 
  MoreVertical, 
  BarChart3, 
  Target, 
  Zap, 
  ArrowUpRight,
  Pause,
  Play,
  Copy
} from 'lucide-react';

const campaigns = [
  {
    id: "CMP-9921",
    name: "Summer Phygital Launch",
    status: "Active",
    budget: "12,500 AED",
    spend: "4,200 AED",
    roas: "4.2x",
    reach: "128.5k",
    conversions: "1,102",
    platform: "Instagram/TikTok"
  },
  {
    id: "CMP-8842",
    name: "Neural Fitting Beta",
    status: "Paused",
    budget: "5,000 AED",
    spend: "5,000 AED",
    roas: "5.1x",
    reach: "42.1k",
    conversions: "892",
    platform: "LinkedIn"
  },
  {
    id: "CMP-7710",
    name: "Retargeting: High Intent",
    status: "Active",
    budget: "8,000 AED",
    spend: "1,100 AED",
    roas: "6.8x",
    reach: "15.2k",
    conversions: "310",
    platform: "Meta/Google"
  }
];

export default function CampaignsPage() {
  const [searchTerm, setSearchTerm] = useState('');

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-black text-white">
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ 
          backgroundImage: `url('/assets/campaigns.jpg')`,
        }}
      />

      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 p-8 space-y-8 transform scale-[0.85] origin-top max-w-[1800px] mx-auto animate-in fade-in duration-1000">
        
        {/* HEADER SECTION */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/10 pb-8">
          <div>
            <h1 className="text-5xl font-black tracking-tighter text-white italic uppercase">
              Campaign <span className="text-emerald-500">Execution</span>
            </h1>
            <p className="text-xs font-mono text-white/40 mt-2 tracking-[0.3em] uppercase">
              Deploying Mathematical Precision across the GCC
            </p>
          </div>
          
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20 w-4 h-4" />
              <input 
                type="text"
                placeholder="SEARCH_REGISTRY..."
                className="bg-transparent border border-white/20 pl-10 pr-4 py-2 text-[10px] font-mono text-white placeholder:text-white/20 focus:border-emerald-500/50 outline-none w-64 transition-all"
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button className="bg-emerald-600 hover:bg-emerald-500 text-white p-2.5 rounded-sm transition-all shadow-[0_0_20px_rgba(16,185,129,0.2)] group">
              <Plus className="w-5 h-5 group-hover:rotate-90 transition-transform" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-8">
          {/* MAIN CAMPAIGN LIST - Fully Transparent */}
          <div className="col-span-12 lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between px-2 mb-2">
              <div className="flex gap-4">
                <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest border-b border-emerald-500 pb-1 cursor-default">All Campaigns</span>
                <span className="text-[10px] font-black text-white/20 uppercase tracking-widest hover:text-white/40 cursor-pointer pb-1 transition-colors">Drafts</span>
                <span className="text-[10px] font-black text-white/20 uppercase tracking-widest hover:text-white/40 cursor-pointer pb-1 transition-colors">Archived</span>
              </div>
              <Filter className="w-4 h-4 text-white/20 hover:text-white/40 cursor-pointer transition-colors" />
            </div>

            <div className="space-y-4">
              {campaigns.map((camp) => (
                <div 
                  key={camp.id} 
                  className="bg-transparent border border-white/10 p-6 hover:border-emerald-500/40 transition-all group rounded-sm shadow-[0_0_30px_rgba(0,0,0,0.3)]"
                >
                  <div className="flex items-start justify-between mb-6">
                    <div className="flex gap-4 items-center">
                      <div className={`w-2 h-2 rounded-full ${camp.status === 'Active' ? 'bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,1)]' : 'bg-white/20'}`}></div>
                      <div>
                        <h3 className="text-xl font-bold text-white group-hover:text-emerald-400 transition-colors uppercase italic tracking-tight">{camp.name}</h3>
                        <p className="text-[9px] font-mono text-white/30 uppercase mt-1 tracking-widest font-light">{camp.id} // {camp.platform}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button className="p-2 hover:bg-white/5 rounded-sm text-white/20 hover:text-white transition-all"><Copy size={14} /></button>
                      <button className="p-2 hover:bg-white/5 rounded-sm text-white/20 hover:text-white transition-all">
                        {camp.status === 'Active' ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                      <button className="p-2 hover:bg-white/5 rounded-sm text-white/20 hover:text-white transition-all"><MoreVertical size={14} /></button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-4">
                    <div className="space-y-1">
                      <p className="text-[8px] text-white/20 uppercase font-black tracking-widest">ROAS</p>
                      <p className="text-lg font-black text-emerald-400 tabular-nums italic">{camp.roas}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[8px] text-white/20 uppercase font-black tracking-widest">Budget / Spend</p>
                      <p className="text-sm font-bold text-white tabular-nums">{camp.spend} <span className="text-white/20 font-light">/ {camp.budget}</span></p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[8px] text-white/20 uppercase font-black tracking-widest">Conversions</p>
                      <p className="text-lg font-black text-white tabular-nums italic">{camp.conversions}</p>
                    </div>
                    <div className="flex items-end justify-end">
                      <button className="flex items-center gap-2 text-[9px] font-black text-emerald-500 uppercase tracking-tighter hover:gap-3 transition-all">
                        View Deep Analysis <ArrowUpRight size={12} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-6 h-[1px] w-full bg-white/5">
                    <div 
                      className="h-full bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)] transition-all duration-1000 ease-out" 
                      style={{ width: `${(parseInt(camp.spend.replace(/[^0-9]/g, '')) / parseInt(camp.budget.replace(/[^0-9]/g, ''))) * 100}%` }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* SIDEBAR - Fully Transparent */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            <div className="bg-transparent border border-emerald-500/30 p-6 rounded-sm shadow-[0_0_30px_rgba(16,185,129,0.1)]">
              <div className="flex items-center gap-3 mb-6">
                <Zap className="text-emerald-500 w-5 h-5 fill-emerald-500/20 animate-pulse" />
                <h3 className="text-white font-black text-sm uppercase tracking-widest italic">Neural_Optimizations</h3>
              </div>
              
              <div className="space-y-4">
                <div className="p-4 bg-white/5 border border-white/5 hover:border-emerald-500/20 transition-all rounded-sm">
                  <p className="text-[10px] text-emerald-500 font-mono mb-2 font-black tracking-widest">CRITICAL_SUGGESTION</p>
                  <p className="text-xs text-white/70 leading-relaxed font-light">
                    Budget for <span className="text-white font-bold italic">"Summer Phygital Launch"</span> is under-pacing. Increase daily limit by <span className="text-emerald-400 font-bold italic">15%</span>.
                  </p>
                  <button className="mt-4 w-full py-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[9px] font-black uppercase tracking-widest hover:bg-emerald-500 hover:text-white transition-all">
                    Apply Optimization
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-transparent border border-white/10 p-6 rounded-sm">
              <h4 className="text-[10px] text-white/30 font-black uppercase tracking-widest mb-6">Global Pulse</h4>
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Target size={14} className="text-white/40" />
                    <span className="text-[11px] text-white/60 font-medium">Avg. Market ROAS</span>
                  </div>
                  <span className="text-xs font-mono text-white italic">3.8x</span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <BarChart3 size={14} className="text-white/40" />
                    <span className="text-[11px] text-white/60 font-medium">Network Latency</span>
                  </div>
                  <span className="text-xs font-mono text-emerald-500 italic uppercase">Optimal</span>
                </div>
              </div>
            </div>

            <div className="p-8 border border-white/10 bg-transparent flex flex-col items-center text-center rounded-sm">
              <Rocket className="text-emerald-500 w-8 h-8 mb-4 opacity-50" />
              <h3 className="text-white font-bold text-lg italic uppercase tracking-tighter">Scale System</h3>
              <p className="text-[10px] text-white/40 mt-2 leading-relaxed font-mono uppercase">
                NOT MASS-MADE. MADE BY MATH.
              </p>
              <button className="mt-6 px-8 py-2 bg-white text-black text-[10px] font-black uppercase tracking-widest hover:bg-emerald-500 hover:text-white transition-all">
                Upgrade to "The One"
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}