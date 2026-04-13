'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Zap, ShieldCheck, ArrowRight, Menu } from 'lucide-react';

export default function PaymentConfirm() {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Evolutionary', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/8.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#06B6D4]" />
        </div>
      </div>

      {/* Content Layer - Card positioned at the extreme right */}
      <div className="absolute inset-0 z-10 flex items-center justify-end pr-12">
        <div className="w-full max-w-md">
          <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-10 text-center">
            {loading ? (
              <div className="space-y-8 py-10">
                <div className="relative w-20 h-20 mx-auto">
                  <div className="absolute inset-0 border-4 border-[#06B6D4]/20 rounded-full" />
                  <div className="absolute inset-0 border-4 border-[#06B6D4] rounded-full border-t-transparent animate-spin" />
                  <Cpu className="absolute inset-0 m-auto text-[#06B6D4]" size={28} />
                </div>
                <div>
                  <h2 className="text-xl font-black uppercase italic tracking-widest text-[#FFFFFF]">Activating Neural Assets</h2>
                  <p className="text-[10px] font-mono text-[#CFFAFE]/60 mt-2 uppercase tracking-[0.3em]">Provisioning GPU Clusters...</p>
                </div>
              </div>
            ) : (
              <div className="space-y-6 animate-in fade-in zoom-in duration-700">
                <div className="w-20 h-20 bg-[#06B6D4]/20 rounded-full flex items-center justify-center mx-auto border border-[#06B6D4]/40 shadow-lg">
                  <CheckCircle2 className="text-[#06B6D4]" size={40} />
                </div>
                <div>
                  <h1 className="text-3xl font-black uppercase italic tracking-tighter text-[#FFFFFF]">System Activated</h1>
                  <p className="text-xs text-[#CFFAFE]/70 mt-3 max-w-sm mx-auto leading-relaxed">
                    Your credentials have been verified. "The One" tier protocols are now online.
                  </p>
                </div>
                
                <div className="grid grid-cols-3 gap-3 pt-4">
                  {[
                    { label: 'Latency', val: '12ms', icon: Zap },
                    { label: 'Security', val: 'Lvl 4', icon: ShieldCheck },
                    { label: 'AI Sync', val: '100%', icon: Cpu },
                  ].map((stat, i) => (
                    <div key={i} className="p-3 bg-white/10 rounded-xl border border-white/20">
                      <stat.icon size={14} className="mx-auto mb-1 text-[#06B6D4]" />
                      <div className="text-[9px] uppercase font-mono text-[#CFFAFE]/60">{stat.label}</div>
                      <div className="text-xs font-black italic text-[#FFFFFF]">{stat.val}</div>
                    </div>
                  ))}
                </div>

                <button className="w-full mt-6 py-3 bg-[#06B6D4] text-[#164E63] font-black uppercase tracking-widest text-[11px] rounded-xl flex items-center justify-center gap-2 hover:scale-[1.02] transition-transform shadow-lg">
                  Enter The Command Hub <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}