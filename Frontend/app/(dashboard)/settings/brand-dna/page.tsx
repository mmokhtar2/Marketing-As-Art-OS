'use client';

import React, { useState } from 'react';
import { ShieldCheck, Fingerprint, Zap, UploadCloud, ChevronRight, Target, Camera, Sparkles, ArrowLeft, Menu } from 'lucide-react';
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
    setTimeout(() => {
      router.push('/dashboard');
    }, 1500);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setFileName(file.name);
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Identity-Amber', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/16.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#F97316]" />
        </div>
      </div>

      {/* BACK NAVIGATION */}
      <button 
        onClick={() => router.back()}
        className="absolute top-10 left-28 z-30 flex items-center gap-2 text-white/40 hover:text-[#F97316] transition-all uppercase text-[10px] tracking-[0.3em] font-black group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
        Return to Command
      </button>

      {/* HEADER - Centered */}
      <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 text-center w-full">
        <div className="flex flex-col items-center justify-center gap-2">
          <p className="text-[#F97316] text-[10px] font-black tracking-[8px] uppercase animate-pulse">
            SYSTEM RECALIBRATION
          </p>
          <h1 className="text-7xl font-black text-[#FFF7ED] tracking-tighter italic">
            UPDATE <span className="text-[#F97316]">DNA</span>
          </h1>
          <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-[0.5em] mt-2 font-mono">
            Modifying Neural Identity Core // Root access granted
          </p>
        </div>
      </div>

      <div className="absolute inset-0 z-20 flex justify-center items-center gap-10 px-20 mt-20">
        
        {/* LEFT: VISUAL IDENTITY - Minimum Blur */}
        <div className="w-[420px] bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-[40px] p-10">
          <h3 className="flex items-center gap-3 text-[#F97316] text-xs font-black uppercase tracking-[4px] mb-8">
            <Fingerprint size={18} /> 01. CORE IDENTITY
          </h3>

          <div className="space-y-6">
            <div className="space-y-2">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Brand Designation</label>
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-6 py-4 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Neural Slogan</label>
              <input
                type="text"
                value={slogan}
                onChange={(e) => setSlogan(e.target.value)}
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-6 py-4 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all"
              />
            </div>
          </div>
        </div>

        {/* RIGHT: ASSET RE-INGESTION - Minimum Blur */}
        <div className="w-[420px] bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-[40px] p-10">
          <h3 className="flex items-center gap-3 text-[#F97316] text-xs font-black uppercase tracking-[4px] mb-8">
            <UploadCloud size={18} /> 02. ASSET OVERWRITE
          </h3>

          <div
            onClick={() => document.getElementById('dna-file')?.click()}
            className="group border-2 border-dashed border-white/20 hover:border-[#F97316]/50 rounded-[30px] p-12 text-center cursor-pointer transition-all bg-white/5"
          >
            <input id="dna-file" type="file" className="hidden" onChange={handleFileUpload} />
            <Zap size={40} className="mx-auto mb-4 text-white/20 group-hover:text-[#F97316] transition-colors" />
            <p className="text-[#FFEDD5]/70 text-[11px] font-bold uppercase tracking-widest leading-relaxed">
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
          <div className="absolute inset-0 bg-gradient-to-r from-[#F97316] via-white to-[#F97316] opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <span className="relative z-10 flex items-center gap-4 text-sm tracking-[0.2em]">
            {loading ? (
              <>SYNCING NEURAL NODES <Sparkles className="animate-spin" size={18} /></>
            ) : (
              <>APPLY DNA UPDATES <ChevronRight size={20} /></>
            )}
          </span>
        </button>

        <div className="mt-6 flex items-center gap-3 text-white/30">
          <ShieldCheck size={14} className="text-[#F97316]/50" />
          <span className="text-[9px] font-mono tracking-[0.3em] uppercase">
            ID_VERIFIED // IDENTITY_PROTECTED_v4.2
          </span>
        </div>
      </div>
    </div>
  );
}