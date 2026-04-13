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
  Copy,
  Menu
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
  },
  {
    id: "CMP-6619",
    name: "Brand Awareness Q2",
    status: "Active",
    budget: "15,000 AED",
    spend: "8,500 AED",
    roas: "3.2x",
    reach: "210.3k",
    conversions: "2,845",
    platform: "TikTok/Reels"
  },
  {
    id: "CMP-5538",
    name: "Retention Campaign",
    status: "Draft",
    budget: "3,500 AED",
    spend: "0 AED",
    roas: "0x",
    reach: "0",
    conversions: "0",
    platform: "Email/SMS"
  }
];

export default function CampaignsPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('All');

  const filteredCampaigns = campaigns.filter(camp => {
    const matchesSearch = camp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      camp.id.toLowerCase().includes(searchTerm.toLowerCase());
    if (activeTab === 'All') return matchesSearch;
    if (activeTab === 'Active') return matchesSearch && camp.status === 'Active';
    if (activeTab === 'Drafts') return matchesSearch && camp.status === 'Draft';
    if (activeTab === 'Archived') return matchesSearch && camp.status === 'Archived';
    return matchesSearch;
  });

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Danger-Close', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/23.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#EF4444]" />
        </div>
      </div>

      {/* Content Layer - Scrollable if content exceeds */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-6 px-8 pt-20 pb-8">
            
            {/* HEADER SECTION - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5 gap-3">
              <div className="text-center">
                <h1 className="text-4xl font-black tracking-tighter text-[#FFFFFF] italic uppercase">
                  Campaign <span className="text-[#EF4444]">Execution</span>
                </h1>
                <p className="text-[10px] font-mono text-[#FECACA]/60 mt-1 tracking-[0.3em] uppercase">
                  Deploying Mathematical Precision across the GCC
                </p>
              </div>
              
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#FECACA]/30 w-3.5 h-3.5" />
                  <input 
                    type="text"
                    placeholder="SEARCH_REGISTRY..."
                    value={searchTerm}
                    className="bg-white/10 backdrop-blur-[2px] border border-white/20 pl-9 pr-3 py-1.5 text-[9px] font-mono text-[#FFFFFF] placeholder:text-[#FECACA]/30 focus:border-[#EF4444]/50 outline-none w-56 transition-all rounded-full"
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <button className="bg-[#EF4444] hover:bg-[#DC2626] text-white p-1.5 rounded-full transition-all shadow-lg group">
                  <Plus className="w-4 h-4 group-hover:rotate-90 transition-transform" />
                </button>
              </div>
            </div>

            {/* TABS - Moved lower below sidebar area */}
            <div className="flex items-center justify-between px-2 mt-2">
              <div className="flex gap-6">
                <button 
                  onClick={() => setActiveTab('All')}
                  className={`text-[10px] font-black uppercase tracking-widest pb-1.5 transition-colors ${
                    activeTab === 'All' 
                      ? 'text-[#EF4444] border-b-2 border-[#EF4444]' 
                      : 'text-[#FECACA]/40 hover:text-[#FECACA]/60'
                  }`}
                >
                  All Campaigns
                </button>
                <button 
                  onClick={() => setActiveTab('Active')}
                  className={`text-[10px] font-black uppercase tracking-widest pb-1.5 transition-colors ${
                    activeTab === 'Active' 
                      ? 'text-[#EF4444] border-b-2 border-[#EF4444]' 
                      : 'text-[#FECACA]/40 hover:text-[#FECACA]/60'
                  }`}
                >
                  Active
                </button>
                <button 
                  onClick={() => setActiveTab('Drafts')}
                  className={`text-[10px] font-black uppercase tracking-widest pb-1.5 transition-colors ${
                    activeTab === 'Drafts' 
                      ? 'text-[#EF4444] border-b-2 border-[#EF4444]' 
                      : 'text-[#FECACA]/40 hover:text-[#FECACA]/60'
                  }`}
                >
                  Drafts
                </button>
                <button 
                  onClick={() => setActiveTab('Archived')}
                  className={`text-[10px] font-black uppercase tracking-widest pb-1.5 transition-colors ${
                    activeTab === 'Archived' 
                      ? 'text-[#EF4444] border-b-2 border-[#EF4444]' 
                      : 'text-[#FECACA]/40 hover:text-[#FECACA]/60'
                  }`}
                >
                  Archived
                </button>
              </div>
              <Filter className="w-3.5 h-3.5 text-[#FECACA]/40 hover:text-[#FECACA]/60 cursor-pointer transition-colors" />
            </div>

            <div className="grid grid-cols-12 gap-6 mt-1">
              {/* MAIN CAMPAIGN LIST - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 space-y-3">
                <div className="space-y-3">
                  {filteredCampaigns.length === 0 ? (
                    <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 p-8 rounded-xl text-center">
                      <p className="text-[#FECACA]/60 text-sm">No campaigns found</p>
                    </div>
                  ) : (
                    filteredCampaigns.map((camp) => (
                      <div 
                        key={camp.id} 
                        className="bg-white/10 backdrop-blur-[2px] border border-white/20 p-4 hover:border-[#EF4444]/50 transition-all group rounded-xl"
                      >
                        <div className="flex items-start justify-between mb-4">
                          <div className="flex gap-3 items-center">
                            <div className={`w-1.5 h-1.5 rounded-full ${camp.status === 'Active' ? 'bg-[#EF4444] animate-pulse shadow-[0_0_6px_rgba(239,68,68,1)]' : camp.status === 'Draft' ? 'bg-yellow-500' : 'bg-white/20'}`}></div>
                            <div>
                              <h3 className="text-base font-bold text-[#FFFFFF] group-hover:text-[#EF4444] transition-colors uppercase italic tracking-tight">{camp.name}</h3>
                              <p className="text-[8px] font-mono text-[#FECACA]/50 uppercase mt-0.5 tracking-widest font-light">{camp.id} // {camp.platform}</p>
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <button className="p-1.5 hover:bg-white/10 rounded-full text-[#FECACA]/40 hover:text-[#FFFFFF] transition-all"><Copy size={12} /></button>
                            <button className="p-1.5 hover:bg-white/10 rounded-full text-[#FECACA]/40 hover:text-[#FFFFFF] transition-all">
                              {camp.status === 'Active' ? <Pause size={12} /> : <Play size={12} />}
                            </button>
                            <button className="p-1.5 hover:bg-white/10 rounded-full text-[#FECACA]/40 hover:text-[#FFFFFF] transition-all"><MoreVertical size={12} /></button>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-3">
                          <div className="space-y-0.5">
                            <p className="text-[7px] text-[#FECACA]/40 uppercase font-black tracking-widest">ROAS</p>
                            <p className="text-base font-black text-[#EF4444] tabular-nums italic">{camp.roas}</p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-[7px] text-[#FECACA]/40 uppercase font-black tracking-widest">Budget / Spend</p>
                            <p className="text-xs font-bold text-[#FFFFFF] tabular-nums">{camp.spend} <span className="text-[#FECACA]/40 font-light">/ {camp.budget}</span></p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-[7px] text-[#FECACA]/40 uppercase font-black tracking-widest">Conversions</p>
                            <p className="text-base font-black text-[#FFFFFF] tabular-nums italic">{camp.conversions}</p>
                          </div>
                          <div className="flex items-end justify-end">
                            <button className="flex items-center gap-1 text-[8px] font-black text-[#EF4444] uppercase tracking-tighter hover:gap-2 transition-all">
                              View Analysis <ArrowUpRight size={10} />
                            </button>
                          </div>
                        </div>

                        {camp.status !== 'Draft' && camp.spend !== '0 AED' && (
                          <div className="mt-4 h-[1px] w-full bg-white/10 rounded-full">
                            <div 
                              className="h-full bg-[#EF4444] rounded-full shadow-[0_0_6px_rgba(239,68,68,0.5)] transition-all duration-1000 ease-out" 
                              style={{ width: `${(parseInt(camp.spend.replace(/[^0-9]/g, '')) / parseInt(camp.budget.replace(/[^0-9]/g, ''))) * 100}%` }}
                            ></div>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* SIDEBAR - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 space-y-4">
                <div className="bg-white/10 backdrop-blur-[2px] border border-[#EF4444]/30 p-5 rounded-xl">
                  <div className="flex items-center gap-2 mb-4">
                    <Zap className="text-[#EF4444] w-4 h-4 animate-pulse" />
                    <h3 className="text-[#FFFFFF] font-black text-xs uppercase tracking-widest italic">Neural_Optimizations</h3>
                  </div>
                  
                  <div className="space-y-3">
                    <div className="p-3 bg-white/10 border border-white/10 hover:border-[#EF4444]/30 transition-all rounded-lg">
                      <p className="text-[9px] text-[#EF4444] font-mono mb-1 font-black tracking-widest">CRITICAL_SUGGESTION</p>
                      <p className="text-[10px] text-[#FECACA]/70 leading-relaxed font-light">
                        Budget for <span className="text-[#FFFFFF] font-bold italic">"Summer Phygital Launch"</span> is under-pacing. Increase by <span className="text-[#EF4444] font-bold italic">15%</span>.
                      </p>
                      <button className="mt-3 w-full py-1.5 bg-[#EF4444]/20 border border-[#EF4444]/30 text-[#EF4444] text-[8px] font-black uppercase tracking-widest hover:bg-[#EF4444] hover:text-white transition-all rounded-full">
                        Apply Optimization
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 p-5 rounded-xl">
                  <h4 className="text-[9px] text-[#FECACA]/50 font-black uppercase tracking-widest mb-4">Global Pulse</h4>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Target size={12} className="text-[#FECACA]/50" />
                        <span className="text-[10px] text-[#FECACA]/70 font-medium">Avg. Market ROAS</span>
                      </div>
                      <span className="text-[10px] font-mono text-[#FFFFFF] italic">3.8x</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <BarChart3 size={12} className="text-[#FECACA]/50" />
                        <span className="text-[10px] text-[#FECACA]/70 font-medium">Network Latency</span>
                      </div>
                      <span className="text-[10px] font-mono text-[#EF4444] italic uppercase">Optimal</span>
                    </div>
                  </div>
                </div>

                <div className="p-6 border border-white/20 bg-white/10 backdrop-blur-[2px] flex flex-col items-center text-center rounded-xl">
                  <Rocket className="text-[#EF4444] w-6 h-6 mb-3 opacity-70" />
                  <h3 className="text-[#FFFFFF] font-bold text-base italic uppercase tracking-tighter">Scale System</h3>
                  <p className="text-[8px] text-[#FECACA]/50 mt-1 leading-relaxed font-mono uppercase">
                    NOT MASS-MADE. MADE BY MATH.
                  </p>
                  <button className="mt-4 px-6 py-1.5 bg-[#FFFFFF] text-[#7F1D1D] text-[9px] font-black uppercase tracking-widest hover:bg-[#EF4444] hover:text-white transition-all rounded-full">
                    Upgrade to "The One"
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}