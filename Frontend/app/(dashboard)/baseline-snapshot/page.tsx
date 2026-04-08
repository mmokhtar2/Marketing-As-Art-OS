'use client';

import React from 'react';
import { Fingerprint, BarChart3, Target, History, RefreshCw } from 'lucide-react';

export default function BaselineSnapshot() {
  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale-[0.2]"
        style={{ backgroundImage: "url('/assets/admin1.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 flex flex-col w-full h-full max-w-[1400px] mx-auto gap-8 transform scale-[0.85] origin-top">
        
        {/* HEADER SECTION */}
        <div className="flex justify-between items-end border-b border-white/10 pb-6">
          <div>
            <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4">
              <Fingerprint className="text-blue-500" size={36} /> Baseline Snapshot
            </h1>
            <p className="text-[10px] font-mono text-white/40 uppercase tracking-[0.5em] mt-2 italic">Neural Zero-Point Calibration</p>
          </div>
          <button className="flex items-center gap-2 px-6 py-2 bg-transparent border border-white/20 rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-white hover:text-black transition-all group">
            <RefreshCw size={12} className="group-hover:rotate-180 transition-transform duration-500" /> Recalibrate
          </button>
        </div>

        <div className="grid grid-cols-12 gap-8">
          
          {/* Static Metrics at Day Zero - Fully Transparent Cards */}
          <div className="col-span-12 lg:col-span-8 grid grid-cols-2 gap-6">
            {[
              { label: 'Initial Market Authority', val: '14.2/100', trend: 'Static' },
              { label: 'Avg. Acquisition Cost', val: '$42.10', trend: 'Base' },
              { label: 'Funnel Leak Rate', val: '64%', trend: 'Critical' },
              { label: 'Organic Baseline', val: '1.2k/mo', trend: 'Neutral' },
            ].map((stat, i) => (
              <div key={i} className="bg-transparent border border-white/10 rounded-3xl p-8 relative group overflow-hidden hover:border-blue-500/30 transition-all shadow-[0_0_20px_rgba(0,0,0,0.3)]">
                {/* Background Icon Detail */}
                <div className="absolute top-0 right-0 p-6 opacity-[0.03] group-hover:opacity-10 transition-opacity pointer-events-none">
                  <Target size={80} />
                </div>
                
                <div className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2">{stat.label}</div>
                <div className="text-4xl font-black italic text-white group-hover:text-blue-400 transition-colors">{stat.val}</div>
                
                <div className="mt-4 inline-block px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[9px] font-mono uppercase text-white/40">
                  Ref: Start_Date_01
                </div>
              </div>
            ))}
          </div>

          {/* DNA Archive Panel - Fully Transparent */}
          <div className="col-span-12 lg:col-span-4 bg-transparent border border-white/10 rounded-[2.5rem] p-10 flex flex-col shadow-[0_0_30px_rgba(0,0,0,0.2)]">
            <h3 className="text-xs font-black uppercase tracking-widest text-blue-500 mb-8 flex items-center gap-2">
              <History size={16}/> Snapshot Logic
            </h3>
            
            <div className="space-y-6 flex-1">
              <p className="text-xs text-white/60 leading-relaxed italic border-l-2 border-blue-500 pl-4">
                "Growth metrics will be calculated relative to this timestamp. Any future delta in ROI is mapped directly back to this logic block."
              </p>
              
              <div className="space-y-4 pt-6">
                <div className="flex justify-between text-[10px] font-mono border-b border-white/5 pb-2 uppercase tracking-widest text-white/40">
                  <span>Data Integrity</span>
                  <span className="text-emerald-400 font-bold">Verified</span>
                </div>
                <div className="flex justify-between text-[10px] font-mono border-b border-white/5 pb-2 uppercase tracking-widest text-white/40">
                  <span>API Sync Status</span>
                  <span className="text-emerald-400 font-bold">Locked</span>
                </div>
              </div>
            </div>

            <button className="w-full mt-10 py-3 bg-blue-600 text-white font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-blue-500 transition-colors shadow-[0_0_20px_rgba(37,99,235,0.3)]">
              Lock Baseline Archive
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}