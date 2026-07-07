'use client';

import React from 'react';
import { Database, Search, Filter, FolderArchive, Calendar } from 'lucide-react';

export default function NeuralArchive() {
  return (
    /* 🔒 h-screen and overflow-hidden prevent scrolling. bg-transparent for full transparency. */
    <div className="relative w-full h-screen flex flex-col p-8 overflow-hidden text-white">
      
      {/* 🖼️ BACKGROUND LAYER */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/archive.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% and Centered */}
      <div className="relative z-10 w-full max-w-[1600px] mx-auto flex flex-col h-full gap-6 transform scale-[0.85] origin-top animate-in fade-in duration-1000 overflow-hidden">
        
        {/* HEADER SECTION - Fully Transparent */}
        <div className="flex-shrink-0 flex flex-col md:flex-row justify-between items-center border-b border-white/10 pb-6 gap-4">
          <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3">
            <Database className="text-cyan-400 animate-pulse"/> Neural Memory Vault
          </h1>
          
          <div className="flex gap-4 w-full md:w-auto">
            {/* Search Input - Transparent */}
            <div className="flex items-center gap-2 bg-transparent border border-white/20 rounded-full px-4 py-2 flex-1 md:w-64">
              <Search size={16} className="text-white/40" />
              <input 
                type="text" 
                placeholder="Search historical data..." 
                className="bg-transparent border-none outline-none text-xs text-white placeholder:text-white/30 w-full font-mono" 
              />
            </div>
            <button className="p-2 border border-white/20 rounded-full bg-transparent hover:bg-white/10 transition-colors">
              <Filter size={16} className="text-white/70" />
            </button>
          </div>
        </div>

        {/* STORAGE GRID - Internal scrolling only if items overflow the 85% view */}
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 pb-8">
            {[
              { title: 'Q1 Launch Campaign', date: 'Mar 2024', type: 'Full Campaign', roas: '4.2x' },
              { title: 'Brand Persona V1', date: 'Jan 2024', type: 'DNA File', roas: 'N/A' },
              { title: 'Holiday Ad Variants', date: 'Nov 2023', type: 'Creative Assets', roas: '5.8x' },
              { title: 'Competitor Scraping', date: 'Oct 2023', type: 'Raw Intel', roas: 'N/A' },
              { title: 'Summer Sale Push', date: 'Jun 2023', type: 'Full Campaign', roas: '3.1x' },
              { title: 'A/B Test Results - Landing Page', date: 'Apr 2023', type: 'Analytics', roas: 'N/A' },
            ].map((item, i) => (
              <div 
                key={i} 
                className="bg-transparent border border-white/10 hover:border-cyan-500/50 rounded-2xl p-5 cursor-pointer transition-all group hover:bg-white/[0.03] flex flex-col justify-between h-40 shadow-[0_0_30px_rgba(0,0,0,0.2)]"
              >
                <div>
                  <div className="flex justify-between items-start mb-2">
                    <FolderArchive size={20} className="text-cyan-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                    <span className="text-[9px] font-mono border border-white/10 px-2 py-0.5 rounded uppercase text-white/50">{item.type}</span>
                  </div>
                  <h3 className="text-sm font-bold text-white truncate">{item.title}</h3>
                  <div className="flex items-center gap-1 text-[10px] text-white/40 mt-1 font-mono">
                    <Calendar size={10}/> {item.date}
                  </div>
                </div>
                {item.roas !== 'N/A' && (
                  <div className="text-xs font-mono font-bold text-cyan-400 text-right group-hover:scale-105 transition-transform">
                    Recorded ROAS: {item.roas}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* FOOTER */}
        <div className="flex-shrink-0 text-center opacity-20 pb-2">
            <p className="text-[8px] font-mono tracking-[1.5em] uppercase italic">
                Archive Node 7 // Secured Memory Cluster
            </p>
        </div>

      </div>
    </div>
  );
}