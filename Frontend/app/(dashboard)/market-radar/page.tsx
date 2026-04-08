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
  Filter
} from 'lucide-react';

export default function MarketRadarPage() {
  return (
    <>
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) */}
      <div 
        className="fixed inset-0 z-[-1] bg-cover bg-center bg-no-repeat opacity-60 grayscale-[0.3]"
        style={{ backgroundImage: `url('/assets/market radar.jpg')` }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="p-8 max-w-[1400px] mx-auto space-y-8 transform scale-[0.85] origin-top">
        
        {/* HEADER SECTION */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-white/10">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-2 h-2 bg-orange-500 rounded-full animate-pulse shadow-[0_0_8px_#f59e0b]"></div>
              <span className="text-[10px] uppercase tracking-[0.4em] text-orange-500 font-bold">Live Intelligence</span>
            </div>
            <h1 className="text-3xl font-black tracking-[0.3em] text-white uppercase">
              Market Radar
            </h1>
          </div>

          <div className="flex items-center gap-4">
             <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                <input 
                  type="text" 
                  placeholder="SCAN SECTOR..." 
                  className="bg-transparent border border-white/20 rounded-lg pl-10 pr-4 py-2 text-[10px] tracking-widest text-white focus:outline-none focus:border-orange-500/50 transition-all w-64 shadow-[0_0_20px_rgba(0,0,0,0.3)]"
                />
             </div>
             <button className="p-2 bg-transparent border border-white/20 rounded-lg hover:bg-white/10 transition-all">
                <Filter className="w-4 h-4 text-gray-400" />
             </button>
          </div>
        </div>

        {/* RADAR GRIDS */}
        <div className="grid grid-cols-12 gap-6">
          
          {/* LEFT: PRIMARY SCANNER - Fully Transparent */}
          <div className="col-span-12 lg:col-span-8 space-y-6">
            
            {/* LARGE TACTICAL RADAR CARD */}
            <div className="p-1 rounded-xl border border-orange-500/30 bg-transparent relative overflow-hidden h-[450px]">
               {/* Radar Animation Overlay */}
               <div className="absolute inset-0 flex items-center justify-center opacity-30 pointer-events-none">
                  <div className="w-[400px] h-[400px] border border-orange-500/40 rounded-full animate-[ping_4s_linear_infinite]"></div>
                  <div className="w-[250px] h-[250px] border border-orange-500/20 rounded-full"></div>
                  <div className="absolute w-full h-[1px] bg-orange-500/50 animate-[spin_10s_linear_infinite] origin-center"></div>
               </div>

               <div className="relative z-10 p-6 h-full flex flex-col">
                  <div className="flex justify-between items-start">
                    <h3 className="text-gray-400 text-[10px] uppercase tracking-widest font-bold">Competitor Proximity Matrix</h3>
                    <Layers className="w-4 h-4 text-orange-500/50" />
                  </div>
                  
                  <div className="flex-grow flex items-center justify-center">
                    <div className="text-center space-y-4">
                        <Radar className="w-16 h-16 text-orange-500/20 mx-auto mb-2" />
                        <p className="text-[10px] text-gray-500 tracking-[0.2em] uppercase">Initializing Neural Scan...</p>
                        <div className="flex gap-2 justify-center">
                            <span className="px-2 py-1 border border-green-500/30 bg-green-500/5 text-green-500 text-[9px] rounded font-bold">UAE Fashion: High</span>
                            <span className="px-2 py-1 border border-blue-500/30 bg-blue-500/5 text-blue-500 text-[9px] rounded font-bold">KSA Tech: Emerging</span>
                        </div>
                    </div>
                  </div>
               </div>
            </div>

            {/* LOWER STATS GRID */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                { label: 'Market Sentiment', value: '88.4%', trend: 'up', color: 'text-green-400' },
                { label: 'Neural Alpha', value: '2.4x', trend: 'up', color: 'text-orange-400' },
                { label: 'Volatility', value: 'LOW', trend: 'down', color: 'text-blue-400' }
              ].map((stat, i) => (
                <div key={i} className="p-4 rounded-xl border border-white/10 bg-transparent hover:border-white/20 transition-all">
                  <p className="text-[9px] text-gray-500 uppercase tracking-widest font-bold mb-2">{stat.label}</p>
                  <div className="flex items-end justify-between">
                    <span className={`text-2xl font-black ${stat.color}`}>{stat.value}</span>
                    {stat.trend === 'up' ? <ArrowUpRight className="w-4 h-4 text-green-500 mb-1" /> : <ArrowDownRight className="w-4 h-4 text-blue-500 mb-1" />}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT: REAL-TIME FEEDS */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            
            {/* SIGNAL FEED - Fully Transparent */}
            <div className="rounded-xl border border-white/10 bg-transparent overflow-hidden flex flex-col h-full">
              <div className="p-5 border-b border-white/10 bg-white/5">
                <h3 className="text-white text-[10px] uppercase tracking-[0.2em] font-black flex items-center gap-2">
                  <Zap className="w-4 h-4 text-orange-500" /> Neural Signals
                </h3>
              </div>
              
              <div className="flex-grow overflow-y-auto p-4 space-y-4 max-h-[600px] scrollbar-hide">
                {[1, 2, 3, 4, 5].map((_, i) => (
                  <div key={i} className="group p-3 border border-white/5 rounded-lg hover:border-orange-500/40 hover:bg-white/5 transition-all cursor-pointer">
                    <div className="flex justify-between items-start mb-1">
                      <span className="text-[9px] text-orange-400 font-bold uppercase tracking-tighter">Competitor Pivot</span>
                      <span className="text-[8px] text-gray-600 font-mono">04:1{i} AM</span>
                    </div>
                    <p className="text-[11px] text-gray-300 leading-relaxed mb-2">
                      New AI-driven personalization detected in <strong>Retail Sector B</strong>. Correlation with MAA Roadmap: 82%.
                    </p>
                    <div className="flex items-center gap-3">
                      <div className="flex -space-x-2">
                        <div className="w-4 h-4 rounded-full bg-blue-500 border border-black"></div>
                        <div className="w-4 h-4 rounded-full bg-orange-500 border border-black"></div>
                      </div>
                      <span className="text-[9px] text-gray-500 uppercase font-bold">Impact: Moderate</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-4 border-t border-white/10">
                 <button className="w-full py-3 bg-transparent border border-orange-500/30 rounded text-[10px] text-orange-500 font-black uppercase tracking-[.2em] hover:bg-orange-500/10 transition-all">
                    Export Intelligence
                 </button>
              </div>
            </div>

          </div>

        </div>
      </div>
    </>
  );
}