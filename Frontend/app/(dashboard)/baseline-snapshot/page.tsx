'use client';

import React from 'react';
import { Fingerprint, BarChart3, Target, History, RefreshCw, Menu } from 'lucide-react';

export default function BaselineSnapshot() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Minimalist AI', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/25.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#38BDF8]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar and top spacing */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1400px] mx-auto gap-8 px-8 pt-20 pb-8">
          
          {/* HEADER SECTION - Centered Title */}
          <div className="flex flex-col items-center border-b border-white/20 pb-6">
            <div className="text-center">
              <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center justify-center gap-4 text-[#FFFFFF]">
                <Fingerprint className="text-[#38BDF8]" size={36} /> Baseline Snapshot
              </h1>
              <p className="text-[10px] font-mono text-[#BAE6FD]/60 uppercase tracking-[0.5em] mt-2 italic">Neural Zero-Point Calibration</p>
            </div>
            <div className="mt-4">
              <button className="flex items-center gap-2 px-6 py-2 bg-transparent border border-white/30 rounded-full text-[10px] font-black uppercase tracking-widest text-[#FFFFFF] hover:bg-white hover:text-[#075985] transition-all group">
                <RefreshCw size={12} className="group-hover:rotate-180 transition-transform duration-500" /> Recalibrate
              </button>
            </div>
          </div>

          <div className="grid grid-cols-12 gap-8 mt-4">
            
            {/* Static Metrics at Day Zero - Minimum Blur Cards */}
            <div className="col-span-12 lg:col-span-8 grid grid-cols-2 gap-6">
              {[
                { label: 'Initial Market Authority', val: '14.2/100', trend: 'Static' },
                { label: 'Avg. Acquisition Cost', val: '$42.10', trend: 'Base' },
                { label: 'Funnel Leak Rate', val: '64%', trend: 'Critical' },
                { label: 'Organic Baseline', val: '1.2k/mo', trend: 'Neutral' },
              ].map((stat, i) => (
                <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-8 relative group overflow-hidden hover:border-[#38BDF8]/50 transition-all">
                  {/* Background Icon Detail */}
                  <div className="absolute top-0 right-0 p-6 opacity-[0.05] group-hover:opacity-[0.08] transition-opacity pointer-events-none">
                    <Target size={80} />
                  </div>
                  
                  <div className="text-[10px] font-black text-[#BAE6FD]/60 uppercase tracking-widest mb-2">{stat.label}</div>
                  <div className="text-4xl font-black italic text-[#FFFFFF] group-hover:text-[#38BDF8] transition-colors">{stat.val}</div>
                  
                  <div className="mt-4 inline-block px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[9px] font-mono uppercase text-[#BAE6FD]/50">
                    Ref: Start_Date_01
                  </div>
                </div>
              ))}
            </div>

            {/* DNA Archive Panel - Minimum Blur */}
            <div className="col-span-12 lg:col-span-4 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-[2.5rem] p-10 flex flex-col">
              <h3 className="text-xs font-black uppercase tracking-widest text-[#38BDF8] mb-8 flex items-center gap-2">
                <History size={16}/> Snapshot Logic
              </h3>
              
              <div className="space-y-6 flex-1">
                <p className="text-xs text-[#BAE6FD]/70 leading-relaxed italic border-l-2 border-[#38BDF8] pl-4">
                  "Growth metrics will be calculated relative to this timestamp. Any future delta in ROI is mapped directly back to this logic block."
                </p>
                
                <div className="space-y-4 pt-6">
                  <div className="flex justify-between text-[10px] font-mono border-b border-white/10 pb-2 uppercase tracking-widest text-[#BAE6FD]/50">
                    <span>Data Integrity</span>
                    <span className="text-[#38BDF8] font-bold">Verified</span>
                  </div>
                  <div className="flex justify-between text-[10px] font-mono border-b border-white/10 pb-2 uppercase tracking-widest text-[#BAE6FD]/50">
                    <span>API Sync Status</span>
                    <span className="text-[#38BDF8] font-bold">Locked</span>
                  </div>
                </div>
              </div>

              <button className="w-full mt-10 py-3 bg-[#38BDF8] text-[#075985] font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-[#BAE6FD] transition-colors">
                Lock Baseline Archive
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}