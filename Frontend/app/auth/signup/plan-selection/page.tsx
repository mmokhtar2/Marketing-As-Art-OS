// app/(dashboard)/war-room/page.tsx

'use client';

import React, { useState, useEffect } from 'react';
import { Activity, Zap, AlertTriangle, Target, Play, Pause, RefreshCw } from 'lucide-react';

export default function WarRoomPage() {
  const [isMonitoring, setIsMonitoring] = useState(true);
  const [logs, setLogs] = useState<string[]>([
    "AI reallocated 18% budget to high-performing channels",
    "TikTok trend spike detected in your industry",
    "Competitor increased ad spend by 27% — counter-strategy ready",
  ]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (Math.random() > 0.65) {
        setLogs(prev => [
          `Live: Engagement +${Math.floor(Math.random() * 35) + 12}% across platforms`,
          ...prev.slice(0, 4)
        ]);
      }
    }, 4500);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-full p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-start mb-12">
          <div className="flex items-center gap-5">
            <div className="text-7xl">🧠</div>
            <div>
              <h1 className="text-6xl font-bold tracking-[-2px] text-white">WAR ROOM</h1>
              <p className="text-cyan-400 text-2xl font-medium tracking-wide">LIVE COMMAND CENTER</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className={`px-6 py-3 rounded-2xl flex items-center gap-3 border ${isMonitoring ? 'border-emerald-400 bg-emerald-500/10' : 'border-red-500 bg-red-500/10'}`}>
              <div className={`w-3 h-3 rounded-full ${isMonitoring ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
              <span className="font-mono text-sm uppercase tracking-widest">
                {isMonitoring ? 'LIVE MONITORING ACTIVE' : 'MONITORING PAUSED'}
              </span>
            </div>

            <button
              onClick={() => setIsMonitoring(!isMonitoring)}
              className="px-8 py-3 bg-white/10 hover:bg-white/20 border border-white/30 rounded-2xl flex items-center gap-3 transition-all"
            >
              {isMonitoring ? <Pause size={20} /> : <Play size={20} />}
              {isMonitoring ? 'Pause' : 'Resume'}
            </button>

            <button className="px-8 py-3 bg-gradient-to-r from-cyan-400 to-purple-500 text-black font-bold rounded-2xl flex items-center gap-3 hover:scale-105 transition-all">
              <RefreshCw size={20} />
              Refresh Systems
            </button>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-6">
          {/* Left KPIs */}
          <div className="col-span-12 lg:col-span-3 space-y-6">
            <div className="bg-white/5 backdrop-blur-3xl border border-white/20 rounded-3xl p-8">
              <p className="text-white/60 text-sm mb-1">SYSTEM HEALTH</p>
              <p className="text-7xl font-bold text-emerald-400">94%</p>
            </div>

            <div className="bg-white/5 backdrop-blur-3xl border border-white/20 rounded-3xl p-8">
              <p className="text-white/60 text-sm mb-1">LIVE ENGAGEMENT</p>
              <p className="text-6xl font-bold mt-2">4.2k <span className="text-emerald-400 text-2xl">↑51%</span></p>
              <p className="text-xs text-white/50 mt-2">This hour</p>
            </div>
          </div>

          {/* Center - Neural Visualization */}
          <div className="col-span-12 lg:col-span-6">
            <div className="relative h-[520px] bg-black/40 backdrop-blur-3xl border border-cyan-400/30 rounded-3xl flex items-center justify-center overflow-hidden">
              <div className="text-[280px] drop-shadow-[0_0_140px_#22d3ee] animate-pulse z-10">🧠</div>
              <div className="absolute inset-0 border border-cyan-400/30 rounded-full animate-[spin_28s_linear_infinite]" />
              <div className="absolute inset-16 border border-purple-400/20 rounded-full animate-[spin_45s_linear_infinite_reverse]" />
            </div>

            {/* AI Evolution Log */}
            <div className="mt-6 bg-black/70 backdrop-blur-xl border border-purple-500/30 rounded-3xl p-7">
              <div className="flex items-center gap-3 mb-5">
                <Zap className="text-purple-400" size={26} />
                <h3 className="text-lg font-semibold">AI EVOLUTION LOG — REAL-TIME</h3>
              </div>
              <div className="space-y-4 text-sm">
                {logs.map((log, i) => (
                  <div key={i} className="pl-5 border-l-2 border-purple-400 text-white/80">
                    → {log}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right - Opportunity Radar */}
          <div className="col-span-12 lg:col-span-3">
            <div className="bg-white/5 backdrop-blur-3xl border border-rose-400/30 rounded-3xl p-8 h-full">
              <div className="flex items-center gap-3 mb-6">
                <AlertTriangle className="text-rose-400" size={28} />
                <h3 className="font-semibold text-lg">OPPORTUNITY RADAR</h3>
              </div>

              <div className="space-y-5">
                <div className="p-6 bg-white/5 rounded-2xl border-l-4 border-emerald-400">
                  <p>TikTok engagement in your niche spiked +47% this week</p>
                  <p className="text-xs text-white/50 mt-3">2 minutes ago</p>
                </div>
                <div className="p-6 bg-white/5 rounded-2xl border-l-4 border-amber-400">
                  <p>Competitor launched new campaign — recommend immediate counter</p>
                  <p className="text-xs text-white/50 mt-3">17 minutes ago</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}