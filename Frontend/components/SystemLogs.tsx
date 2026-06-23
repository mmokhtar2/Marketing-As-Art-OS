'use client';

import React from "react";

export default function SystemLogs() {
  return (
    <div className="fixed right-6 top-24 bottom-24 z-50 w-80 pointer-events-auto">
      <div className="h-full bg-black/30 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex justify-between items-center bg-white/5">
          <span className="text-[10px] uppercase tracking-[0.3em] text-emerald-400 font-bold">Neural Mission Logs</span>
          <div className="flex gap-1">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/30" />
          </div>
        </div>

        {/* Log Feed Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 font-mono text-[11px] text-white/60 custom-scrollbar">
          {/* Feed items would render here */}
        </div>

        {/* Visual Decoration */}
        <div 
          className="absolute inset-0 opacity-[0.02] pointer-events-none"
          style={{ 
            backgroundImage: 'radial-gradient(circle, #34d399 1px, transparent 1px)',
            backgroundSize: '24px 24px' 
          }}
        />
      </div>
    </div>
  );
}