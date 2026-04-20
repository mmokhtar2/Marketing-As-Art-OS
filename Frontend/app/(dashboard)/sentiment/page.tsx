'use client';

import React, { useState } from 'react';
import {
  Globe, Heart, Zap, TrendingUp,
  ShieldAlert, Target, Menu
} from 'lucide-react';

export default function IntelligenceHub() {
  const [activeTab, setActiveTab] = useState('market');

  return (
    <div
      className="relative min-h-screen w-full"
      style={{ fontFamily: "'Flow-State', sans-serif" }}
    >
      {/* ✅ BACKGROUND — fixed to viewport, outside ALL transform contexts */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage:
            "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/32.jpg')",
        }}
      />

      {/* ✅ SIDEBAR — fixed to viewport, outside ALL transform contexts */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      {/* ✅ SCALE WRAPPER — only non-fixed content lives here */}
      <div
        className="relative w-full"
        style={{
          transform: 'scale(0.78)',
          transformOrigin: 'top left',
          width: 'calc(100% / 0.78)',
          minHeight: 'calc(100vh / 0.78)',
        }}
      >
        {/* Content */}
        <div className="relative z-10 overflow-y-auto">
          <div className="flex justify-center min-h-screen">
            <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-6 px-8 pt-20 pb-8">

              {/* HEADER */}
              <div className="flex flex-col items-center border-b border-white/20 pb-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-[#00D1FF]/20 rounded-lg border border-[#00D1FF]/40">
                    <Globe size={24} className="text-[#00D1FF] animate-pulse" />
                  </div>
                  <h1 className="text-4xl font-black tracking-tighter uppercase italic text-[#F1F5F9]">
                    Intelligence Hub
                  </h1>
                </div>
                <p className="text-[#E0F7FA]/60 font-mono text-[10px] uppercase tracking-[0.4em]">
                  Unified Neural Scanning Engine v4.0
                </p>
              </div>

              {/* TABS */}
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
                          ? 'bg-[#00D1FF] text-[#01579B] shadow-lg'
                          : 'text-[#E0F7FA]/60 hover:text-[#F1F5F9] hover:bg-white/10'
                      }`}
                    >
                      <tab.icon size={14} />
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* MAIN GRID */}
              <div className="flex-1 grid grid-cols-12 gap-6 mt-4">

                {/* LEFT */}
                <div className="col-span-12 lg:col-span-8 flex flex-col gap-6">

                  {activeTab === 'market' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col">
                      <div className="flex justify-between items-start mb-10">
                        <h3 className="text-xs font-black uppercase tracking-widest text-[#00D1FF]">
                          Emerging Global Trends
                        </h3>
                        <span className="text-[10px] font-mono text-[#E0F7FA]/40">
                          Last Scan: 2.4s ago
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 flex-1">
                        <div className="space-y-6">
                          {[
                            { tag: 'AI Search Generative Experience', velocity: '+88%' },
                            { tag: 'Voice-First Interaction', velocity: '+42%' },
                            { tag: 'Sustainable Luxury Fashion', velocity: '+31%' },
                            { tag: 'Direct-to-Avatar Sales', velocity: '+12%' },
                          ].map((trend, i) => (
                            <div key={i}>
                              <div className="flex justify-between text-xs font-mono mb-2">
                                <span className="text-[#F1F5F9]">{trend.tag}</span>
                                <span className="text-[#00D1FF]">{trend.velocity}</span>
                              </div>
                              <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#00D1FF] rounded-full"
                                  style={{ width: trend.velocity.replace('+', '') }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="bg-white/10 rounded-2xl border border-white/20 p-6 flex items-center justify-center relative overflow-hidden">
                          <div className="text-center">
                            <Zap size={40} className="text-[#00D1FF] opacity-50 mx-auto mb-4" />
                            <p className="text-[10px] font-mono text-[#E0F7FA]/60 uppercase italic">
                              Market velocity is shifting toward automation.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === 'sentiment' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex flex-col items-center justify-center">
                      <div className="text-[8rem] font-black text-[#F1F5F9]">
                        92%
                      </div>
                      <p className="text-[#E0F7FA]/70">
                        Positive Community Resonance
                      </p>
                    </div>
                  )}

                  {activeTab === 'competitor' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8">
                      <h3 className="text-xs font-black text-[#00D1FF] mb-6">
                        Competitor Activity Feed
                      </h3>
                    </div>
                  )}
                </div>

                {/* RIGHT */}
                <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
                  <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                    <h3 className="text-[10px] text-[#E0F7FA]/70 mb-4 flex items-center gap-2">
                      <ShieldAlert size={14} className="text-[#00D1FF]" />
                      System Recommendations
                    </h3>
                    <button className="w-full py-3 bg-[#00D1FF] text-[#01579B] text-[10px] font-black uppercase tracking-widest rounded-xl">
                      Execute AI Strategy
                    </button>
                  </div>

                  <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 overflow-hidden flex flex-col">
                    <h3 className="text-[10px] text-[#E0F7FA]/70 mb-6">
                      Intelligence Stream
                    </h3>
                    <div className="space-y-4 flex-1 overflow-y-auto pr-2">
                      {[1, 2, 3, 4, 5].map((_, i) => (
                        <div key={i} className="flex gap-3 text-[10px] border-b border-white/10 pb-3">
                          <span className="text-[#00D1FF]">14:0{i}:21</span>
                          <span className="text-[#E0F7FA]/60 italic">
                            New data cluster identified...
                          </span>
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
    </div>
  );
}