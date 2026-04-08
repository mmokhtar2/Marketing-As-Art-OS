'use client';

import React from 'react';
import { Compass, Target, Brain, Rocket, Activity, Database, Settings, MessageSquare } from 'lucide-react';

export default function NavigationHub() {
  const routes = [
    { name: 'War Room', icon: Target, desc: 'Primary Real-time Tactical UI', path: '/war-room', color: 'emerald' },
    { name: 'Intelligence', icon: Brain, desc: 'AI-Driven Market Insights', path: '/intelligence', color: 'purple' },
    { name: 'Execution', icon: Rocket, desc: 'Active Ad Sets & Campaigns', path: '/campaigns', color: 'amber' },
    { name: 'Analysis', icon: Activity, desc: 'Performance Metric Grid', path: '/analysis', color: 'blue' },
    { name: 'Comms Link', icon: MessageSquare, desc: 'Real-time AI Intel Chat', path: '/chat', color: 'pink' },
    { name: 'Memory Bank', icon: Database, desc: 'Root Deep Storage & Archives', path: '/archive', color: 'cyan' },
  ];

  return (
    <div className="relative w-full h-full min-h-screen flex flex-col items-center justify-center p-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND IMAGE (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-60"
        style={{ backgroundImage: "url('/assets/navigation.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 w-full max-w-[1200px] transform scale-[0.85] origin-center">
        
        {/* HEADER */}
        <div className="text-center mb-16">
          <Compass size={48} className="text-white/20 mx-auto mb-6" />
          <h1 className="text-5xl font-black tracking-[0.3em] uppercase italic text-transparent bg-clip-text bg-gradient-to-r from-white via-white/80 to-white/40">
            Navigation Hub
          </h1>
          <p className="text-white/40 font-mono text-sm mt-4 tracking-widest uppercase">Select Operating Sub-System</p>
        </div>

        {/* NAVIGATION GRID - Fully Transparent Cards, No Blur */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {routes.map((route, i) => (
            <div 
              key={i} 
              className="group relative bg-transparent border border-white/10 rounded-3xl p-8 hover:bg-white/5 hover:border-white/30 transition-all cursor-pointer overflow-hidden shadow-[0_0_30px_rgba(0,0,0,0.2)]"
            >
              {/* Radial Glow - kept but blur adjusted for clarity */}
              <div className={`absolute top-0 right-0 w-32 h-32 bg-${route.color}-500/5 blur-[40px] rounded-full group-hover:bg-${route.color}-500/10 transition-colors`} />
              
              <route.icon 
                size={32} 
                className={`text-${route.color}-400 mb-6 opacity-70 group-hover:opacity-100 group-hover:scale-110 transition-all`} 
              />
              
              <h2 className="text-xl font-black uppercase tracking-wider mb-2 text-white">
                {route.name}
              </h2>
              
              <p className="text-xs text-white/50 font-mono">
                {route.desc}
              </p>
              
              <div className="mt-8 flex items-center text-[10px] font-bold text-white/30 uppercase tracking-widest group-hover:text-white/70 transition-colors">
                Access System &rarr;
              </div>
            </div>
          ))}
        </div>

        {/* FOOTER BUTTON */}
        <div className="mt-16 flex justify-center">
          <button className="flex items-center gap-3 px-8 py-3 bg-transparent border border-white/10 rounded-full text-xs font-mono text-white/50 hover:text-white hover:border-white/30 transition-all">
            <Settings size={14} /> Root System Preferences
          </button>
        </div>
        
      </div>
    </div>
  );
}