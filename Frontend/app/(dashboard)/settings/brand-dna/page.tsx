'use client';

import React, { useState } from 'react';
import { ShieldCheck, Fingerprint, Zap, UploadCloud, ChevronRight, Target, Camera, Sparkles, ArrowLeft } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';

export default function UpdateBrandDNAPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [brandName, setBrandName] = useState("Marketing As Art");
  const [slogan, setSlogan] = useState("We don't spray and pray. We paint with precision.");
  const [fileName, setFileName] = useState<string | null>(null);

  const handleUpdate = () => {
    setLoading(true);
    // Simulate Neural Recalibration
    setTimeout(() => {
      router.push('/dashboard');
    }, 1500);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setFileName(file.name);
  };

  return (
    <div className="fixed inset-0 h-screen w-full overflow-hidden bg-black font-sans">
      {/* Background with higher contrast for "Update" mode */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center"
        style={{
          backgroundImage: "url('/assets/dna.jpg')",
          filter: 'brightness(0.4) contrast(1.4) saturate(0.8)',
        }}
      />

      <div className="absolute inset-0 z-10 bg-gradient-to-b from-black/20 via-black/60 to-black" />

      {/* BACK NAVIGATION */}
      <button 
        onClick={() => router.back()}
        className="absolute top-10 left-10 z-30 flex items-center gap-2 text-white/40 hover:text-[#FFB800] transition-all uppercase text-[10px] tracking-[0.3em] font-black group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
        Return to Command
      </button>

      {/* HEADER */}
      <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 text-center w-full">
        <div className="flex flex-col items-center justify-center gap-2">
          <p className="text-[#FFB800] text-[10px] font-black tracking-[8px] uppercase animate-pulse">
            SYSTEM RECALIBRATION
          </p>
          <h1 className="text-7xl font-black text-white tracking-tighter italic">
            UPDATE <span className="text-[#FFB800]">DNA</span>
          </h1>
          <p className="text-white/40 text-[10px] uppercase tracking-[0.5em] mt-2 font-mono">
            Modifying Neural Identity Core // Root access granted
          </p>
        </div>
      </div>

      <div className="absolute inset-0 z-20 flex justify-center items-center gap-10 px-20 mt-20">
        
        {/* LEFT: VISUAL IDENTITY */}
        <div className="w-[420px] bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[40px] p-10 shadow-2xl">
          <h3 className="flex items-center gap-3 text-[#FFB800] text-xs font-black uppercase tracking-[4px] mb-8">
            <Fingerprint size={18} /> 01. CORE IDENTITY
          </h3>

          <div className="space-y-6">
            <div className="space-y-2">
              <label className="text-[9px] text-white/30 uppercase font-bold ml-2">Brand Designation</label>
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white font-bold focus:border-[#FFB800]/50 outline-none transition-all"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[9px] text-white/30 uppercase font-bold ml-2">Neural Slogan</label>
              <input
                type="text"
                value={slogan}
                onChange={(e) => setSlogan(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white font-bold focus:border-[#FFB800]/50 outline-none transition-all"
              />
            </div>
          </div>
        </div>

        {/* RIGHT: ASSET RE-INGESTION */}
        <div className="w-[420px] bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-[40px] p-10 shadow-2xl">
          <h3 className="flex items-center gap-3 text-cyan-400 text-xs font-black uppercase tracking-[4px] mb-8">
            <UploadCloud size={18} /> 02. ASSET OVERWRITE
          </h3>

          <div
            onClick={() => document.getElementById('dna-file')?.click()}
            className="group border-2 border-dashed border-white/10 hover:border-cyan-400/50 rounded-[30px] p-12 text-center cursor-pointer transition-all bg-white/[0.02]"
          >
            <input id="dna-file" type="file" className="hidden" onChange={handleFileUpload} />
            <Zap size={40} className="mx-auto mb-4 text-white/20 group-hover:text-cyan-400 transition-colors" />
            <p className="text-white/60 text-[11px] font-bold uppercase tracking-widest leading-relaxed">
              {fileName ? fileName : "Upload New Guidelines / Media Kit"}
            </p>
            <p className="text-white/20 text-[9px] mt-2 font-mono italic">Supported: PDF, AI, JPG, PNG</p>
          </div>
        </div>
      </div>

      {/* FOOTER ACTION */}
      <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center">
        <button
          onClick={handleUpdate}
          disabled={loading}
          className="group relative px-24 py-7 bg-white text-black font-black uppercase rounded-2xl overflow-hidden transition-all hover:scale-105 active:scale-95"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-[#FFB800] via-white to-cyan-400 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <span className="relative z-10 flex items-center gap-4 text-sm tracking-[0.2em]">
            {loading ? (
              <>SYNCING NEURAL NODES <Sparkles className="animate-spin" size={18} /></>
            ) : (
              <>APPLY DNA UPDATES <ChevronRight size={20} /></>
            )}
          </span>
        </button>

        <div className="mt-6 flex items-center gap-3 text-white/20">
          <ShieldCheck size={14} className="text-[#FFB800]/50" />
          <span className="text-[9px] font-mono tracking-[0.3em] uppercase">
            ID_VERIFIED // IDENTITY_PROTECTED_v4.2
          </span>
        </div>
      </div>
    </div>
  );
}