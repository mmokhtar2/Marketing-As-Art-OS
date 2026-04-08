'use client';

import React, { useState } from 'react';
import { ShieldCheck, Fingerprint, Zap, UploadCloud, ChevronRight, Target, Camera, Sparkles } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';

export default function BrandDNAPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [brandName, setBrandName] = useState("Marketing As Art");
  const [slogan, setSlogan] = useState("We don't spray and pray. We paint with precision.");
  const [fileName, setFileName] = useState<string | null>(null);

  const handleDeployment = () => {
    setLoading(true);
    setTimeout(() => {
      router.push('/auth/signup/audience');
    }, 1200);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setFileName(file.name);
  };

  return (
    <div className="fixed inset-0 h-screen w-full overflow-hidden bg-black">

      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center"
        style={{
          backgroundImage: "url('/assets/dna.jpg')",
          filter: 'brightness(0.75) contrast(1.1) saturate(1.3)',
        }}
      />

      {/* Overlay */}
      <div className="absolute inset-0 z-10 bg-gradient-to-br from-black/40 via-black/50 to-black/70" />

      {/* HEADER */}
      <div className="absolute top-10 left-1/2 -translate-x-1/2 z-20 text-center">
        <div className="flex items-center justify-center gap-4 mb-4">
          <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-cyan-400/30">
            <Image src="/Icons/ll.jpg" alt="" fill className="object-cover" />
          </div>

          <div>
            <p className="text-cyan-400 text-xs font-bold tracking-[4px] uppercase">
              MARKETING AS ART
            </p>
            <h1 className="text-6xl font-bold bg-gradient-to-r from-amber-400 via-cyan-400 to-purple-500 bg-clip-text text-transparent">
              BRAND DNA
            </h1>
          </div>
        </div>

        <p className="text-white/90 max-w-md mx-auto">
          We don&apos;t spray and pray. We paint with precision — and win with certainty.
        </p>
      </div>

      {/* LEFT SIDE */}
      <div className="absolute left-10 top-1/2 -translate-y-1/2 z-20 w-[380px] space-y-6">

        {/* Visual DNA */}
        <div className="bg-white/10 backdrop-blur-3xl border border-cyan-400/30 rounded-3xl p-8">
          <h3 className="flex items-center gap-3 text-cyan-400 text-sm font-bold uppercase tracking-[3px] mb-6">
            <Fingerprint size={20} /> 01. VISUAL DNA
          </h3>

          <div className="space-y-5">
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full bg-white/10 border border-white/20 rounded-2xl px-5 py-3 text-white"
            />

            <input
              type="text"
              value={slogan}
              onChange={(e) => setSlogan(e.target.value)}
              className="w-full bg-white/10 border border-white/20 rounded-2xl px-5 py-3 text-white"
            />
          </div>
        </div>

        {/* Upload */}
        <div className="bg-white/10 backdrop-blur-3xl border border-purple-500/30 rounded-3xl p-8">
          <h3 className="flex items-center gap-3 text-purple-400 text-sm font-bold uppercase tracking-[3px] mb-6">
            <UploadCloud size={20} /> 02. DNA INGESTION
          </h3>

          <div
            onClick={() => document.getElementById('dna-file')?.click()}
            className="border-2 border-dashed border-white/30 rounded-3xl p-10 text-center cursor-pointer"
          >
            <input id="dna-file" type="file" className="hidden" onChange={handleFileUpload} />
            <Zap size={40} className="mx-auto mb-4 text-white/50" />
            <p className="text-white/90 text-sm">
              {fileName || "Drop Brand Guidelines / Media Kit"}
            </p>
          </div>
        </div>

      </div>

      {/* RIGHT SIDE */}
      <div className="absolute right-10 top-1/2 -translate-y-1/2 z-20 w-[380px] space-y-6">

        {/* Creator */}
        <div className="bg-white/10 backdrop-blur-3xl border border-purple-500/30 rounded-3xl p-8">
          <h3 className="flex items-center gap-3 text-purple-400 text-sm font-bold uppercase tracking-[3px] mb-6">
            <Camera size={20} /> 03. CREATOR VERTICAL
          </h3>

          <div className="space-y-4">
            <select className="w-full bg-white/10 border border-white/20 text-white rounded-2xl px-5 py-3">
              <option>Individual Content Creator</option>
            </select>

            <select className="w-full bg-white/10 border border-white/20 text-white rounded-2xl px-5 py-3">
              <option>Platform Focus: TikTok / Reels</option>
            </select>
          </div>
        </div>

        {/* Audience */}
        <div className="bg-white/10 backdrop-blur-3xl border border-amber-400/30 rounded-3xl p-8">
          <h3 className="flex items-center gap-3 text-amber-400 text-sm font-bold uppercase tracking-[3px] mb-6">
            <Target size={20} /> 04. AUDIENCE CALIBRATION
          </h3>

          <select className="w-full bg-white/10 border border-white/20 text-white rounded-2xl px-5 py-3 mb-6">
            <option>Luxury & Lifestyle</option>
          </select>

          <div className="flex gap-3">
            {['#FFD700', '#00F0FF', '#C026FF', '#00FFCC'].map((color) => (
              <div
                key={color}
                className="w-8 h-8 rounded-xl border border-white/30"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>

      </div>

      {/* BUTTON */}
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center">
        <button
          onClick={handleDeployment}
          disabled={loading}
          className="px-20 py-6 bg-gradient-to-r from-amber-400 via-cyan-400 to-purple-500 text-black font-black uppercase rounded-2xl flex items-center gap-3"
        >
          {loading ? (
            <>DEPLOYING NEURAL DNA <Sparkles className="animate-spin" size={20} /></>
          ) : (
            <>GENERATE BRAND DNA <ChevronRight size={22} /></>
          )}
        </button>

        <div className="mt-5 flex items-center gap-2 text-white/60">
          <ShieldCheck size={16} />
          <span className="text-xs font-mono tracking-widest">
            NEURAL_IDENTITY_v4.2 • SECURE
          </span>
        </div>
      </div>

    </div>
  );
}