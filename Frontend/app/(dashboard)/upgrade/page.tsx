'use client';

import React from 'react';
import { Sparkles, ArrowUpCircle, Layers, Cpu, Globe, Menu } from 'lucide-react';

export default function Upgrade() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Stealth', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/19.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#6366F1]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="w-full max-w-[1200px] flex flex-col gap-10 px-8 pt-16 pb-8">
          
          {/* HEADER - Centered Title */}
          <div className="text-center">
            <h1 className="text-5xl font-black tracking-tighter uppercase italic text-[#F8FAFC]">Scale Your Neural Reach</h1>
            <p className="text-sm font-mono text-[#E0E7FF]/60 mt-3 tracking-[0.3em] uppercase">Allocate higher compute resources to your brand DNA</p>
          </div>

          {/* Pricing Cards Grid - Minimum Blur */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            
            {/* Current Tier Card */}
            <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-10 relative opacity-70">
              <span className="absolute top-6 right-6 text-[10px] font-black uppercase tracking-widest text-[#E0E7FF]/50">Active Tier</span>
              <h3 className="text-3xl font-black italic mb-5 text-[#F8FAFC]">The Effective</h3>
              <ul className="space-y-3 mb-8">
                {['5 Active AI Agents', 'Basic Predictive Sim', 'Regional Market Scanning'].map((f, i) => (
                  <li key={i} className="flex items-center gap-3 text-xs text-[#E0E7FF]/70">
                    <Layers size={14} className="text-[#6366F1]"/> {f}
                  </li>
                ))}
              </ul>
              <div className="text-2xl font-black text-[#F8FAFC]">$299<span className="text-xs text-[#E0E7FF]/40">/mo</span></div>
            </div>

            {/* Next Tier Card - Highlighted */}
            <div className="bg-gradient-to-br from-[#6366F1]/20 to-[#3730A3]/20 backdrop-blur-[2px] border border-[#6366F1]/50 rounded-3xl p-10 relative shadow-lg group hover:scale-[1.02] transition-all">
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#6366F1] text-white font-black text-[9px] px-5 py-1.5 rounded-full uppercase tracking-widest shadow-lg">
                Highly Recommended for Scale
              </div>
              <h3 className="text-4xl font-black italic mb-5 flex items-center gap-3 text-[#6366F1]">
                The One <Sparkles size={22} className="animate-pulse" />
              </h3>
              <ul className="space-y-3 mb-8">
                {['Unlimited AI Clusters', 'Advanced Scenario Sim', 'Global Intelligence Radar', 'Dedicated API Priority'].map((f, i) => (
                  <li key={i} className="flex items-center gap-3 text-xs text-[#E0E7FF]/80 font-bold">
                    <Cpu size={14} className="text-[#6366F1]"/> {f}
                  </li>
                ))}
              </ul>
              <div className="flex justify-between items-end">
                <div className="text-3xl font-black text-[#F8FAFC]">$499<span className="text-xs text-[#E0E7FF]/40">/mo</span></div>
                <button className="px-6 py-2.5 bg-[#6366F1] text-white font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-[#4F46E5] transition-all shadow-md">
                  Initiate Upgrade
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}