'use client';

import React from 'react';
import { LayoutGrid, TrendingUp, Users, DollarSign, Activity, Zap, ArrowUpRight, Menu } from 'lucide-react';

export default function Dashboard() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Matrix-Stream', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/39.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#22D3EE]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-center text-[#ECFDF5]">
                Executive Dashboard
              </h1>
              <p className="text-[#22D3EE] font-mono text-xs mt-2 tracking-widest uppercase">
                System Status: Optimal | AI Engines Online
              </p>
              <button className="mt-4 px-6 py-2 bg-white/10 backdrop-blur-[2px] hover:bg-[#22D3EE]/20 border border-[#22D3EE]/40 rounded-full text-xs font-bold uppercase transition-all flex items-center gap-2 text-[#ECFDF5]">
                <LayoutGrid size={14} /> Generate Report
              </button>
            </div>

            {/* KPI CARDS - Minimum Blur */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { title: 'Total Revenue', value: '$342,890', trend: '+14.2%', icon: DollarSign, color: 'text-[#22D3EE]' },
                { title: 'Active Campaigns', value: '24', trend: '+3', icon: Activity, color: 'text-[#A5F3FC]' },
                { title: 'New Leads', value: '8,432', trend: '+22.4%', icon: Users, color: 'text-[#22D3EE]' },
                { title: 'System ROI', value: '4.8x', trend: '+0.4x', icon: TrendingUp, color: 'text-[#A5F3FC]' }
              ].map((kpi, i) => (
                <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 hover:border-[#22D3EE]/50 transition-all group">
                  <div className="flex justify-between items-start mb-4">
                    <kpi.icon size={20} className={`${kpi.color} opacity-70 group-hover:opacity-100 transition-opacity`} />
                    <span className={`text-xs font-bold ${kpi.color} bg-white/10 px-2 py-1 rounded-full border border-white/20`}>
                      {kpi.trend}
                    </span>
                  </div>
                  <h3 className="text-[#A5F3FC]/70 text-xs uppercase tracking-widest mb-1">{kpi.title}</h3>
                  <p className="text-3xl font-mono font-bold text-[#ECFDF5]">{kpi.value}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* ACTIVE OPERATIONS - Minimum Blur */}
              <div className="lg:col-span-2 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 flex flex-col">
                <h3 className="text-sm font-bold text-[#ECFDF5] flex items-center gap-2 mb-6 uppercase tracking-widest">
                  <Zap size={16} className="text-[#22D3EE]" /> Live AI Operations
                </h3>
                <div className="space-y-4 flex-1">
                  {[1, 2, 3, 4].map((op) => (
                    <div key={op} className="flex items-center justify-between p-4 bg-white/5 border border-white/15 rounded-xl hover:border-[#22D3EE]/40 transition-all cursor-pointer">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-full border border-[#22D3EE]/50 flex items-center justify-center bg-[#22D3EE]/10">
                          <Activity size={16} className="text-[#22D3EE] animate-pulse" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-[#ECFDF5]">Algorithm Optimization #{op}02</h4>
                          <p className="text-xs text-[#A5F3FC]/60 mt-1">Reallocating budget for target segment B.</p>
                        </div>
                      </div>
                      <ArrowUpRight size={16} className="text-[#A5F3FC]/40" />
                    </div>
                  ))}
                </div>
              </div>

              {/* QUICK DIAGNOSTICS - Minimum Blur */}
              <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 relative overflow-hidden">
                <div className="absolute -right-10 -top-10 w-40 h-40 bg-[#22D3EE]/5 rounded-full pointer-events-none border border-[#22D3EE]/20" />
                <h3 className="text-sm font-bold text-[#22D3EE] flex items-center gap-2 mb-6 uppercase tracking-widest">
                  System Diagnostics
                </h3>
                <div className="space-y-6 relative z-10">
                  <div>
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-[#A5F3FC]/60">Neural Network Load</span>
                      <span className="text-[#22D3EE]">42%</span>
                    </div>
                    <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-[#22D3EE] w-[42%] rounded-full" />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-[#A5F3FC]/60">Data Pipeline Sync</span>
                      <span className="text-[#A5F3FC]">98%</span>
                    </div>
                    <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-[#A5F3FC] w-[98%] rounded-full" />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-[#A5F3FC]/60">Threat/Anomaly Detection</span>
                      <span className="text-[#A5F3FC]">Clear</span>
                    </div>
                    <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-[#A5F3FC] w-full opacity-50 rounded-full" />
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