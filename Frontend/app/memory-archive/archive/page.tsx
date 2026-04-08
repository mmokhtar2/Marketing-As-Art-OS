'use client';

import React from 'react';
import { Database, Search, Filter, FolderArchive, Calendar } from 'lucide-react';

export default function NeuralArchive() {
  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 overflow-hidden bg-black text-white">
      {/* BACKGROUND */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-30"
        style={{ backgroundImage: "url('/assets/archive.jpg')" }}
      />
      
      <div className="relative z-10 w-full max-w-[1600px] mx-auto flex flex-col h-full gap-6">
        
        <div className="flex flex-col md:flex-row justify-between items-center border-b border-white/10 pb-6 gap-4">
          <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3">
            <Database className="text-cyan-400"/> Neural Memory Vault
          </h1>
          
          <div className="flex gap-4 w-full md:w-auto">
            <div className="flex items-center gap-2 bg-black/50 border border-white/20 rounded-full px-4 py-2 flex-1 md:w-64">
              <Search size={16} className="text-white/40" />
              <input type="text" placeholder="Search historical data..." className="bg-transparent border-none outline-none text-xs text-white placeholder:text-white/30 w-full font-mono" />
            </div>
            <button className="p-2 border border-white/20 rounded-full bg-black/50 hover:bg-white/10 transition-colors">
              <Filter size={16} className="text-white/70" />
            </button>
          </div>
        </div>

        {/* Storage Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            { title: 'Q1 Launch Campaign', date: 'Mar 2024', type: 'Full Campaign', roas: '4.2x' },
            { title: 'Brand Persona V1', date: 'Jan 2024', type: 'DNA File', roas: 'N/A' },
            { title: 'Holiday Ad Variants', date: 'Nov 2023', type: 'Creative Assets', roas: '5.8x' },
            { title: 'Competitor Scraping', date: 'Oct 2023', type: 'Raw Intel', roas: 'N/A' },
            { title: 'Summer Sale Push', date: 'Jun 2023', type: 'Full Campaign', roas: '3.1x' },
            { title: 'A/B Test Results - Landing Page', date: 'Apr 2023', type: 'Analytics', roas: 'N/A' },
          ].map((item, i) => (
            <div key={i} className="bg-white/[0.02] backdrop-blur-2xl border border-white/10 hover:border-cyan-500/50 rounded-2xl p-5 cursor-pointer transition-all group hover:bg-white/[0.05] flex flex-col justify-between h-40">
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
                <div className="text-xs font-mono font-bold text-cyan-400 text-right">
                  Recorded ROAS: {item.roas}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}