'use client';

import React from 'react';
import { Sparkles, Send, Bot, User, Paperclip, Menu } from 'lucide-react';

export default function AIChat() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Night-Tactical', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/32.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#6366F1]" />
        </div>
      </div>

      {/* Centered Content with padding for sidebar */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex w-full max-w-[1600px] h-full gap-6 px-8 pt-20 pb-8">
          
          {/* SIDEBAR - Minimum Blur */}
          <div className="w-80 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl flex flex-col">
            <div className="p-4 border-b border-white/20">
              <h2 className="text-sm font-black uppercase tracking-widest flex items-center gap-2 text-[#F1F5F9]">
                <Bot size={16} className="text-[#6366F1]"/> AI Nexus
              </h2>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-2 px-3">
              {['Campaign Strategy Rev B', 'Competitor Keyword Scrape', 'Budget Reallocation Logic', 'Creative A/B Analysis'].map((thread, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl hover:bg-white/10 cursor-pointer border border-transparent hover:border-[#6366F1]/30 transition-all text-xs font-mono text-[#C7D2FE]/80 hover:text-[#F1F5F9]"
                >
                  # {thread}
                </div>
              ))}
            </div>
          </div>

          {/* CHAT AREA - Minimum Blur */}
          <div className="flex-1 flex flex-col bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl overflow-hidden">
            
            {/* Header */}
            <div className="h-14 border-b border-white/20 flex items-center px-6">
              <h3 className="text-xs font-bold uppercase tracking-widest text-[#C7D2FE]/80">
                Active Thread: Campaign Strategy Rev B
              </h3>
            </div>

            {/* Messages */}
            <div className="flex-1 p-6 overflow-y-auto space-y-6">
              <div className="flex gap-4 max-w-3xl">
                <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0 border border-white/20">
                  <User size={14} className="text-[#F1F5F9]" />
                </div>
                <div className="pt-1">
                  <p className="text-sm text-[#C7D2FE]/90 leading-relaxed">
                    Run a simulation on what happens if we shift 20% of the Instagram budget to TikTok for the upcoming Q3 launch.
                  </p>
                </div>
              </div>

              <div className="flex gap-4 max-w-3xl">
                <div className="w-8 h-8 rounded-full bg-[#6366F1]/20 flex items-center justify-center shrink-0 border border-[#6366F1]/40">
                  <Sparkles size={14} className="text-[#6366F1]"/>
                </div>
                <div className="pt-1">
                  <p className="text-sm text-[#C7D2FE]/90 leading-relaxed mb-4">
                    Simulation complete. Based on current audience engagement models, shifting 20% ($12,000) to TikTok will yield the following projected changes:
                  </p>
                  <div className="bg-white/10 border border-white/20 rounded-xl p-4 font-mono text-xs text-[#C7D2FE]/80 space-y-2">
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span>Projected Reach (TikTok)</span>
                      <span className="text-[#6366F1] font-bold">+ 450,000</span>
                    </div>
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span>Projected CPA</span>
                      <span className="text-[#6366F1] font-bold">Drops from $14.20 to $11.80</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Risk Factor</span>
                      <span className="text-[#6366F1] font-bold">Moderate (Creative format shift required)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Input Area */}
            <div className="p-5 border-t border-white/20">
              <div className="flex items-center gap-3 bg-white/10 border border-white/20 rounded-full p-1.5 pl-5 focus-within:border-[#6366F1]/50 transition-all">
                <input 
                  type="text" 
                  placeholder="Command the AI..." 
                  className="flex-1 bg-transparent border-none outline-none text-sm text-[#F1F5F9] placeholder:text-[#C7D2FE]/40 font-mono"
                />
                <button className="p-2 text-[#C7D2FE]/50 hover:text-[#F1F5F9] transition-colors">
                  <Paperclip size={16} />
                </button>
                <button className="w-9 h-9 rounded-full bg-[#6366F1] flex items-center justify-center text-white hover:bg-[#4F46E5] transition-all shadow-lg">
                  <Send size={14} className="ml-0.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}