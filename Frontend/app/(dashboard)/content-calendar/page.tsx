'use client';

import React, { useState } from 'react';

// Manual SVG Icon Components to replace Lucide
const IconVideo = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/></svg>;
const IconType = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></svg>;
const IconClock = () => <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>;
const IconPlus = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
const IconZap = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-amber-500"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>;

const scheduledContent = [
  { id: 1, day: 12, type: 'Video', platform: 'TikTok', title: 'Neural Fitting Demo', time: '10:00 AM', status: 'Ready' },
  { id: 2, day: 14, type: 'Post', platform: 'Instagram', title: 'Math vs. Art Carousel', time: '06:00 PM', status: 'AI-Review' },
  { id: 3, day: 18, type: 'Article', platform: 'LinkedIn', title: 'Future of Phygital', time: '09:00 AM', status: 'Draft' },
];

export default function ContentCalendar() {
  const days = Array.from({ length: 31 }, (_, i) => i + 1);

  return (
    <div className="relative min-h-screen w-full bg-black text-white overflow-hidden font-sans">
      {/* Background Layer */}
      <div 
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale"
        style={{ backgroundImage: `url('/assets/contant calendar.jpg')` }}
      />

      <div className="relative z-10 p-8 space-y-8 transform scale-[0.85] origin-top max-w-[1800px] mx-auto">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/10 pb-8">
          <div>
            <h1 className="text-5xl font-black tracking-tighter text-white italic uppercase">
              Content <span className="text-emerald-500">Orchestra</span>
            </h1>
            <p className="text-xs font-mono text-white/40 mt-2 tracking-[0.3em] uppercase">
              Automated Narrative Deployment // Syncing to Neural Core
            </p>
          </div>
          
          <div className="flex items-center gap-4 bg-transparent border border-white/20 p-2 rounded-sm">
            <button className="px-3 py-1 hover:bg-white/5 text-white/40 hover:text-white transition-all"> ◀ </button>
            <span className="text-sm font-black text-white uppercase tracking-widest px-4 italic">October 2026</span>
            <button className="px-3 py-1 hover:bg-white/5 text-white/40 hover:text-white transition-all"> ▶ </button>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-8">
          {/* Main Calendar Grid */}
          <div className="col-span-12 lg:col-span-8">
            <div className="bg-transparent border border-white/10 rounded-sm overflow-hidden shadow-2xl">
              <div className="grid grid-cols-7 border-b border-white/10 bg-white/5">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                  <div key={day} className="py-3 text-center text-[10px] font-black text-emerald-500 uppercase tracking-[0.3em]">
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 text-white">
                {days.map((day) => {
                  const content = scheduledContent.find(c => c.day === day);
                  return (
                    <div key={day} className="min-h-[120px] border-r border-b border-white/5 p-2 hover:bg-emerald-500/10 transition-colors group relative">
                      <span className="text-xs font-mono opacity-20">{day}</span>
                      
                      {content && (
                        <div className={`mt-2 p-2 border-l-2 rounded-sm text-[9px] font-bold space-y-1 ${
                          content.status === 'Ready' ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400' : 'bg-amber-500/10 border-amber-500 text-amber-400'
                        }`}>
                          <div className="flex items-center justify-between">
                            <span className="uppercase tracking-tighter">{content.platform}</span>
                            {content.type === 'Video' ? <IconVideo /> : <IconType />}
                          </div>
                          <p className="leading-tight text-white/90 truncate italic">{content.title}</p>
                          <div className="flex items-center gap-1 opacity-60 font-mono">
                            <IconClock /> {content.time}
                          </div>
                        </div>
                      )}

                      <button className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 p-1 bg-white/10 hover:bg-emerald-500 text-white transition-all rounded-sm">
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
            <div className="bg-emerald-600 p-6 rounded-sm shadow-lg group">
              <div className="flex items-center gap-4 mb-4">
                <span className="text-xl animate-pulse">✨</span>
                <h3 className="text-white font-black text-lg italic uppercase tracking-tighter">AI_Content_Engine</h3>
              </div>
              <p className="text-white/80 text-[11px] leading-relaxed mb-6 font-medium">
                Generate 30 days of high-conversion assets in 12 seconds.
              </p>
              <button className="w-full py-3 bg-black text-white text-[10px] font-black uppercase tracking-widest hover:bg-emerald-950 transition-colors">
                Initialize Generation
              </button>
            </div>

            {/* Neural Queue */}
            <div className="bg-transparent border border-white/10 p-6 rounded-sm">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-white font-black text-sm uppercase tracking-widest italic">Neural_Queue</h3>
                <IconZap />
              </div>
              <div className="space-y-4">
                {[{ platform: 'TikTok', title: 'Why Math > Luck', trend: '+14% Signal' }].map((item, i) => (
                  <div key={i} className="p-3 border border-white/5 bg-white/5">
                    <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">{item.platform}</span>
                    <p className="text-xs font-bold text-white italic">{item.title}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Platform Status */}
            <div className="p-6 border border-white/10 bg-transparent rounded-sm">
              <h4 className="text-[9px] text-white/20 font-black uppercase tracking-[0.4em] mb-4 italic">Platform Connection</h4>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-white/60">
                    <span className="text-xs">📸</span>
                    <span className="text-[10px] font-bold uppercase">Instagram</span>
                  </div>
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,1)]"></div>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-white/60">
                    <span className="text-xs">💼</span>
                    <span className="text-[10px] font-bold uppercase">LinkedIn</span>
                  </div>
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,1)]"></div>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-white/60">
                    <span className="text-xs font-bold">𝕏</span>
                    <span className="text-[10px] font-bold uppercase">Twitter</span>
                  </div>
                  <div className="w-1.5 h-1.5 rounded-full bg-white/10"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}