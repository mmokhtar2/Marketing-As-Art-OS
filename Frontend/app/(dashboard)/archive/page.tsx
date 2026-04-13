'use client';

import React from 'react';
import { Database, Search, Filter, FolderArchive, Calendar, Menu } from 'lucide-react';

export default function NeuralArchive() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Vault-Slate', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/31.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#94A3B8]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar and top spacing */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="w-full max-w-[1600px] mx-auto flex flex-col h-full gap-6 px-8 pt-24 pb-8">
          
          {/* HEADER SECTION - Centered Title */}
          <div className="flex-shrink-0 flex flex-col items-center border-b border-white/20 pb-6 gap-4">
            <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3 text-[#E2E8F0]">
              <Database className="text-[#94A3B8] animate-pulse"/> Neural Memory Vault
            </h1>
            
            <div className="flex gap-4 w-full max-w-md">
              {/* Search Input */}
              <div className="flex items-center gap-2 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-full px-4 py-2 flex-1">
                <Search size={16} className="text-[#94A3B8]/60" />
                <input 
                  type="text" 
                  placeholder="Search historical data..." 
                  className="bg-transparent border-none outline-none text-xs text-[#E2E8F0] placeholder:text-[#CBD5E1]/40 w-full font-mono" 
                />
              </div>
              <button className="p-2 border border-white/20 rounded-full bg-white/10 backdrop-blur-[2px] hover:bg-white/20 transition-colors">
                <Filter size={16} className="text-[#94A3B8]" />
              </button>
            </div>
          </div>

          {/* STORAGE GRID - Minimum Blur, starts lower */}
          <div className="flex-1 overflow-y-auto pr-2 mt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 pb-8">
              {[
                { title: 'Q1 Launch Campaign', date: 'Mar 2024', type: 'Full Campaign', roas: '4.2x' },
                { title: 'Brand Persona V1', date: 'Jan 2024', type: 'DNA File', roas: 'N/A' },
                { title: 'Holiday Ad Variants', date: 'Nov 2023', type: 'Creative Assets', roas: '5.8x' },
                { title: 'Competitor Scraping', date: 'Oct 2023', type: 'Raw Intel', roas: 'N/A' },
                { title: 'Summer Sale Push', date: 'Jun 2023', type: 'Full Campaign', roas: '3.1x' },
                { title: 'A/B Test Results - Landing Page', date: 'Apr 2023', type: 'Analytics', roas: 'N/A' },
                { title: 'Black Friday Analysis', date: 'Dec 2023', type: 'Full Campaign', roas: '6.2x' },
                { title: 'User Persona V2', date: 'Feb 2024', type: 'DNA File', roas: 'N/A' },
              ].map((item, i) => (
                <div 
                  key={i} 
                  className="bg-white/10 backdrop-blur-[2px] border border-white/20 hover:border-[#94A3B8]/50 rounded-2xl p-5 cursor-pointer transition-all group hover:bg-white/15 flex flex-col justify-between h-40"
                >
                  <div>
                    <div className="flex justify-between items-start mb-2">
                      <FolderArchive size={20} className="text-[#94A3B8] opacity-60 group-hover:opacity-100 transition-opacity" />
                      <span className="text-[9px] font-mono border border-white/20 px-2 py-0.5 rounded uppercase text-[#CBD5E1]/60">{item.type}</span>
                    </div>
                    <h3 className="text-sm font-bold text-[#E2E8F0] truncate">{item.title}</h3>
                    <div className="flex items-center gap-1 text-[10px] text-[#CBD5E1]/50 mt-1 font-mono">
                      <Calendar size={10}/> {item.date}
                    </div>
                  </div>
                  {item.roas !== 'N/A' && (
                    <div className="text-xs font-mono font-bold text-[#94A3B8] text-right group-hover:scale-105 transition-transform">
                      Recorded ROAS: {item.roas}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* FOOTER */}
          <div className="flex-shrink-0 text-center opacity-40 pb-2">
              <p className="text-[8px] font-mono tracking-[1.5em] uppercase italic text-[#E2E8F0]">
                  Archive Node 7 // Secured Memory Cluster
              </p>
          </div>
        </div>
      </div>
    </div>
  );
}