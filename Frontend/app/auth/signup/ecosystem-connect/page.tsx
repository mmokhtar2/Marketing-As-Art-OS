'use client';
import React, { useState } from 'react';
import { Network, Database, CheckCircle, ArrowRight, Activity } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

export default function EcosystemConnectPage() {
  const router = useRouter();
  const [synced, setSynced] = useState<string[]>([]);

  const toggleSync = (source: string) => {
    setSynced(prev =>
      prev.includes(source) ? prev.filter(s => s !== source) : [...prev, source]
    );
  };

  const sources = [
    { name: 'META_ADS_GRAPH',      type: 'Marketing API' },
    { name: 'GOOGLE_ANALYTICS_4',  type: 'Traffic Node' },
    { name: 'SALESFORCE_CRM',      type: 'Customer Data' },
    { name: 'SHOPIFY_STOREFRONT',  type: 'Commerce Engine' }
  ];

  return (
    <div
      className="relative min-h-screen w-full"
      style={{ fontFamily: "'Violet-Void', sans-serif" }}
    >
      {/* ✅ Background OUTSIDE transform context */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/24.jpg')",
        }}
      />

      {/* Scale wrapper — no fixed children inside */}
      <div
        className="relative w-full"
        style={{
          transform: 'scale(0.78)',
          transformOrigin: 'top left',
          width: 'calc(100% / 0.78)',
          minHeight: 'calc(100vh / 0.78)',
        }}
      >
        {/* Top Left Logo */}
        <div className="absolute top-6 left-6 z-20 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full overflow-hidden border border-white/30 shadow-lg">
            <Image
              src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
              alt="Marketing As Art Logo"
              width={40}
              height={40}
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-[#F8FAFC]">Marketing As Art</h2>
            <p className="text-[8px] font-mono text-[#C4B5FD] tracking-wide">Marketing as Art. Mastered by Intelligence. Proven by Results.</p>
          </div>
        </div>

        {/* Page Title */}
        <div className="absolute top-10 w-full text-center z-20">
          <h1 className="text-5xl font-black tracking-[0.3em] text-[#F8FAFC]">ECOSYSTEM</h1>
          <p className="text-[#8B5CF6] text-xs tracking-[0.4em] mt-2 font-mono">API & DATA SOURCE SYNC // STAGE 04</p>
        </div>

        {/* Main cards */}
        <div className="relative z-10 flex items-center justify-between px-20 py-32 min-h-screen">

          {/* Left Card */}
          <div className="flex-1 max-w-[45%] bg-transparent backdrop-blur-sm border border-white/20 p-8 rounded-2xl shadow-xl">
            <div className="flex items-center gap-3 mb-8 border-b border-white/20 pb-4">
              <Network className="text-[#8B5CF6]" />
              <h2 className="text-lg font-black uppercase tracking-widest text-[#F8FAFC]">Available Nodes</h2>
            </div>
            <div className="space-y-4">
              {sources.map((src) => (
                <div key={src.name}
                  className="flex items-center justify-between p-4 bg-white/10 border border-white/20 rounded-lg hover:border-[#8B5CF6]/70 transition-colors">
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-[#F8FAFC]">{src.name}</p>
                    <p className="text-[9px] font-mono text-[#C4B5FD] uppercase mt-1">{src.type}</p>
                  </div>
                  <button
                    onClick={() => toggleSync(src.name)}
                    className={`px-4 py-2 text-[10px] font-black tracking-widest uppercase transition-all rounded ${
                      synced.includes(src.name)
                        ? 'bg-[#8B5CF6] text-white border border-[#8B5CF6]'
                        : 'bg-white/20 text-[#F8FAFC] border border-white/30 hover:bg-[#8B5CF6] hover:text-white hover:border-[#8B5CF6]'
                    }`}>
                    {synced.includes(src.name) ? 'Linked' : 'Connect'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Right Card */}
          <div className="flex-1 max-w-[45%] bg-transparent backdrop-blur-sm border border-white/20 p-8 rounded-2xl shadow-xl">
            <div className="relative w-full h-full flex flex-col">
              <div className="absolute -right-10 -top-10 text-white/5">
                <Database size={200} />
              </div>
              <div className="relative z-10 flex-grow">
                <h3 className="text-sm font-black uppercase tracking-widest text-[#F8FAFC] mb-6 flex items-center gap-2">
                  <Activity size={16} className="text-[#8B5CF6]" /> Data Stream Status
                </h3>
                {synced.length === 0 ? (
                  <p className="text-xs text-[#C4B5FD] font-mono tracking-wider leading-relaxed">
                    WAITING FOR DATA PIPELINE INITIALIZATION. CONNECT NODES TO BEGIN SYNC.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {synced.map((s, i) => (
                      <div key={i} className="flex items-center gap-3 text-[10px] font-mono text-[#C4B5FD] uppercase tracking-wider">
                        <CheckCircle size={14} className="text-[#8B5CF6]" />
                        {s} _ESTABLISHED
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 mt-8 relative z-10">
                {/* Skip — always available */}
                <button
                  onClick={() => router.push('/dashboard')}
                  className="w-full p-3 border border-white/20 text-[#C4B5FD]/60 font-black uppercase text-[10px] tracking-[0.3em] rounded-lg hover:text-[#F8FAFC] hover:border-white/40 transition-all">
                  Skip — Go to Dashboard
                </button>

                {/* Proceed — only if nodes connected */}
                <button
                  onClick={() => router.push('/dashboard')}
                  disabled={synced.length === 0}
                  className={`w-full p-4 font-black uppercase text-[11px] tracking-[0.3em] flex items-center justify-between transition-all rounded ${
                    synced.length > 0
                      ? 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED]'
                      : 'bg-white/20 text-white/50 cursor-not-allowed'
                  }`}>
                  <span>Launch War Room</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
