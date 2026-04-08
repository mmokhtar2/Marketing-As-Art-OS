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
  Target
} from 'lucide-react';

export default function IntelligenceHub() {
  const [activeTab, setActiveTab] = useState('market');

  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-6 overflow-hidden bg-black text-white">
      {/* SHARED BACKGROUND - Using Market Insight Asset */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 transition-all duration-1000"
        style={{ backgroundImage: "url('/assets/MI.jpg')" }}
      />
      <div className="absolute inset-0 z-0 bg-gradient-to-b from-black/60 via-transparent to-black/80 pointer-events-none" />

      {/* HEADER & SUB-NAV */}
      <div className="relative z-10 flex flex-col md:flex-row justify-between items-end gap-6 border-b border-white/10 pb-6">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-blue-500/20 rounded-lg border border-blue-500/40">
              <Globe size={24} className="text-blue-400 animate-pulse" />
            </div>
            <h1 className="text-4xl font-black tracking-tighter uppercase italic">Intelligence Hub</h1>
          </div>
          <p className="text-white/40 font-mono text-[10px] uppercase tracking-[0.4em]">Unified Neural Scanning Engine v4.0</p>
        </div>

        {/* INTEGRATED TABS */}
        <div className="flex bg-white/5 backdrop-blur-xl border border-white/10 p-1 rounded-2xl">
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
                ? 'bg-blue-600 text-white shadow-[0_0_20px_rgba(37,99,235,0.4)]' 
                : 'text-white/40 hover:text-white hover:bg-white/5'
              }`}
            >
              <tab.icon size={14} />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* DYNAMIC CONTENT AREA */}
      <div className="relative z-10 flex-1 grid grid-cols-12 gap-6 overflow-hidden">
        
        {/* LEFT COLUMN: PRIMARY DATA */}
        <div className="col-span-12 lg:col-span-8 flex flex-col gap-6">
          
          {/* TAB 1: MARKET SCAN */}
          {activeTab === 'market' && (
            <div className="flex-1 bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[2.5rem] p-8 flex flex-col">
              <div className="flex justify-between items-start mb-10">
                <h3 className="text-xs font-black uppercase tracking-widest text-blue-400">Emerging Global Trends</h3>
                <span className="text-[10px] font-mono text-white/30">Last Scan: 2.4s ago</span>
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
                        <span className="text-white group-hover:text-blue-400 transition-colors">{trend.tag}</span>
                        <span className="text-emerald-400">{trend.velocity}</span>
                      </div>
                      <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                        <div className={`h-full bg-blue-500 transition-all duration-1000`} style={{ width: trend.velocity.replace('+', '') }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="bg-black/40 rounded-3xl border border-white/5 p-6 flex items-center justify-center relative overflow-hidden">
                   <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.1)_0%,transparent_70%)]" />
                   <div className="text-center relative z-10">
                      <Zap size={40} className="text-blue-500 mx-auto mb-4 opacity-50" />
                      <p className="text-[10px] font-mono text-white/40 uppercase leading-relaxed italic">
                        "Market velocity is shifting toward <br/> high-automation creative cycles."
                      </p>
                   </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: BRAND PULSE (SENTIMENT) */}
          {activeTab === 'sentiment' && (
            <div className="flex-1 bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[2.5rem] p-8 flex flex-col">
              <h3 className="text-xs font-black uppercase tracking-widest text-rose-400 mb-10">Real-Time Brand Sentiment</h3>
              <div className="flex-1 flex flex-col items-center justify-center">
                <div className="text-[8rem] font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-rose-400 to-rose-600 drop-shadow-[0_10px_30px_rgba(225,29,72,0.4)]">
                  92%
                </div>
                <p className="text-sm font-mono text-white/60 -mt-6">Positive Community Resonance</p>
                <div className="grid grid-cols-3 gap-12 mt-12 w-full max-w-md">
                   <div className="text-center">
                      <div className="text-rose-400 font-black text-xl">8.2k</div>
                      <div className="text-[9px] uppercase tracking-widest text-white/30 mt-1">Trust Index</div>
                   </div>
                   <div className="text-center border-x border-white/10">
                      <div className="text-rose-400 font-black text-xl">14ms</div>
                      <div className="text-[9px] uppercase tracking-widest text-white/30 mt-1">Response Latency</div>
                   </div>
                   <div className="text-center">
                      <div className="text-rose-400 font-black text-xl">Top 1%</div>
                      <div className="text-[9px] uppercase tracking-widest text-white/30 mt-1">Sector Rank</div>
                   </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: COMPETITOR VECTOR */}
          {activeTab === 'competitor' && (
            <div className="flex-1 bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[2.5rem] p-8 flex flex-col gap-6">
              <h3 className="text-xs font-black uppercase tracking-widest text-amber-400 mb-4">Competitor Activity Feed</h3>
              {[
                { name: 'Rival-X', action: 'Massive Ad-Spend Spike', platform: 'Meta Ads', threat: 'Critical' },
                { name: 'Neo-Media', action: 'Keyword Conquest Started', platform: 'Google Search', threat: 'High' },
                { name: 'Omni-Agency', action: 'New Feature Rollout', platform: 'Product Page', threat: 'Low' }
              ].map((comp, i) => (
                <div key={i} className="flex items-center justify-between p-5 bg-black/60 border border-white/5 rounded-2xl hover:border-amber-500/30 transition-all">
                  <div className="flex items-center gap-4">
                    <div className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                    <div>
                      <h4 className="text-sm font-black text-white">{comp.name}</h4>
                      <p className="text-[10px] font-mono text-white/40">{comp.action} on {comp.platform}</p>
                    </div>
                  </div>
                  <span className={`text-[9px] font-black uppercase px-3 py-1 rounded-full ${comp.threat === 'Critical' ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-400'}`}>
                    {comp.threat}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: INTELLIGENCE SIDEBAR (Universal) */}
        <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
          <div className="bg-gradient-to-br from-blue-600/20 to-purple-600/20 backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-6 flex flex-col gap-6">
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white/60 flex items-center gap-2">
              <ShieldAlert size={14} className="text-blue-400"/> System Recommendations
            </h3>
            <div className="space-y-4">
               <div className="p-4 bg-white/5 border border-white/10 rounded-2xl text-[11px] leading-relaxed italic text-white/80">
                "Market Scan shows a 14% drop in TikTok CPC. AI suggests shifting 10% of Instagram budget to TikTok Spark Ads."
               </div>
               <div className="p-4 bg-white/5 border border-white/10 rounded-2xl text-[11px] leading-relaxed italic text-white/80">
                "Competitor 'Rival-X' is outperforming on 'AI Creative' keywords. Adjust SEO biddings immediately."
               </div>
            </div>
            <button className="w-full py-3 bg-white text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:scale-[1.02] transition-transform">
              Execute AI Strategy
            </button>
          </div>

          <div className="flex-1 bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-6 overflow-hidden flex flex-col">
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-white/60 mb-6">Intelligence Stream</h3>
            <div className="space-y-4 flex-1 overflow-y-auto pr-2">
              {[1, 2, 3, 4, 5].map((_, i) => (
                <div key={i} className="flex gap-3 text-[10px] font-mono border-b border-white/5 pb-3">
                  <span className="text-blue-400">14:0{i}:21</span>
                  <span className="text-white/40 italic">New data cluster identified in GCC Region...</span>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}