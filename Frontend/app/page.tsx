// app/dashboard/page.tsx
'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const engines = [
  { id: "01", title: "STRATEGY_ENGINE", status: "ACTIVE", color: "emerald", desc: "Generating Neural Roadmap..." },
  { id: "02", title: "GROWTH_PREDICTION", status: "SIMULATING", color: "amber", desc: "ROAS & Revenue Modeling" },
  { id: "03", title: "CONTENT_GEN_HUB", status: "ACTIVE", color: "emerald", desc: "Multimodal Asset Production" },
  { id: "04", title: "MARKET_RADAR", status: "SCANNING", color: "emerald", desc: "Competitor SWOT Heatmapping" },
];

export default function Dashboard() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    // Check if user is authenticated
    // You can replace this with your actual auth logic (e.g., checking localStorage, cookies, or an auth context)
    const token = localStorage.getItem('auth_token');
    const isLoggedIn = !!token; // Replace with your actual authentication check
    
    if (!isLoggedIn) {
      // Redirect to login page if not authenticated
      router.push('/login');
    } else {
      setIsAuthenticated(true);
    }
  }, [router]);

  // Show loading state while checking authentication
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white/60 text-sm font-mono">Verifying credentials...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-12 gap-8 p-4">
      {/* 110-POINT DEEP ANALYSIS METRIC BAR */}
      <div className="col-span-12 grid grid-cols-4 gap-6">
        {[
          { label: 'Market Velocity', value: '+210%', sub: 'vs Previous Quarter' },
          { label: 'Active ROAS', value: '8.4x', sub: 'Optimized by MAA' },
          { label: 'Revenue Momentum', value: '499k', sub: 'AED / Monthly' },
          { label: 'Growth Probability', value: '94.2%', sub: 'Confidence Score' }
        ].map((stat, i) => (
          <div key={i} className="glass-panel p-6 border-b-2 border-emerald-500/50 bg-black/40 backdrop-blur-xl">
            <h4 className="text-[10px] text-emerald-500/60 uppercase font-black tracking-widest">{stat.label}</h4>
            <div className="text-4xl font-black text-white mt-1 tabular-nums">{stat.value}</div>
            <p className="text-[9px] text-white/30 uppercase mt-2 font-mono">{stat.sub}</p>
          </div>
        ))}
      </div>

      {/* SYSTEM_CORE: NEURAL ORCHESTRATION */}
      <div className="col-span-8 glass-panel p-10 min-h-[700px] border-l-4 border-emerald-500 bg-black/60 relative overflow-hidden">
        {/* Background Decorative Text */}
        <div className="absolute top-0 right-0 text-[12rem] font-black text-white/[0.02] select-none leading-none -mr-10 -mt-10">
          MATH
        </div>

        <div className="flex justify-between items-start mb-16 relative z-10">
          <div>
            <h2 className="text-6xl font-black tracking-tighter text-white opacity-90 italic">SYSTEM_CORE</h2>
            <p className="text-emerald-500/60 text-xs font-mono mt-2 tracking-[0.2em]">NEURAL OS v1.02 // EXECUTING_LOGIC</p>
          </div>
          <div className="flex flex-col gap-2 items-end">
            <div className="px-4 py-1 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono">MODEL: LLAMA-3.3-ULTRA</div>
            <div className="px-4 py-1 bg-black/40 border border-white/10 text-white/40 text-[10px] font-mono uppercase tracking-tighter">Tier: <span className="text-emerald-500 font-black">"The One"</span></div>
          </div>
        </div>
        
        <div className="space-y-4 relative z-10">
          {engines.map((m) => (
            <div key={m.id} className="group flex items-center gap-6 p-6 bg-white/[0.02] hover:bg-emerald-500/5 transition-all border border-white/5 cursor-pointer">
              <span className="text-4xl font-black text-white/10 group-hover:text-emerald-500/40 transition-colors italic">{m.id}</span>
              <div className="flex-1">
                <div className="flex items-center gap-3">
                  <h3 className="text-xl font-bold text-white tracking-tight">{m.title}</h3>
                  <div className="h-[1px] flex-1 bg-white/5"></div>
                </div>
                <p className="text-[10px] text-white/40 font-mono mt-1 uppercase tracking-widest">{m.desc}</p>
              </div>
              <div className="text-right">
                <div className={`flex items-center gap-2 text-[10px] font-black px-3 py-1 border rounded-sm ${
                  m.color === 'emerald' ? 'border-emerald-500/50 text-emerald-400 bg-emerald-500/5' : 'border-amber-500/50 text-amber-400 bg-amber-500/5'
                }`}>
                  <div className={`w-1.5 h-1.5 rounded-full animate-pulse ${m.color === 'emerald' ? 'bg-emerald-500' : 'bg-amber-500'}`}></div>
                  {m.status}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* BOTTOM DECORATIVE DEPLOYMENT STATUS */}
        <div className="mt-12 pt-8 border-t border-white/5 flex gap-8">
           <div className="space-y-1">
              <p className="text-[9px] text-white/20 uppercase font-black">Data Latency</p>
              <p className="text-xs font-mono text-emerald-500">12ms</p>
           </div>
           <div className="space-y-1">
              <p className="text-[9px] text-white/20 uppercase font-black">Token Efficiency</p>
              <p className="text-xs font-mono text-emerald-500">99.8%</p>
           </div>
           <div className="space-y-1">
              <p className="text-[9px] text-white/20 uppercase font-black">Neural Load</p>
              <p className="text-xs font-mono text-amber-500">42%</p>
           </div>
        </div>
      </div>

      {/* SIDE INTELLIGENCE PANEL */}
      <div className="col-span-4 space-y-8">
        <div className="glass-panel p-8 bg-black/40 border-t-2 border-amber-500/50">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-amber-500 font-black text-xl italic tracking-tighter uppercase">Market_Radar</h3>
            <Radar className="text-amber-500/50 w-5 h-5" />
          </div>
          <div className="space-y-4">
              <div className="p-4 border border-white/5 bg-white/[0.02] hover:border-amber-500/30 transition-colors group">
                <div className="flex justify-between items-start">
                  <p className="text-white font-bold text-sm tracking-tight italic">Phygital Retail Shift</p>
                  <span className="text-[9px] text-amber-500 font-mono">HIGH_SIGNAL</span>
                </div>
                <p className="text-[11px] text-white/40 mt-1 leading-relaxed">Momentum surge in UAE garment-fitting AI applications.</p>
                <div className="mt-3 h-1 w-full bg-white/5">
                  <div className="h-full bg-amber-500 w-[82%]"></div>
                </div>
              </div>

              <div className="p-4 border border-white/5 bg-white/[0.02] hover:border-amber-500/30 transition-colors">
                <div className="flex justify-between items-start">
                  <p className="text-white font-bold text-sm tracking-tight italic">Blockchain Ownership</p>
                  <span className="text-[9px] text-white/20 font-mono">DETECTED</span>
                </div>
                <p className="text-[11px] text-white/40 mt-1 leading-relaxed">Competitor A testing NFT-backed design verification.</p>
              </div>
          </div>
        </div>

        {/* MISSION CRITICAL ACTION */}
        <div className="space-y-4">
          <button className="w-full py-6 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-2xl tracking-tighter italic shadow-[0_0_40px_rgba(16,185,129,0.2)] transition-all transform hover:-translate-y-1 active:translate-y-0 active:scale-95 group">
            <span className="opacity-80 group-hover:opacity-100 uppercase">Execute_Strategy</span>
          </button>
          
          <p className="text-[9px] text-center text-white/20 font-mono uppercase tracking-[0.3em]">
            Not Mass-Made. Made by Math.
          </p>
        </div>
      </div>
    </div>
  );
}

// Simple Radar icon component for internal use
function Radar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 12L19 12" />
      <path d="M12 12L12 5" />
      <circle cx="12" cy="12" r="1" />
    </svg>
  );
}