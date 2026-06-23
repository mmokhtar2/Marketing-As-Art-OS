'use client';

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
                  <div className="w-2 h-2 bg-[#38BDF8] rounded-full animate-pulse shadow-[0_0_8px_#38BDF8]"></div>
                  <span className="text-[10px] uppercase tracking-[0.4em] text-[#38BDF8] font-bold">Live Intelligence</span>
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
                        <p className="text-[10px] text-[#E0F2FE]/50 tracking-[0.2em] uppercase">Initializing Neural Scan...</p>
                        <div className="flex gap-2 justify-center">
                          <span className="px-2 py-1 border border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#38BDF8] text-[9px] rounded font-bold">UAE Fashion: High</span>
                          <span className="px-2 py-1 border border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#38BDF8] text-[9px] rounded font-bold">KSA Tech: Emerging</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* LOWER STATS GRID - Minimum Blur */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {[
                    { label: 'Market Sentiment', value: '88.4%', trend: 'up', color: 'text-[#38BDF8]' },
                    { label: 'Neural Alpha', value: '2.4x', trend: 'up', color: 'text-[#38BDF8]' },
                    { label: 'Volatility', value: 'LOW', trend: 'down', color: 'text-[#38BDF8]' }
                  ].map((stat, i) => (
                    <div key={i} className="p-4 rounded-xl border border-white/20 bg-white/10 backdrop-blur-[2px] hover:border-white/30 transition-all">
                      <p className="text-[9px] text-[#E0F2FE]/60 uppercase tracking-widest font-bold mb-2">{stat.label}</p>
                      <div className="flex items-end justify-between">
                        <span className={`text-2xl font-black ${stat.color}`}>{stat.value}</span>
                        {stat.trend === 'up' ? <ArrowUpRight className="w-4 h-4 text-[#38BDF8] mb-1" /> : <ArrowDownRight className="w-4 h-4 text-[#38BDF8] mb-1" />}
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
                  
                  <div className="flex-grow overflow-y-auto p-4 space-y-4 max-h-[600px]">
                    {[1, 2, 3, 4, 5].map((_, i) => (
                      <div key={i} className="group p-3 border border-white/15 rounded-lg hover:border-[#38BDF8]/40 hover:bg-white/10 transition-all cursor-pointer">
                        <div className="flex justify-between items-start mb-1">
                          <span className="text-[9px] text-[#38BDF8] font-bold uppercase tracking-tighter">Competitor Pivot</span>
                          <span className="text-[8px] text-[#E0F2FE]/50 font-mono">04:1{i} AM</span>
                        </div>
                        <p className="text-[11px] text-[#E0F2FE]/80 leading-relaxed mb-2">
                          New AI-driven personalization detected in <strong className="text-[#FFFFFF]">Retail Sector B</strong>. Correlation with MAA Roadmap: 82%.
                        </p>
                        <div className="flex items-center gap-3">
                          <div className="flex -space-x-2">
                            <div className="w-4 h-4 rounded-full bg-[#38BDF8] border border-white/20"></div>
                            <div className="w-4 h-4 rounded-full bg-[#38BDF8] border border-white/20"></div>
                          </div>
                          <span className="text-[9px] text-[#E0F2FE]/60 uppercase font-bold">Impact: Moderate</span>
                        </div>
                      </div>
                    ))}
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