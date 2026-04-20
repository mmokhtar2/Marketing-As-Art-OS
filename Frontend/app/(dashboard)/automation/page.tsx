'use client';

import React from 'react';
import { Cpu, Zap, Play, Pause, Settings2, Shield, RefreshCcw, Menu } from 'lucide-react';

export default function AutomationEngine() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Electric-Blue', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/22.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      {/* Centered Content with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-[#F8FAFC] flex items-center gap-4">
                <Cpu className="text-[#00D1FF]" size={36}/> Autonomous Layer
              </h1>
              <div className="flex gap-4 mt-3">
                <div className="flex items-center gap-2 bg-[#00D1FF]/20 border border-[#00D1FF]/30 px-4 py-2 rounded-full">
                  <div className="w-2 h-2 rounded-full bg-[#00D1FF] animate-pulse" />
                  <span className="text-[10px] font-black text-[#00D1FF] uppercase tracking-widest">Master Engine Online</span>
                </div>
              </div>
            </div>

            {/* Automation Cards Grid - Minimum Blur */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                { name: 'Ad-Spend Optimization', desc: 'Real-time bid adjustment across all active platforms.', status: 'Active', tasks: '1,242 today' },
                { name: 'Creative Multi-V', desc: 'AI-driven variant testing and creative selection.', status: 'Active', tasks: '84 tests' },
                { name: 'Funnel Healing', desc: 'Automatic email triggers for identified checkout leaks.', status: 'Standby', tasks: '0 active' },
                { name: 'Competitor Scraping', desc: '24/7 monitoring of competitor pricing and ads.', status: 'Active', tasks: 'Scan: 4m ago' },
                { name: 'Content Distribution', desc: 'Autonomous posting based on peak engagement times.', status: 'Active', tasks: 'Next: 18:00' },
                { name: 'Sentiment Shield', desc: 'Auto-moderation and alert system for brand health.', status: 'Active', tasks: 'Monitoring' }
              ].map((bot, i) => (
                <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 hover:bg-white/15 transition-all group">
                  <div className="flex justify-between items-start mb-5">
                    <div className={`p-2.5 rounded-xl ${bot.status === 'Active' ? 'bg-[#00D1FF]/20 text-[#00D1FF]' : 'bg-white/10 text-white/30'}`}>
                      <Zap size={18} />
                    </div>
                    <div className="flex gap-2">
                      <button className="p-1.5 bg-white/10 rounded-lg hover:bg-white/20"><Pause size={12}/></button>
                      <button className="p-1.5 bg-white/10 rounded-lg hover:bg-white/20"><Settings2 size={12}/></button>
                    </div>
                  </div>
                  <h3 className="text-sm font-black uppercase text-[#F8FAFC] mb-1 tracking-wide">{bot.name}</h3>
                  <p className="text-xs text-[#E0F7FA]/70 leading-relaxed mb-5">{bot.desc}</p>
                  <div className="flex justify-between items-center border-t border-white/15 pt-4">
                    <span className="text-[10px] font-mono text-[#00D1FF] uppercase">{bot.status}</span>
                    <span className="text-[10px] font-mono text-[#E0F7FA]/50 uppercase">{bot.tasks}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}