'use client';

import { EmptyState } from '@/components/maa/FigureNote';
import React from 'react';
import { 
  Radar, 
  TrendingUp, 
  Globe, 
  Target, 
  Zap, 
  ArrowUpRight, 
  ArrowDownRight, 
  Layers,
  Search,
  Filter,
  Menu
} from 'lucide-react';

// Truthfulness fix (2026-08-16): this page previously displayed a pulsing
// "Live Intelligence" badge over entirely fabricated content — fake market
// sentiment (88.4%), fake "Neural Alpha" (2.4x), and five fabricated
// "Competitor Pivot" signal-feed entries with fake timestamps (04:1{i} AM)
// and a fabricated "Correlation with MAA Roadmap: 82%" score. None of this
// came from any query. No market-radar backend endpoint exists — real
// market signals are served by POST /api/intelligence/latest, consumed by
// /intelligence, not by this page.
const MARKET_RADAR_CONNECTED = false;

export default function MarketRadarPage() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Sky-Horizon', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/6.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#38BDF8]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-[1400px] w-full mx-auto space-y-8 pt-20">
            
            {/* HEADER SECTION - Centered Title */}
            <div className="flex flex-col items-center gap-6 pb-6 border-b border-white/20">
              <div className="text-center">
                <div className="flex items-center justify-center gap-3 mb-2">
                  <div className={`w-2 h-2 rounded-full ${MARKET_RADAR_CONNECTED ? 'bg-[#38BDF8] animate-pulse shadow-[0_0_8px_#38BDF8]' : 'bg-white/20'}`}></div>
                  <span className="text-[10px] uppercase tracking-[0.4em] text-[#38BDF8] font-bold">
                    {MARKET_RADAR_CONNECTED ? 'Live Intelligence' : 'Connect your data'}
                  </span>
                </div>
                <h1 className="text-3xl font-black tracking-[0.3em] text-[#FFFFFF] uppercase">
                  Market Radar
                </h1>
              </div>

              <div className="flex items-center gap-4">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#E0F2FE]/50" />
                  <input 
                    type="text" 
                    id="market-radar-scan"
                    aria-label="Scan sector"
                    placeholder="SCAN SECTOR..." 
                    className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-lg pl-10 pr-4 py-2 text-[10px] tracking-widest text-[#FFFFFF] focus:outline-none focus:border-[#38BDF8]/50 transition-all w-64"
                  />
                </div>
                <button className="p-2 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-lg hover:bg-white/20 transition-all">
                  <Filter className="w-4 h-4 text-[#E0F2FE]/70" />
                </button>
              </div>
            </div>

            {/* RADAR GRIDS */}
            <div className="grid grid-cols-12 gap-6">
              
              {/* LEFT: PRIMARY SCANNER - Minimum Blur */}
              <div className="col-span-12 lg:col-span-8 space-y-6">
                
                {/* LARGE TACTICAL RADAR CARD */}
                <div className="p-1 rounded-xl border border-[#38BDF8]/30 bg-white/10 backdrop-blur-[2px] relative overflow-hidden h-[450px]">
                  {/* Radar Animation Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-30 pointer-events-none">
                    <div className="w-[400px] h-[400px] border border-[#38BDF8]/40 rounded-full animate-[ping_4s_linear_infinite]"></div>
                    <div className="w-[250px] h-[250px] border border-[#38BDF8]/20 rounded-full"></div>
                    <div className="absolute w-full h-[1px] bg-[#38BDF8]/50 animate-[spin_10s_linear_infinite] origin-center"></div>
                  </div>

                  <div className="relative z-10 p-6 h-full flex flex-col">
                    <div className="flex justify-between items-start">
                      <h3 className="text-[#E0F2FE]/70 text-[10px] uppercase tracking-widest font-bold">Competitor Proximity Matrix</h3>
                      <Layers className="w-4 h-4 text-[#38BDF8]/50" />
                    </div>
                    
                    <div className="flex-grow flex items-center justify-center">
                      <div className="text-center space-y-4">
                        <Radar className="w-16 h-16 text-[#38BDF8]/20 mx-auto mb-2" />
                        <p className="text-[10px] text-[#E0F2FE]/50 tracking-[0.2em] uppercase"><EmptyState message="Market signals live in Intelligence." href="/intelligence" action="Open Intelligence" /></p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* LOWER STATS GRID - Minimum Blur */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {[
                    { label: 'Market Sentiment' },
                    { label: 'Neural Alpha' },
                    { label: 'Volatility' }
                  ].map((stat, i) => (
                    <div key={i} className="p-4 rounded-xl border border-white/20 bg-white/10 backdrop-blur-[2px] hover:border-white/30 transition-all">
                      <p className="text-[9px] text-[#E0F2FE]/60 uppercase tracking-widest font-bold mb-2">{stat.label}</p>
                      <div className="flex items-end justify-between">
                        <span className="text-lg font-black text-white/30">Nothing here yet</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* RIGHT: REAL-TIME FEEDS - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 space-y-6">
                
                {/* SIGNAL FEED */}
                <div className="rounded-xl border border-white/20 bg-white/10 backdrop-blur-[2px] overflow-hidden flex flex-col h-full">
                  <div className="p-5 border-b border-white/20 bg-white/10">
                    <h3 className="text-[#FFFFFF] text-[10px] uppercase tracking-[0.2em] font-black flex items-center gap-2">
                      <Zap className="w-4 h-4 text-[#38BDF8]" /> Neural Signals
                    </h3>
                  </div>
                  
                  <div className="flex-grow overflow-y-auto p-4 space-y-4 max-h-[600px] flex items-center justify-center">
                    <p className="text-[10px] text-[#E0F2FE]/40 uppercase tracking-widest text-center">
                      <EmptyState message="Run an analysis to see market signals." href="/intelligence" action="Run an analysis" />
                    </p>
                  </div>

                  <div className="p-4 border-t border-white/20">
                    <button className="w-full py-3 bg-transparent border border-[#38BDF8]/40 rounded-lg text-[10px] text-[#38BDF8] font-black uppercase tracking-[.2em] hover:bg-[#38BDF8]/10 transition-all">
                      Export Intelligence
                    </button>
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