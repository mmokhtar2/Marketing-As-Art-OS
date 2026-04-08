'use client';

import React from 'react';
import { BarChart3, TrendingUp, BrainCircuit, Calendar, DollarSign, Activity } from 'lucide-react';

export default function GrowthForecast() {
  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      {/* BACKGROUND */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/forecast.jpg')" }}
      />
      
      <div className="relative z-10 flex flex-col w-full max-w-[1800px] mx-auto gap-8">
        <div className="flex justify-between items-center border-b border-white/10 pb-4">
          <h1 className="text-4xl font-black tracking-widest uppercase italic text-white flex items-center gap-4">
            <BrainCircuit className="text-amber-400" size={36}/> Growth Forecast
          </h1>
          <div className="flex gap-4">
            <button className="px-6 py-2 bg-amber-500 text-black font-black text-[10px] rounded-full uppercase italic hover:scale-105 transition-transform shadow-[0_0_20px_rgba(245,158,11,0.3)]">
              Recalibrate Engine
            </button>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-6">
          {/* Revenue Projection Engine */}
          <div className="col-span-12 lg:col-span-8 bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-3xl p-8">
            <h3 className="text-[11px] font-black text-white/50 uppercase tracking-[0.2em] mb-10 flex items-center gap-2"><DollarSign size={14}/> Projected Revenue Curve (2025-2027)</h3>
            <div className="h-[300px] w-full flex items-end justify-between gap-4 relative">
              <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:100%_40px]" />
              {[
                { year: '2024 (Actual)', val: 40, rev: '$480K' },
                { year: '2025 (Pred)', val: 65, rev: '$1.2M' },
                { year: '2026 (Pred)', val: 85, rev: '$2.8M' },
                { year: '2027 (Pred)', val: 100, rev: '$5.4M' }
              ].map((bar, i) => (
                <div key={i} className="flex-1 flex flex-col items-center group relative z-10">
                   <div className="text-[10px] font-mono text-amber-400 mb-2 opacity-0 group-hover:opacity-100 transition-opacity">{bar.rev}</div>
                   <div 
                    className="w-full bg-gradient-to-t from-amber-500/10 to-amber-500/50 border-t border-amber-500/50 rounded-t-lg transition-all duration-1000"
                    style={{ height: `${bar.val * 2.5}px` }} 
                   />
                   <div className="text-[10px] font-mono text-white/40 mt-4 uppercase tracking-widest">{bar.year}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Confidence & Variables */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            <div className="bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-3xl p-6">
              <h3 className="text-[11px] font-black text-emerald-400 uppercase tracking-widest mb-4">AI Confidence Score</h3>
              <div className="text-5xl font-black italic mb-2">94<span className="text-2xl text-white/20">%</span></div>
              <p className="text-[10px] text-white/40 font-mono leading-relaxed">Based on 14.2M historical data points and current market velocity.</p>
            </div>
            
            <div className="bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-3xl p-6">
              <h3 className="text-[11px] font-black text-white/50 uppercase tracking-widest mb-4">Dynamic Variables</h3>
              <div className="space-y-4">
                {['Ad Spend Velocity', 'Market Sentiment', 'Seasonal Volatility'].map((v, i) => (
                  <div key={i} className="flex justify-between items-center">
                    <span className="text-xs text-white/70">{v}</span>
                    <span className="text-[10px] font-mono text-amber-400 uppercase">Tracked</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}