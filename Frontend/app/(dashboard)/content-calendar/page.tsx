'use client';

import React, { useState } from 'react';

// Manual SVG Icon Components to replace Lucide
const IconVideo = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/></svg>;
const IconType = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></svg>;
const IconClock = () => <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>;
const IconPlus = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
const IconZap = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-[#D946EF]"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>;

const scheduledContent = [
  { id: 1, day: 12, type: 'Video', platform: 'TikTok', title: 'Neural Fitting Demo', time: '10:00 AM', status: 'Ready' },
  { id: 2, day: 14, type: 'Post', platform: 'Instagram', title: 'Math vs. Art Carousel', time: '06:00 PM', status: 'AI-Review' },
  { id: 3, day: 18, type: 'Article', platform: 'LinkedIn', title: 'Future of Phygital', time: '09:00 AM', status: 'Draft' },
  { id: 4, day: 22, type: 'Video', platform: 'TikTok', title: 'Behind the Algorithm', time: '02:00 PM', status: 'Ready' },
  { id: 5, day: 25, type: 'Post', platform: 'Instagram', title: 'Creative Breakdown', time: '07:00 PM', status: 'AI-Review' },
];

export default function ContentCalendar() {
  const days = Array.from({ length: 31 }, (_, i) => i + 1);

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Hyper-Creative', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/4.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-8 px-8 py-8">
            
            {/* Header - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-8">
              <h1 className="text-5xl font-black tracking-tighter text-[#FFFFFF] italic uppercase text-center">
                Content <span className="text-[#D946EF]">Orchestra</span>
              </h1>
              <p className="text-xs font-mono text-[#F5D0FE]/60 mt-2 tracking-[0.3em] uppercase">
                Automated Narrative Deployment // Syncing to Neural Core
              </p>
              
              <div className="flex items-center gap-4 bg-white/10 backdrop-blur-[2px] border border-white/20 p-2 rounded-full mt-6">
                <button className="px-3 py-1 hover:bg-white/10 text-[#F5D0FE]/60 hover:text-[#FFFFFF] transition-all rounded-full"> ◀ </button>
                <span className="text-sm font-black text-[#FFFFFF] uppercase tracking-widest px-4 italic">October 2026</span>
                <button className="px-3 py-1 hover:bg-white/10 text-[#F5D0FE]/60 hover:text-[#FFFFFF] transition-all rounded-full"> ▶ </button>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-8">
              {/* Main Calendar Grid */}
              <div className="col-span-12 lg:col-span-8">
                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl overflow-hidden shadow-lg">
                  <div className="grid grid-cols-7 border-b border-white/20 bg-white/10">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                      <div key={day} className="py-3 text-center text-[10px] font-black text-[#D946EF] uppercase tracking-[0.3em]">
                        {day}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 text-[#FFFFFF]">
                    {days.map((day) => {
                      const content = scheduledContent.find(c => c.day === day);
                      return (
                        <div key={day} className="min-h-[120px] border-r border-b border-white/10 p-2 hover:bg-[#D946EF]/10 transition-colors group relative">
                          <span className="text-xs font-mono text-[#F5D0FE]/40">{day}</span>
                          
                          {content && (
                            <div className={`mt-2 p-2 border-l-2 rounded-lg text-[9px] font-bold space-y-1 ${
                              content.status === 'Ready' ? 'bg-[#D946EF]/20 border-[#D946EF] text-[#D946EF]' : 'bg-[#F5D0FE]/10 border-[#D946EF] text-[#F5D0FE]'
                            }`}>
                              <div className="flex items-center justify-between">
                                <span className="uppercase tracking-tighter">{content.platform}</span>
                                {content.type === 'Video' ? <IconVideo /> : <IconType />}
                              </div>
                              <p className="leading-tight text-[#FFFFFF]/90 truncate italic">{content.title}</p>
                              <div className="flex items-center gap-1 opacity-60 font-mono">
                                <IconClock /> {content.time}
                              </div>
                            </div>
                          )}

                          <button className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 p-1 bg-white/20 hover:bg-[#D946EF] text-[#FFFFFF] transition-all rounded-lg">
                            <IconPlus />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Sidebar */}
              <div className="col-span-12 lg:col-span-4 space-y-6">
                {/* AI Generator Card */}
                <div className="bg-[#D946EF] p-6 rounded-2xl shadow-lg group">
                  <div className="flex items-center gap-4 mb-4">
                    <span className="text-xl animate-pulse">✨</span>
                    <h3 className="text-[#FFFFFF] font-black text-lg italic uppercase tracking-tighter">AI_Content_Engine</h3>
                  </div>
                  <p className="text-[#F5D0FE]/90 text-[11px] leading-relaxed mb-6 font-medium">
                    Generate 30 days of high-conversion assets in 12 seconds.
                  </p>
                  <button className="w-full py-3 bg-[#701A75] text-[#FFFFFF] text-[10px] font-black uppercase tracking-widest hover:bg-[#4C0B5E] transition-colors rounded-full">
                    Initialize Generation
                  </button>
                </div>

                {/* Neural Queue */}
                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 p-6 rounded-2xl">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-[#FFFFFF] font-black text-sm uppercase tracking-widest italic">Neural_Queue</h3>
                    <IconZap />
                  </div>
                  <div className="space-y-4">
                    {[
                      { platform: 'TikTok', title: 'Why Math > Luck', trend: '+14% Signal' },
                      { platform: 'Instagram', title: 'Creative Refresh', trend: '+8% Signal' },
                      { platform: 'LinkedIn', title: 'Thought Leadership', trend: '+22% Signal' }
                    ].map((item, i) => (
                      <div key={i} className="p-3 border border-white/20 bg-white/10 rounded-xl">
                        <span className="text-[10px] font-black text-[#D946EF] uppercase tracking-widest">{item.platform}</span>
                        <p className="text-xs font-bold text-[#FFFFFF] italic">{item.title}</p>
                        <p className="text-[8px] text-[#F5D0FE]/60 mt-1">{item.trend}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Platform Status */}
                <div className="p-6 border border-white/20 bg-white/10 backdrop-blur-[2px] rounded-2xl">
                  <h4 className="text-[9px] text-[#D946EF] font-black uppercase tracking-[0.4em] mb-4 italic">Platform Connection</h4>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[#F5D0FE]/80">
                        <span className="text-xs">📸</span>
                        <span className="text-[10px] font-bold uppercase">Instagram</span>
                      </div>
                      <div className="w-1.5 h-1.5 rounded-full bg-[#D946EF] shadow-[0_0_8px_rgba(217,70,239,1)]"></div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[#F5D0FE]/80">
                        <span className="text-xs">💼</span>
                        <span className="text-[10px] font-bold uppercase">LinkedIn</span>
                      </div>
                      <div className="w-1.5 h-1.5 rounded-full bg-[#D946EF] shadow-[0_0_8px_rgba(217,70,239,1)]"></div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[#F5D0FE]/80">
                        <span className="text-xs font-bold">𝕏</span>
                        <span className="text-[10px] font-bold uppercase">Twitter</span>
                      </div>
                      <div className="w-1.5 h-1.5 rounded-full bg-white/20"></div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[#F5D0FE]/80">
                        <span className="text-xs">🎵</span>
                        <span className="text-[10px] font-bold uppercase">TikTok</span>
                      </div>
                      <div className="w-1.5 h-1.5 rounded-full bg-[#D946EF] shadow-[0_0_8px_rgba(217,70,239,1)]"></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}