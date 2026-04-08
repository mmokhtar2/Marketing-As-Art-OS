'use client';

import React from 'react';
import { Sparkles, Send, Bot, User, Paperclip } from 'lucide-react';

export default function AIChat() {
  return (
    <div className="relative w-full h-full min-h-screen flex p-6 gap-6 overflow-hidden bg-black text-white">

      {/* 🖼️ BACKGROUND IMAGE (LAYER 1) */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-60"
        style={{ backgroundImage: "url('/assets/chat.jpg')" }}
      />

      {/* 🧠 YOUR DynamicBackground IS GLOBAL (LAYER 2 - z-10) */}

      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-20 flex w-full h-full gap-6 transform scale-[0.85] origin-top">

        {/* SIDEBAR - Fully Transparent, No Blur */}
        <div className="w-80 bg-transparent border border-white/10 rounded-[2rem] flex flex-col p-4 shadow-[0_0_30px_rgba(0,0,0,0.2)]">
          <div className="p-4 border-b border-white/10">
            <h2 className="text-sm font-black uppercase tracking-widest flex items-center gap-2">
              <Bot size={16} className="text-emerald-400"/> AI Nexus
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-2">
            {['Campaign Strategy Rev B', 'Competitor Keyword Scrape', 'Budget Reallocation Logic', 'Creative A/B Analysis'].map((thread, i) => (
              <div
                key={i}
                className="p-3 rounded-xl hover:bg-white/5 cursor-pointer border border-transparent hover:border-white/10 transition-all text-xs font-mono text-white/70"
              >
                # {thread}
              </div>
            ))}
          </div>
        </div>

        {/* CHAT AREA - Fully Transparent, No Blur */}
        <div className="flex-1 flex flex-col bg-transparent border border-white/10 rounded-[2rem] overflow-hidden shadow-[0_0_40px_rgba(0,0,0,0.3)]">
          
          {/* Header */}
          <div className="h-16 border-b border-white/10 flex items-center px-6">
            <h3 className="text-xs font-bold uppercase tracking-widest text-white/80">
              Active Thread: Campaign Strategy Rev B
            </h3>
          </div>

          {/* Messages */}
          <div className="flex-1 p-8 overflow-y-auto space-y-8">
            
            <div className="flex gap-4 max-w-3xl">
              <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0 border border-white/20">
                <User size={14} />
              </div>
              <div className="pt-1">
                <p className="text-sm text-white/90 leading-relaxed">
                  Run a simulation on what happens if we shift 20% of the Instagram budget to TikTok for the upcoming Q3 launch.
                </p>
              </div>
            </div>

            <div className="flex gap-4 max-w-3xl">
              <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center shrink-0 border border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)]">
                <Sparkles size={14} className="text-emerald-400"/>
              </div>
              <div className="pt-1">
                <p className="text-sm text-white/90 leading-relaxed mb-4">
                  Simulation complete. Based on current audience engagement models, shifting 20% ($12,000) to TikTok will yield the following projected changes:
                </p>

                <div className="bg-black/40 border border-white/10 rounded-xl p-4 font-mono text-xs text-white/70 space-y-2">
                  <div className="flex justify-between border-b border-white/5 pb-2">
                    <span>Projected Reach (TikTok)</span>
                    <span className="text-emerald-400">+ 450,000</span>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-2">
                    <span>Projected CPA</span>
                    <span className="text-emerald-400">Drops from $14.20 to $11.80</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Risk Factor</span>
                    <span className="text-amber-400">Moderate (Creative format shift required)</span>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Input Area */}
          <div className="p-6 border-t border-white/10">
            <div className="flex items-center gap-4 bg-black/40 border border-white/20 rounded-full p-2 pl-6 focus-within:border-emerald-500/50 transition-colors shadow-[0_0_20px_rgba(0,0,0,0.5)]">
              
              <input 
                type="text" 
                placeholder="Command the AI..." 
                className="flex-1 bg-transparent border-none outline-none text-sm text-white placeholder:text-white/30 font-mono"
              />

              <button className="p-2 text-white/50 hover:text-white transition-colors">
                <Paperclip size={18} />
              </button>

              <button className="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center text-black hover:scale-105 transition-transform shadow-[0_0_15px_rgba(16,185,129,0.4)]">
                <Send size={16} className="ml-1" />
              </button>

            </div>
          </div>

        </div>

      </div>
    </div>
  );
}