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
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ fontFamily: "'Organic-Synth', sans-serif" }}
    >
      {/* Background - Full frame cover, no darkness, no filter */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/17.jpg')",
        }}
      />

      {/* ZOOMED-OUT WRAPPER (scale 0.67) + SEPARATED CARDS IN DIFFERENT SIDES OF THE FRAME */}
      <div className="absolute inset-0 z-20 flex items-center justify-center scale-[0.67] origin-center">
        <div className="relative w-[1600px] h-[900px]">

          {/* HEADER - Top center */}
          <div className="absolute top-10 left-1/2 -translate-x-1/2 text-center">
            <div className="flex items-center justify-center gap-4 mb-4">
              <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-[#F97316]/30">
                <Image src="/Icons/ll.jpg" alt="" fill className="object-cover" />
              </div>
              <div>
                <p className="text-[#F97316] text-xs font-bold tracking-[4px] uppercase">
                  MARKETING AS ART
                </p>
                <h1 className="text-6xl font-bold text-[#FFF7ED]">
                  BRAND DNA
                </h1>
              </div>
            </div>
            <p className="text-[#FFEDD5] max-w-md mx-auto">
              We don&apos;t spray and pray. We paint with precision — and win with certainty.
            </p>
          </div>

          {/* CARD 01 - Top Left */}
          <div className="absolute top-[160px] left-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#F97316]/30 rounded-3xl p-8">
              <h3 className="flex items-center gap-3 text-[#F97316] text-sm font-bold uppercase tracking-[3px] mb-6">
                <Fingerprint size={20} /> 01. VISUAL DNA
              </h3>
              <div className="space-y-5">
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 rounded-2xl px-5 py-3 text-[#FFF7ED]"
                />
                <input
                  type="text"
                  value={slogan}
                  onChange={(e) => setSlogan(e.target.value)}
                  className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 rounded-2xl px-5 py-3 text-[#FFF7ED]"
                />
              </div>
            </div>
          </div>

          {/* CARD 03 - Top Right */}
          <div className="absolute top-[160px] right-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#7C2D12]/30 rounded-3xl p-8">
              <h3 className="flex items-center gap-3 text-[#FFEDD5] text-sm font-bold uppercase tracking-[3px] mb-6">
                <Camera size={20} /> 03. CREATOR VERTICAL
              </h3>
              <div className="space-y-4">
                <select className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3">
                  <option>Individual Content Creator</option>
                </select>
                <select className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3">
                  <option>Platform Focus: TikTok / Reels</option>
                </select>
              </div>
            </div>
          </div>

          {/* CARD 02 - Bottom Left */}
          <div className="absolute bottom-[160px] left-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#7C2D12]/30 rounded-3xl p-8">
              <h3 className="flex items-center gap-3 text-[#FFEDD5] text-sm font-bold uppercase tracking-[3px] mb-6">
                <UploadCloud size={20} /> 02. DNA INGESTION
              </h3>
              <div
                onClick={() => document.getElementById('dna-file')?.click()}
                className="border-2 border-dashed border-[#FFF7ED]/30 rounded-3xl p-10 text-center cursor-pointer"
              >
                <input id="dna-file" type="file" className="hidden" onChange={handleFileUpload} />
                <Zap size={40} className="mx-auto mb-4 text-[#F97316]" />
                <p className="text-[#FFF7ED] text-sm">
                  {fileName || "Drop Brand Guidelines / Media Kit"}
                </p>
              </div>
            </div>
          </div>

          {/* CARD 04 - Bottom Right */}
          <div className="absolute bottom-[160px] right-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#F97316]/30 rounded-3xl p-8">
              <h3 className="flex items-center gap-3 text-[#F97316] text-sm font-bold uppercase tracking-[3px] mb-6">
                <Target size={20} /> 04. AUDIENCE CALIBRATION
              </h3>
              <select className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3 mb-6">
                <option>Luxury & Lifestyle</option>
              </select>
              <div className="flex gap-3">
                {['#F97316', '#FFEDD5', '#7C2D12', '#FFF7ED'].map((color) => (
                  <div
                    key={color}
                    className="w-8 h-8 rounded-xl border border-[#FFF7ED]/30"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* BUTTON - Bottom center */}
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center">
            <button
              onClick={handleDeployment}
              disabled={loading}
              className="px-24 py-6 bg-[#F97316] text-[#FFF7ED] font-black uppercase rounded-2xl flex items-center gap-3 shadow-[0_15px_40px_rgba(249,115,22,0.4)]"
            >
              {loading ? (
                <>DEPLOYING NEURAL DNA <Sparkles className="animate-spin" size={20} /></>
              ) : (
                <>GENERATE BRAND DNA <ChevronRight size={22} /></>
              )}
            </button>
            <div className="mt-5 flex items-center gap-2 text-[#7C2D12]/80">
              <ShieldCheck size={16} />
              <span className="text-xs font-mono tracking-widest">
                NEURAL_IDENTITY_v4.2 • SECURE
              </span>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}