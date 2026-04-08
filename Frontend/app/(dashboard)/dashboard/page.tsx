'use client';

import React from 'react';
import { LayoutGrid, TrendingUp, Users, DollarSign, Activity, Zap, ArrowUpRight } from 'lucide-react';

export default function Dashboard() {
  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND IMAGE (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-60"
        style={{ backgroundImage: "url('/assets/dashboard.jpg')" }}
      />
      
      {/* Grid Overlay for Texture */}
      <div className="absolute inset-0 z-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:40px_40px] pointer-events-none" />

      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 flex flex-col w-full h-full gap-8 max-w-[1800px] mx-auto transform scale-[0.85] origin-top">
        
        {/* HEADER */}
        <div className="flex justify-between items-end border-b border-white/10 pb-4">
          <div>
            <h1 className="text-4xl font-black tracking-widest uppercase italic drop-shadow-[0_0_20px_rgba(255,255,255,0.5)]">Executive Dashboard</h1>
            <p className="text-emerald-400 font-mono text-xs mt-2 tracking-widest uppercase">System Status: Optimal | AI Engines Online</p>
          </div>
          <button className="px-6 py-2 bg-transparent hover:bg-white/10 border border-white/20 rounded-full text-xs font-bold uppercase transition-all flex items-center gap-2">
            <LayoutGrid size={14} /> Generate Report
          </button>
        </div>

        {/* TOP KPI CARDS - Fully Transparent, No Blur */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { title: 'Total Revenue', value: '$342,890', trend: '+14.2%', icon: DollarSign, color: 'text-emerald-400' },
            { title: 'Active Campaigns', value: '24', trend: '+3', icon: Activity, color: 'text-blue-400' },
            { title: 'New Leads', value: '8,432', trend: '+22.4%', icon: Users, color: 'text-purple-400' },
            { title: 'System ROI', value: '4.8x', trend: '+0.4x', icon: TrendingUp, color: 'text-amber-400' }
          ].map((kpi, i) => (
            <div key={i} className="bg-transparent border border-white/10 rounded-3xl p-6 hover:border-white/30 transition-all group">
              <div className="flex justify-between items-start mb-4">
                <kpi.icon size={20} className={`${kpi.color} opacity-70 group-hover:opacity-100 transition-opacity`} />
                <span className={`text-xs font-bold ${kpi.color} bg-white/5 px-2 py-1 rounded-full border border-white/5`}>{kpi.trend}</span>
              </div>
              <h3 className="text-white/50 text-xs uppercase tracking-widest mb-1">{kpi.title}</h3>
              <p className="text-3xl font-mono font-bold text-white">{kpi.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1">
          {/* ACTIVE OPERATIONS - Fully Transparent, No Blur */}
          <div className="lg:col-span-2 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-6 uppercase tracking-widest">
              <Zap size={16} className="text-amber-400"/> Live AI Operations
            </h3>
            <div className="space-y-4 flex-1">
              {[1, 2, 3, 4].map((op) => (
                <div key={op} className="flex items-center justify-between p-4 bg-transparent border border-white/5 rounded-2xl hover:border-emerald-500/30 transition-all cursor-pointer">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full border border-emerald-500/50 flex items-center justify-center bg-emerald-500/10">
                      <Activity size={16} className="text-emerald-400 animate-pulse" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white">Algorithm Optimization #{op}02</h4>
                      <p className="text-xs text-white/50 mt-1">Reallocating budget for target segment B.</p>
                    </div>
                  </div>
                  <ArrowUpRight size={16} className="text-white/30" />
                </div>
              ))}
            </div>
          </div>

          {/* QUICK DIAGNOSTICS - Fully Transparent, No Blur */}
          <div className="bg-transparent border border-white/10 rounded-3xl p-6 relative overflow-hidden">
             {/* Glow kept but blur removed as requested */}
             <div className="absolute -right-10 -top-10 w-40 h-40 bg-emerald-500/5 rounded-full pointer-events-none border border-emerald-500/10" />
             <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-2 mb-6 uppercase tracking-widest">
               System Diagnostics
            </h3>
            <div className="space-y-6 relative z-10">
              <div>
                <div className="flex justify-between text-xs mb-2"><span className="text-white/60">Neural Network Load</span><span className="text-emerald-400">42%</span></div>
                <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden"><div className="h-full bg-emerald-500 w-[42%]" /></div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-2"><span className="text-white/60">Data Pipeline Sync</span><span className="text-blue-400">98%</span></div>
                <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden"><div className="h-full bg-blue-500 w-[98%]" /></div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-2"><span className="text-white/60">Threat/Anomaly Detection</span><span className="text-purple-400">Clear</span></div>
                <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden"><div className="h-full bg-purple-500 w-full opacity-50" /></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}