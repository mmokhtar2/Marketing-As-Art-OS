'use client';

import React, { useState } from 'react';
import { Network, Database, CheckCircle, ArrowRight, Activity } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function EcosystemConnectPage() {
  const router = useRouter();
  const [synced, setSynced] = useState<string[]>([]);

  const toggleSync = (source: string) => {
    setSynced(prev => prev.includes(source) ? prev.filter(s => s !== source) : [...prev, source]);
  };

  const sources = [
    { name: 'META_ADS_GRAPH', type: 'Marketing API' },
    { name: 'GOOGLE_ANALYTICS_4', type: 'Traffic Node' },
    { name: 'SALESFORCE_CRM', type: 'Customer Data' },
    { name: 'SHOPIFY_STOREFRONT', type: 'Commerce Engine' }
  ];

  return (
    <div className="fixed inset-0 h-screen w-full bg-[#050505] text-white font-sans overflow-hidden">
      {/* Background FX */}
      <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_center,rgba(59,130,246,0.1)_0%,transparent_60%)]" />
      
      <div className="absolute top-10 w-full text-center z-20">
        <h1 className="text-5xl font-black tracking-[0.3em] text-white">ECOSYSTEM</h1>
        <p className="text-blue-400 text-xs tracking-[0.4em] mt-2 font-mono">API & DATA SOURCE SYNC // STAGE 02</p>
      </div>

      <div className="absolute inset-0 z-10 flex items-center justify-center gap-12 px-20">
        
        {/* Left: Connectors */}
        <div className="w-1/2 max-w-lg bg-white/5 backdrop-blur-md border border-blue-500/20 p-8 rounded-2xl">
          <div className="flex items-center gap-3 mb-8 border-b border-blue-500/20 pb-4">
            <Network className="text-blue-500" />
            <h2 className="text-lg font-black uppercase tracking-widest">Available Nodes</h2>
          </div>

          <div className="space-y-4">
            {sources.map((src) => (
              <div key={src.name} className="flex items-center justify-between p-4 bg-black/40 border border-white/10 rounded-lg group hover:border-blue-500/50 transition-colors">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-white">{src.name}</p>
                  <p className="text-[9px] font-mono text-slate-500 uppercase mt-1">{src.type}</p>
                </div>
                <button 
                  onClick={() => toggleSync(src.name)}
                  className={`px-4 py-2 text-[10px] font-black tracking-widest uppercase transition-all ${
                    synced.includes(src.name) 
                    ? 'bg-blue-500/20 text-blue-400 border border-blue-500/50' 
                    : 'bg-white/5 text-slate-400 border border-white/10 hover:bg-white/10'
                  }`}
                >
                  {synced.includes(src.name) ? 'Linked' : 'Connect'}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Status & Proceed */}
        <div className="w-[400px] flex flex-col gap-6">
          <div className="bg-white/5 backdrop-blur-md border border-white/10 p-8 rounded-2xl h-[360px] flex flex-col relative overflow-hidden">
            
            <div className="absolute -right-10 -top-10 text-blue-500/5">
              <Database size={200} />
            </div>

            <div className="relative z-10 flex-grow">
              <h3 className="text-sm font-black uppercase tracking-widest text-slate-300 mb-6 flex items-center gap-2">
                <Activity size={16} className="text-blue-500" /> Data Stream Status
              </h3>
              
              {synced.length === 0 ? (
                <p className="text-xs text-slate-500 font-mono tracking-wider leading-relaxed">
                  WAITING FOR DATA PIPELINE INITIALIZATION. CONNECT NODES TO BEGIN SYNC.
                </p>
              ) : (
                <div className="space-y-3">
                  {synced.map((s, i) => (
                    <div key={i} className="flex items-center gap-3 text-[10px] font-mono text-emerald-400 uppercase tracking-wider">
                      <CheckCircle size={14} />
                      {s} _ESTABLISHED
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => router.push('/onboarding/audience')}
              disabled={synced.length === 0}
              className={`relative z-10 w-full p-4 font-black uppercase text-[11px] tracking-[0.3em] flex items-center justify-between transition-all ${
                synced.length > 0 
                ? 'bg-blue-600 text-white hover:bg-blue-500' 
                : 'bg-white/5 text-slate-600 cursor-not-allowed'
              }`}
            >
              <span>Proceed to Audience</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}