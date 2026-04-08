'use client';

import React, { useState, useEffect } from 'react';
import { Terminal, Activity, AlertTriangle, CheckCircle, Info } from 'lucide-react';

export default function SystemLogs() {
  // 1. Fix Hydration: State to check if the component has mounted in the browser
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const logs = [
    { time: '14:02:45', level: 'INFO', msg: 'System initialized. Connecting to Meta Graph API.', icon: Info, color: 'text-blue-400' },
    { time: '14:03:12', level: 'SUCCESS', msg: 'Data ingested: 14,200 new audience data points.', icon: CheckCircle, color: 'text-emerald-400' },
    { time: '14:05:00', level: 'WARN', msg: 'Ad Set #402 frequency cap approaching limit (3.8).', icon: AlertTriangle, color: 'text-amber-400' },
    { time: '14:08:22', level: 'ACTION', msg: 'AI Optimization: Halting Ad Set #402, shifting budget to Ad Set #405.', icon: Activity, color: 'text-purple-400' },
    { time: '14:15:00', level: 'INFO', msg: 'Generating scheduled daily intelligence report.', icon: Info, color: 'text-blue-400' },
    { time: '14:15:30', level: 'SUCCESS', msg: 'Report generated and archived to Neural Vault.', icon: CheckCircle, color: 'text-emerald-400' },
  ];

  return (
    /* 🔒 h-screen ensures no scrolling. bg-transparent for full transparency. */
    <div className="relative w-full h-screen flex flex-col p-8 overflow-hidden text-white">
      
      {/* 🖼️ BACKGROUND LAYER */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/logs.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% and Locked to Viewport Height */}
      <div className="relative z-10 w-full max-w-[1200px] mx-auto flex flex-col h-full gap-6 transform scale-[0.85] origin-top animate-in fade-in duration-1000 overflow-hidden">
        
        {/* HEADER SECTION */}
        <div className="flex-shrink-0 flex justify-between items-center border-b border-white/10 pb-4">
          <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3">
            <Terminal className="text-white/60 animate-pulse"/> Mission Logs
          </h1>
          <div className="flex gap-3 text-xs font-mono text-white/50">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span> 
              Live Aggregator
            </span>
          </div>
        </div>

        {/* TERMINAL WINDOW - Fully Transparent, No Blur */}
        <div className="flex-1 bg-transparent border border-white/10 rounded-2xl flex flex-col overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.3)]">
          
          {/* Terminal Bar */}
          <div className="h-8 bg-white/5 border-b border-white/10 flex items-center px-4 gap-2 flex-shrink-0">
            <div className="w-3 h-3 rounded-full border border-rose-500/50" />
            <div className="w-3 h-3 rounded-full border border-amber-500/50" />
            <div className="w-3 h-3 rounded-full border border-emerald-500/50" />
            <span className="text-[10px] font-mono text-white/30 ml-4 uppercase tracking-widest">
              Operator Console // OS-v3.1
            </span>
          </div>

          {/* Log Stream */}
          <div className="flex-1 p-6 overflow-y-auto space-y-1 font-mono text-xs custom-scrollbar">
            {logs.map((log, i) => (
              <div key={i} className="flex gap-4 py-2 border-b border-white/5 hover:bg-white/[0.03] transition-colors rounded px-2 group">
                <span className="text-white/30 shrink-0 w-20">[{log.time}]</span>
                <span className={`${log.color} w-20 shrink-0 font-black tracking-tighter transition-transform group-hover:translate-x-1`}>
                  [{log.level}]
                </span>
                <span className="text-white/80 flex-1 leading-relaxed">{log.msg}</span>
              </div>
            ))}
            
            {/* 2. Fix Hydration: Only render the time block if mounted is true */}
            {mounted && (
              <div className="flex gap-4 py-2 px-2 mt-4 opacity-50">
                 <span className="text-white/30 shrink-0 w-20">
                   [{new Date().toLocaleTimeString('en-US', { hour12: false })}]
                 </span>
                 <div className="flex items-center gap-2">
                   <span className="text-emerald-400 font-bold">{">"}</span>
                   <div className="w-2 h-4 bg-white/50 animate-pulse" />
                 </div>
              </div>
            )}
          </div>
          
        </div>

        {/* FOOTER */}
        <div className="flex-shrink-0 text-center opacity-20 pb-2">
            <p className="text-[8px] font-mono tracking-[1.2em] uppercase italic">
                Continuous Integration // Intelligence Log Node 01
            </p>
        </div>

      </div>
    </div>
  );
}