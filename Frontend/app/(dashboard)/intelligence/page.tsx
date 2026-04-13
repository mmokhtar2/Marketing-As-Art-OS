'use client';

import React, { useState } from 'react';
import { 
  Globe, 
  Heart, 
  Zap, 
  Search, 
  TrendingUp, 
  BarChart3, 
  Activity, 
  ShieldAlert,
  ChevronRight,
  Target,
  Menu
} from 'lucide-react';

export default function IntelligenceHub() {
  const [activeTab, setActiveTab] = useState('market');

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Soft-Data', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/37.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#C7D2FE]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-6 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 bg-[#C7D2FE]/20 rounded-lg border border-[#C7D2FE]/40">
                  <Globe size={24} className="text-[#C7D2FE] animate-pulse" />
                </div>
                <h1 className="text-4xl font-black tracking-tighter uppercase italic text-[#FFFFFF]">Intelligence Hub</h1>
              </div>
              <p className="text-[#E0E7FF]/60 font-mono text-[10px] uppercase tracking-[0.4em]">Unified Neural Scanning Engine v4.0</p>
            </div>

            {/* INTEGRATED TABS - Centered below title */}
            <div className="flex justify-center">
              <div className="flex bg-white/10 backdrop-blur-[2px] border border-white/20 p-1 rounded-2xl">
                {[
                  { id: 'market', label: 'Market Scan', icon: TrendingUp },
                  { id: 'sentiment', label: 'Brand Pulse', icon: Heart },
                  { id: 'competitor', label: 'Competitor Vector', icon: Target },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                      activeTab === tab.id 
                      ? 'bg-[#C7D2FE] text-[#3730A3] shadow-lg' 
                      : 'text-[#E0E7FF]/60 hover:text-[#FFFFFF] hover:bg-white/10'
                    }`}
                  >
                    <tab.icon size={14} />
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* DYNAMIC CONTENT AREA */}
            <div className="flex-1 grid grid-cols-12 gap-6 mt-4">
              
              {/* LEFT COLUMN: PRIMARY DATA */}
              <div className="col-span-12 lg:col-span-8 flex flex-col gap-6">
                
                {/* TAB 1: MARKET SCAN - Minimum Blur */}
                {activeTab === 'market' && (
                  <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col">
                    <div className="flex justify-between items-start mb-10">
                      <h3 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE]">Emerging Global Trends</h3>
                      <span className="text-[10px] font-mono text-[#E0E7FF]/40">Last Scan: 2.4s ago</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 flex-1">
                      <div className="space-y-6">
                        {[
                          { tag: 'AI Search Generative Experience', velocity: '+88%', impact: 'High' },
                          { tag: 'Voice-First Interaction', velocity: '+42%', impact: 'Med' },
                          { tag: 'Sustainable Luxury Fashion', velocity: '+31%', impact: 'High' },
                          { tag: 'Direct-to-Avatar Sales', velocity: '+12%', impact: 'Med' }
                        ].map((trend, i) => (
                          <div key={i} className="group cursor-pointer">
                            <div className="flex justify-between text-xs font-mono mb-2">
                              <span className="text-[#FFFFFF] group-hover:text-[#C7D2FE] transition-colors">{trend.tag}</span>
                              <span className="text-[#C7D2FE]">{trend.velocity}</span>
                            </div>
                            <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
                              <div className={`h-full bg-[#C7D2FE] transition-all duration-1000 rounded-full`} style={{ width: trend.velocity.replace('+', '') }} />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="bg-white/10 rounded-2xl border border-white/20 p-6 flex items-center justify-center relative overflow-hidden">
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(199,210,254,0.1)_0%,transparent_70%)]" />
                        <div className="text-center relative z-10">
                          <Zap size={40} className="text-[#C7D2FE] mx-auto mb-4 opacity-50" />
                          <p className="text-[10px] font-mono text-[#E0E7FF]/60 uppercase leading-relaxed italic">
                            "Market velocity is shifting toward <br/> high-automation creative cycles."
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: BRAND PULSE (SENTIMENT) - Minimum Blur */}
                {activeTab === 'sentiment' && (
                  <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col">
                    <h3 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE] mb-10">Real-Time Brand Sentiment</h3>
                    <div className="flex-1 flex flex-col items-center justify-center">
                      <div className="text-[8rem] font-black italic tracking-tighter text-[#FFFFFF] drop-shadow-lg">
                        92%
                      </div>
                      <p className="text-sm font-mono text-[#E0E7FF]/70 -mt-6">Positive Community Resonance</p>
                      <div className="grid grid-cols-3 gap-12 mt-12 w-full max-w-md">
                        <div className="text-center">
                          <div className="text-[#C7D2FE] font-black text-xl">8.2k</div>
                          <div className="text-[9px] uppercase tracking-widest text-[#E0E7FF]/50 mt-1">Trust Index</div>
                        </div>
                        <div className="text-center border-x border-white/20">
                          <div className="text-[#C7D2FE] font-black text-xl">14ms</div>
                          <div className="text-[9px] uppercase tracking-widest text-[#E0E7FF]/50 mt-1">Response Latency</div>
                        </div>
                        <div className="text-center">
                          <div className="text-[#C7D2FE] font-black text-xl">Top 1%</div>
                          <div className="text-[9px] uppercase tracking-widest text-[#E0E7FF]/50 mt-1">Sector Rank</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: COMPETITOR VECTOR - Minimum Blur */}
                {activeTab === 'competitor' && (
                  <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col gap-6">
                    <h3 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE] mb-2">Competitor Activity Feed</h3>
                    {[
                      { name: 'Rival-X', action: 'Massive Ad-Spend Spike', platform: 'Meta Ads', threat: 'Critical' },
                      { name: 'Neo-Media', action: 'Keyword Conquest Started', platform: 'Google Search', threat: 'High' },
                      { name: 'Omni-Agency', action: 'New Feature Rollout', platform: 'Product Page', threat: 'Low' }
                    ].map((comp, i) => (
                      <div key={i} className="flex items-center justify-between p-5 bg-white/10 border border-white/20 rounded-xl hover:border-[#C7D2FE]/40 transition-all">
                        <div className="flex items-center gap-4">
                          <div className="w-2 h-2 rounded-full bg-[#C7D2FE] animate-pulse" />
                          <div>
                            <h4 className="text-sm font-black text-[#FFFFFF]">{comp.name}</h4>
                            <p className="text-[10px] font-mono text-[#E0E7FF]/60">{comp.action} on {comp.platform}</p>
                          </div>
                        </div>
                        <span className={`text-[9px] font-black uppercase px-3 py-1 rounded-full ${
                          comp.threat === 'Critical' 
                            ? 'bg-[#C7D2FE]/20 text-[#C7D2FE]' 
                            : comp.threat === 'High' 
                              ? 'bg-[#C7D2FE]/15 text-[#E0E7FF]' 
                              : 'bg-white/10 text-[#E0E7FF]/60'
                        }`}>
                          {comp.threat}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* RIGHT COLUMN: INTELLIGENCE SIDEBAR (Universal) - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
                <div className="bg-gradient-to-br from-[#C7D2FE]/20 to-[#3730A3]/20 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 flex flex-col gap-6">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-[#E0E7FF]/70 flex items-center gap-2">
                    <ShieldAlert size={14} className="text-[#C7D2FE]"/> System Recommendations
                  </h3>
                  <div className="space-y-4">
                    <div className="p-4 bg-white/10 border border-white/20 rounded-xl text-[11px] leading-relaxed italic text-[#E0E7FF]/80">
                      "Market Scan shows a 14% drop in TikTok CPC. AI suggests shifting 10% of Instagram budget to TikTok Spark Ads."
                    </div>
                    <div className="p-4 bg-white/10 border border-white/20 rounded-xl text-[11px] leading-relaxed italic text-[#E0E7FF]/80">
                      "Competitor 'Rival-X' is outperforming on 'AI Creative' keywords. Adjust SEO biddings immediately."
                    </div>
                  </div>
                  <button className="w-full py-3 bg-[#C7D2FE] text-[#3730A3] text-[10px] font-black uppercase tracking-widest rounded-xl hover:scale-[1.02] transition-transform">
                    Execute AI Strategy
                  </button>
                </div>

                <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 overflow-hidden flex flex-col">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-[#E0E7FF]/70 mb-6">Intelligence Stream</h3>
                  <div className="space-y-4 flex-1 overflow-y-auto pr-2">
                    {[1, 2, 3, 4, 5].map((_, i) => (
                      <div key={i} className="flex gap-3 text-[10px] font-mono border-b border-white/10 pb-3">
                        <span className="text-[#C7D2FE]">14:0{i}:21</span>
                        <span className="text-[#E0E7FF]/60 italic">New data cluster identified in GCC Region...</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}