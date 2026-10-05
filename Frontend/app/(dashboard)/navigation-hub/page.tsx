'use client';

import React from 'react';
import { Compass, Target, Brain, Rocket, Activity, Database, Settings, MessageSquare, Menu } from 'lucide-react';
import { RoadmapLabel } from '@/components/maa';

export default function NavigationHub() {
  const routes = [
    { name: 'War Room', icon: Target, desc: 'Primary Real-time Tactical UI', path: '/the-war-room', color: 'text-[#38BDF8]' },
    { name: 'Intelligence', icon: Brain, desc: 'AI-Driven Market Insights', path: '/intelligence', color: 'text-[#38BDF8]' },
    { name: 'Execution', icon: Rocket, desc: 'Active Ad Sets & Campaigns', path: '/campaigns', color: 'text-[#38BDF8]' },
    { name: 'Analysis', icon: Activity, desc: 'Performance Metric Grid', path: '/analysis', color: 'text-[#38BDF8]' },
    { name: 'Comms Link', icon: MessageSquare, desc: 'Real-time AI Intel Chat', path: '/chat', color: 'text-[#38BDF8]' },
    { name: 'Memory Bank', icon: Database, desc: 'Root Deep Storage & Archives', path: '/archive', color: 'text-[#38BDF8]' },
  ];

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Minimalist AI', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/23.jpg')",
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
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="w-full max-w-[1200px] transform px-8 pt-16 pb-8">
          
          {/* HEADER - Centered Title */}
          <div className="text-center mb-12">
            <Compass size={48} className="text-[#38BDF8]/40 mx-auto mb-4" />
            <RoadmapLabel feature="Whole screen" className="mb-3" />
            <h1 className="text-5xl font-black tracking-[0.3em] uppercase italic text-[#FFFFFF]">
              Navigation Hub
            </h1>
            <p className="text-[#BAE6FD]/60 font-mono text-sm mt-4 tracking-widest uppercase">Select Operating Sub-System</p>
          </div>

          {/* NAVIGATION GRID - Minimum Blur Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {routes.map((route, i) => (
              <div 
                key={i} 
                className="group relative bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 hover:bg-white/15 hover:border-[#38BDF8]/40 transition-all cursor-pointer overflow-hidden"
              >
                {/* Radial Glow */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#38BDF8]/5 blur-[40px] rounded-full group-hover:bg-[#38BDF8]/10 transition-colors" />
                
                <route.icon 
                  size={32} 
                  className={`${route.color} mb-5 opacity-70 group-hover:opacity-100 group-hover:scale-110 transition-all`} 
                />
                
                <h2 className="text-xl font-black uppercase tracking-wider mb-2 text-[#FFFFFF]">
                  {route.name}
                </h2>
                
                <p className="text-xs text-[#BAE6FD]/60 font-mono">
                  {route.desc}
                </p>
                
                <div className="mt-8 flex items-center text-[10px] font-bold text-[#BAE6FD]/40 uppercase tracking-widest group-hover:text-[#38BDF8] transition-colors">
                  Access System &rarr;
                </div>
              </div>
            ))}
          </div>

          {/* FOOTER BUTTON */}
          <div className="mt-12 flex justify-center">
            <button className="flex items-center gap-3 px-8 py-3 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-full text-xs font-mono text-[#BAE6FD]/70 hover:text-[#FFFFFF] hover:border-[#38BDF8]/50 transition-all">
              <Settings size={14} /> Root System Preferences
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}