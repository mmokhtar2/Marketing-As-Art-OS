'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Zap, ShieldCheck, ArrowRight } from 'lucide-react';

export default function PaymentConfirm() {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="relative w-full min-h-screen flex items-center justify-center p-8 overflow-hidden bg-black text-white">
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-30"
        style={{ backgroundImage: "url('/assets/admin.jpg')" }}
      />
      
      <div className="relative z-10 w-full max-w-2xl bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[3rem] p-12 text-center">
        {loading ? (
          <div className="space-y-8 py-12">
            <div className="relative w-24 h-24 mx-auto">
              <div className="absolute inset-0 border-4 border-blue-500/20 rounded-full" />
              <div className="absolute inset-0 border-4 border-blue-500 rounded-full border-t-transparent animate-spin" />
              <Cpu className="absolute inset-0 m-auto text-blue-500" size={32} />
            </div>
            <div>
              <h2 className="text-2xl font-black uppercase italic tracking-widest">Activating Neural Assets</h2>
              <p className="text-xs font-mono text-white/40 mt-2 uppercase tracking-[0.3em]">Provisioning GPU Clusters & AI Memory Layers...</p>
            </div>
          </div>
        ) : (
          <div className="space-y-8 animate-in fade-in zoom-in duration-700">
            <div className="w-24 h-24 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto border border-emerald-500/40 shadow-[0_0_50px_rgba(16,185,129,0.2)]">
              <CheckCircle2 className="text-emerald-500" size={48} />
            </div>
            <div>
              <h1 className="text-4xl font-black uppercase italic tracking-tighter">System Activated</h1>
              <p className="text-sm text-white/60 mt-4 max-w-md mx-auto leading-relaxed">
                Your credentials have been verified. The "The One" tier protocols are now online. 
                Full neural processing power is allocated to your workspace.
              </p>
            </div>
            
            <div className="grid grid-cols-3 gap-4 pt-8">
              {[
                { label: 'Latency', val: '12ms', icon: Zap },
                { label: 'Security', val: 'Lvl 4', icon: ShieldCheck },
                { label: 'AI Sync', val: '100%', icon: Cpu },
              ].map((stat, i) => (
                <div key={i} className="p-4 bg-white/5 rounded-2xl border border-white/5">
                  <stat.icon size={16} className="mx-auto mb-2 text-white/40" />
                  <div className="text-[10px] uppercase font-mono text-white/30">{stat.label}</div>
                  <div className="text-sm font-black italic">{stat.val}</div>
                </div>
              ))}
            </div>

            <button className="w-full mt-10 py-4 bg-white text-black font-black uppercase tracking-widest rounded-2xl flex items-center justify-center gap-3 hover:scale-[1.02] transition-transform">
              Enter The Command Hub <ArrowRight size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}