'use client';

import React from 'react';
import { Sparkles, ArrowUpCircle, Layers, Cpu, Globe } from 'lucide-react';

export default function Upgrade() {
  return (
    <div className="relative w-full min-h-screen flex items-center justify-center p-8 overflow-hidden bg-black text-white">
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-30"
        style={{ backgroundImage: "url('/assets/admin.jpg')" }}
      />
      
      <div className="relative z-10 w-full max-w-[1200px] flex flex-col gap-12">
        <div className="text-center">
           <h1 className="text-6xl font-black tracking-tighter uppercase italic italic">Scale Your Neural Reach</h1>
           <p className="text-sm font-mono text-white/40 mt-4 tracking-[0.3em] uppercase">Allocate higher compute resources to your brand DNA</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           {/* Current Tier */}
           <div className="bg-white/[0.03] backdrop-blur-2xl border border-white/10 rounded-[3rem] p-12 relative opacity-60">
              <span className="absolute top-8 right-8 text-[10px] font-black uppercase tracking-widest text-white/30">Active Tier</span>
              <h3 className="text-3xl font-black italic mb-6">The Effective</h3>
              <ul className="space-y-4 mb-10">
                {['5 Active AI Agents', 'Basic Predictive Sim', 'Regional Market Scanning'].map((f, i) => (
                  <li key={i} className="flex items-center gap-3 text-xs text-white/50"><Layers size={14}/> {f}</li>
                ))}
              </ul>
              <div className="text-2xl font-black">$299<span className="text-xs text-white/20">/mo</span></div>
           </div>

           {/* Next Tier */}
           <div className="bg-gradient-to-br from-blue-600/20 to-purple-600/20 backdrop-blur-3xl border border-blue-500/40 rounded-[3rem] p-12 relative shadow-[0_0_80px_rgba(37,99,235,0.15)] group hover:scale-[1.02] transition-all">
              <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-blue-500 text-white font-black text-[9px] px-6 py-2 rounded-full uppercase tracking-widest shadow-[0_10px_20px_rgba(37,99,235,0.3)]">
                Highly Recommended for Scale
              </div>
              <h3 className="text-4xl font-black italic mb-6 flex items-center gap-4 text-blue-400">
                The One <Sparkles size={24} className="animate-pulse" />
              </h3>
              <ul className="space-y-4 mb-10">
                {['Unlimited AI Clusters', 'Advanced Scenario Sim', 'Global Intelligence Radar', 'Dedicated API Priority'].map((f, i) => (
                  <li key={i} className="flex items-center gap-3 text-xs text-white/80 font-bold"><Cpu size={14} className="text-blue-500"/> {f}</li>
                ))}
              </ul>
              <div className="flex justify-between items-end">
                 <div className="text-4xl font-black">$499<span className="text-xs text-white/20">/mo</span></div>
                 <button className="px-8 py-3 bg-white text-black font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-blue-400 hover:text-white transition-all">
                    Initiate Upgrade
                 </button>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
}