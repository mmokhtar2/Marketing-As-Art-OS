'use client';

import React from 'react';
import { Cpu, Zap, Play, Pause, Settings2, Shield, RefreshCcw } from 'lucide-react';

export default function AutomationEngine() {
  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      {/* BACKGROUND */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/automation.jpg')" }}
      />
      
      <div className="relative z-10 flex flex-col w-full max-w-[1600px] mx-auto gap-8">
        <div className="flex justify-between items-center border-b border-white/10 pb-4">
          <h1 className="text-4xl font-black tracking-widest uppercase italic text-white flex items-center gap-4">
            <Cpu className="text-purple-400" size={36}/> Autonomous Layer
          </h1>
          <div className="flex gap-4">
            <div className="flex items-center gap-2 bg-purple-500/10 border border-purple-500/30 px-4 py-2 rounded-full">
              <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
              <span className="text-[10px] font-black text-purple-400 uppercase tracking-widest">Master Engine Online</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            { name: 'Ad-Spend Optimization', desc: 'Real-time bid adjustment across all active platforms.', status: 'Active', tasks: '1,242 today' },
            { name: 'Creative Multi-V', desc: 'AI-driven variant testing and creative selection.', status: 'Active', tasks: '84 tests' },
            { name: 'Funnel Healing', desc: 'Automatic email triggers for identified checkout leaks.', status: 'Standby', tasks: '0 active' },
            { name: 'Competitor Scraping', desc: '24/7 monitoring of competitor pricing and ads.', status: 'Active', tasks: 'Scan: 4m ago' },
            { name: 'Content Distribution', desc: 'Autonomous posting based on peak engagement times.', status: 'Active', tasks: 'Next: 18:00' },
            { name: 'Sentiment Shield', desc: 'Auto-moderation and alert system for brand health.', status: 'Active', tasks: 'Monitoring' }
          ].map((bot, i) => (
            <div key={i} className="bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-3xl p-8 hover:bg-white/[0.05] transition-all group">
              <div className="flex justify-between items-start mb-6">
                <div className={`p-3 rounded-2xl ${bot.status === 'Active' ? 'bg-purple-500/20 text-purple-400' : 'bg-white/5 text-white/20'}`}>
                  <Zap size={20} />
                </div>
                <div className="flex gap-2">
                   <button className="p-2 bg-white/5 rounded-lg hover:bg-white/10"><Pause size={14}/></button>
                   <button className="p-2 bg-white/5 rounded-lg hover:bg-white/10"><Settings2 size={14}/></button>
                </div>
              </div>
              <h3 className="text-sm font-black uppercase text-white mb-2 tracking-wide">{bot.name}</h3>
              <p className="text-xs text-white/40 leading-relaxed mb-6">{bot.desc}</p>
              <div className="flex justify-between items-center border-t border-white/5 pt-4">
                <span className="text-[10px] font-mono text-purple-400 uppercase">{bot.status}</span>
                <span className="text-[10px] font-mono text-white/30 uppercase">{bot.tasks}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}