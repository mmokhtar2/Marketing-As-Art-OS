'use client';

import React, { useState, useEffect } from 'react';
import { Search, Terminal, Zap, X } from 'lucide-react';

export default function CommandBar() {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setIsOpen((open) => !open);
      }
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  if (!mounted || !isOpen) return null;

  return (
    <div className="fixed inset-0 z-[999] flex items-start justify-center pt-[15vh] px-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="w-full max-w-2xl bg-[#0a0a0a] border border-white/10 rounded-[2rem] shadow-[0_0_100px_rgba(0,0,0,0.5)] overflow-hidden">
        
        <div className="flex items-center p-6 border-b border-white/5">
          <Search className="text-[#f59e0b] mr-4" size={24} />
          <input 
            autoFocus
            placeholder="Execute neural command... (CMD+K)" 
            className="w-full bg-transparent text-xl font-light italic outline-none text-white placeholder:text-white/20"
          />
          <button onClick={() => setIsOpen(false)} className="text-white/20 hover:text-white p-2">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 space-y-2">
          <p className="px-4 py-2 text-[10px] font-black uppercase tracking-[0.3em] text-white/20">System Shortcuts</p>
          {[
            { icon: Zap, label: "Generate EMEA SWOT", shortcut: "S" },
            { icon: Terminal, label: "View Mission Logs", shortcut: "L" },
          ].map((item, i) => (
            <div key={i} className="flex items-center justify-between p-4 hover:bg-white/5 rounded-2xl cursor-pointer group transition-all">
              <div className="flex items-center gap-4">
                <item.icon size={18} className="text-white/40 group-hover:text-[#f59e0b]" />
                <span className="text-sm font-bold text-white/60 group-hover:text-white uppercase tracking-widest">{item.label}</span>
              </div>
              <span className="text-[10px] font-mono bg-white/5 px-2 py-1 rounded text-white/20">⌘{item.shortcut}</span>
            </div>
          ))}
        </div>

        <div className="bg-white/5 p-4 flex justify-between items-center">
            <span className="text-[9px] uppercase tracking-widest text-white/20 font-black">MAA_OS // COMMAND_CENTER_V3</span>
            <span className="text-[9px] uppercase tracking-widest text-white/20">ESC to Close</span>
        </div>
      </div>
    </div>
  );
}