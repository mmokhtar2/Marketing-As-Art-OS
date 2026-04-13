'use client';

import React from 'react';
import { Terminal, Activity, AlertTriangle, CheckCircle, Info, Menu } from 'lucide-react';

export default function SystemLogs() {
  
  const logs = [
    { time: '14:02:45', level: 'INFO', msg: 'System initialized. Connecting to Meta Graph API.', icon: Info, color: 'text-[#00D1FF]' },
    { time: '14:03:12', level: 'SUCCESS', msg: 'Data ingested: 14,200 new audience data points.', icon: CheckCircle, color: 'text-[#00D1FF]' },
    { time: '14:05:00', level: 'WARN', msg: 'Ad Set #402 frequency cap approaching limit (3.8).', icon: AlertTriangle, color: 'text-[#00D1FF]' },
    { time: '14:08:22', level: 'ACTION', msg: 'AI Optimization: Halting Ad Set #402, shifting budget to Ad Set #405.', icon: Activity, color: 'text-[#00D1FF]' },
    { time: '14:15:00', level: 'INFO', msg: 'Generating scheduled daily intelligence report.', icon: Info, color: 'text-[#00D1FF]' },
    { time: '14:15:30', level: 'SUCCESS', msg: 'Report generated and archived to Neural Vault.', icon: CheckCircle, color: 'text-[#00D1FF]' },
  ];

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Flow-State', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/34.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1200px] mx-auto h-full gap-6 px-8 pt-20 pb-8">
          
          {/* HEADER SECTION - Centered Title */}
          <div className="flex-shrink-0 flex flex-col items-center border-b border-white/20 pb-4">
            <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3 text-[#F1F5F9]">
              <Terminal className="text-[#00D1FF] animate-pulse"/> Mission Logs
            </h1>
            <div className="flex gap-3 text-xs font-mono text-[#E0F7FA]/60 mt-2">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#00D1FF] animate-ping"></span> 
                Live Aggregator
              </span>
            </div>
          </div>

          {/* TERMINAL WINDOW - Minimum Blur */}
          <div className="flex-1 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl flex flex-col overflow-hidden">
            
            {/* Terminal Bar */}
            <div className="h-8 bg-white/10 border-b border-white/20 flex items-center px-4 gap-2 flex-shrink-0">
              <div className="w-3 h-3 rounded-full border border-[#00D1FF]/50" />
              <div className="w-3 h-3 rounded-full border border-[#00D1FF]/50" />
              <div className="w-3 h-3 rounded-full border border-[#00D1FF]/50" />
              <span className="text-[10px] font-mono text-[#E0F7FA]/50 ml-4 uppercase tracking-widest">
                Operator Console // OS-v3.1 // Verified Access
              </span>
            </div>

            {/* Log Stream - Internal Scrolling only */}
            <div className="flex-1 p-6 overflow-y-auto space-y-1 font-mono text-xs">
              {logs.map((log, i) => (
                <div key={i} className="flex gap-4 py-2 border-b border-white/10 hover:bg-white/10 transition-colors rounded px-2 group">
                  <span className="text-[#E0F7FA]/50 shrink-0 w-20">[{log.time}]</span>
                  <span className={`${log.color} w-20 shrink-0 font-black tracking-tighter transition-transform group-hover:translate-x-1`}>
                    [{log.level}]
                  </span>
                  <span className="text-[#E0F7FA]/80 flex-1 leading-relaxed">{log.msg}</span>
                </div>
              ))}
              
              {/* Blinking Cursor / Interactive Node */}
              <div className="flex gap-4 py-2 px-2 mt-4 opacity-50">
                <span className="text-[#E0F7FA]/50 shrink-0 w-20">
                  [{new Date().toLocaleTimeString('en-US', { hour12: false })}]
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[#00D1FF]">{">"}</span>
                  <div className="w-2 h-4 bg-[#00D1FF]/50 animate-pulse" />
                </div>
              </div>
            </div>
          </div>

          {/* FOOTER */}
          <div className="flex-shrink-0 text-center opacity-40 pb-2">
            <p className="text-[8px] font-mono tracking-[1.2em] uppercase italic text-[#F1F5F9]">
              Continuous Integration // Intelligence Log Node 01
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}