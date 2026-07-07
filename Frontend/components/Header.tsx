'use client';

export default function Header() {
  return (
    <header className="fixed top-0 right-0 left-72 h-20 border-b border-white/5 bg-black/40 backdrop-blur-xl z-40 flex items-center justify-between px-8">
      <div className="flex flex-col">
        <span className="text-[9px] text-[#FFB800] tracking-[0.3em] font-black uppercase italic">Neural OS Active</span>
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
          <span className="text-[10px] text-white/40 uppercase tracking-widest">Llama-3.3 Sync: Stable</span>
        </div>
      </div>

      <div className="flex items-center gap-6">
        <div className="text-right border-r border-white/10 pr-6">
          <p className="text-[8px] text-white/30 uppercase tracking-widest">Account Tier</p>
          <p className="text-[10px] text-[#FFB800] font-black uppercase italic">Enterprise / 1500 AED</p>
        </div>
        <div className="w-10 h-10 rounded-full border border-[#FFB800]/20 bg-gradient-to-tr from-[#FFB800]/20 to-transparent" />
      </div>
    </header>
  );
}