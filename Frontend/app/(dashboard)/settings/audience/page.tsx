'use client';

import React, { useState } from 'react';
import { Target, Users, ArrowRight, ArrowLeft, RefreshCcw, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function UpdateAudiencePage() {
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);

  const handleUpdate = () => {
    setIsUpdating(true);
    setTimeout(() => {
      router.push('/dashboard');
    }, 1500);
  };

  return (
    <div className="fixed inset-0 h-screen w-full overflow-hidden bg-black font-sans">
      {/* Background with tactical grid */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center opacity-30"
        style={{
          backgroundImage: "url('/assets/dna.jpg')",
          filter: 'grayscale(1) brightness(0.5)',
        }}
      />
      
      <div className="absolute inset-0 z-10 bg-[linear-gradient(rgba(255,184,0,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,184,0,0.02)_1px,transparent_1px)] bg-[size:50px_50px]" />
      <div className="absolute inset-0 z-10 bg-gradient-to-br from-black via-transparent to-black/90" />

      {/* NAVIGATION - BACK */}
      <button
        onClick={() => router.back()}
        className="absolute top-12 left-10 z-30 flex items-center gap-3 text-white/30 hover:text-white transition-colors uppercase text-[10px] tracking-[0.3em] font-black group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
        Abort Recalibration
      </button>

      {/* HEADER */}
      <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 text-center w-full">
        <h1 className="text-6xl font-black text-white tracking-[0.4em] italic uppercase">
          TARGET <span className="text-[#FFB800]">SHIFT</span>
        </h1>
        <p className="text-[#FFB800] text-[10px] tracking-[0.5em] mt-3 font-mono font-black animate-pulse">
          AUDIENCE RE-CALIBRATION PROTOCOL // SECURE_UPDATE
        </p>
      </div>

      <div className="absolute inset-0 z-20 flex justify-center items-center gap-12 px-10">
        
        {/* LEFT PANEL: ACTIVE TARGETING */}
        <div className="w-[450px] bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-[40px] p-10 shadow-[0_0_50px_rgba(0,0,0,0.5)]">
          <div className="flex items-center gap-4 mb-10">
            <div className="p-3 bg-[#FFB800]/10 rounded-2xl">
              <Target className="text-[#FFB800]" size={24} />
            </div>
            <h2 className="text-xl font-black text-white uppercase tracking-tighter">
              Recalibrate <span className="text-[#FFB800]">Nodes</span>
            </h2>
          </div>

          <div className="space-y-8">
            <div className="group">
              <label className="text-[10px] text-[#FFB800] font-black uppercase mb-3 block tracking-widest font-mono">
                Current_Segment_Focus
              </label>
              <select className="w-full bg-black border border-white/10 p-5 text-white text-[11px] font-black uppercase focus:border-[#FFB800] outline-none transition-all appearance-none cursor-pointer hover:bg-white/5">
                <option>High-Net-Worth Individuals (HNWI)</option>
                <option>Tech-Forward Enterprise</option>
                <option>Gen-Z Digital Natives</option>
                <option>Mass-Market Retail</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-[#FFB800] font-black uppercase mb-3 block tracking-widest font-mono">
                Update_Geographic_Zone
              </label>
              <input
                type="text"
                placeholder="DUBAI, UAE // GLOBAL"
                className="w-full bg-black border border-white/10 p-5 text-white text-[11px] font-black uppercase placeholder:opacity-20 focus:border-[#FFB800] outline-none transition-all"
              />
            </div>

            <div>
              <label className="text-[10px] text-[#FFB800] font-black uppercase mb-3 block tracking-widest font-mono">
                Market_Pain_Points (Live Edit)
              </label>
              <textarea
                rows={4}
                placeholder="LACK_OF_AI_INTEGRATION, MANUAL_SCALING_ISSUES..."
                className="w-full bg-black border border-white/10 p-5 text-white text-[11px] font-black uppercase placeholder:opacity-20 focus:border-[#FFB800] outline-none transition-all resize-none"
              />
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: LIVE STATUS */}
        <div className="w-[400px] flex flex-col gap-6">
          <div className="bg-gradient-to-b from-[#FFB800]/10 to-transparent backdrop-blur-xl border border-[#FFB800]/20 rounded-[40px] p-10 flex flex-col justify-between min-h-[500px]">
            <div className="text-center mt-12">
              <div className="relative w-32 h-32 mx-auto mb-8">
                <div className="absolute inset-0 border-t-2 border-[#FFB800] rounded-full animate-spin" />
                <div className="absolute inset-4 border-b-2 border-white/20 rounded-full animate-pulse" />
                <Users className="w-full h-full p-8 text-white/40" />
              </div>

              <h3 className="text-white font-black text-xl uppercase tracking-widest mb-4 italic">
                Neural <span className="text-[#FFB800]">Preview</span>
              </h3>

              <p className="text-[10px] text-white/40 font-mono tracking-widest uppercase leading-loose max-w-[280px] mx-auto">
                Audience clusters will be re-indexed across all active campaign nodes upon deployment.
              </p>
            </div>

            <button
              onClick={handleUpdate}
              className="group relative w-full overflow-hidden bg-white p-6 mt-10 transition-all duration-500 rounded-2xl"
            >
              <div className="relative z-10 flex items-center justify-between text-black font-black uppercase text-[12px] tracking-[0.3em]">
                <span>{isUpdating ? "Syncing..." : "Commit Changes"}</span>
                {isUpdating ? <RefreshCcw size={18} className="animate-spin" /> : <ArrowRight className="group-hover:translate-x-2 transition-transform" size={18} />}
              </div>
            </button>
            
            <div className="mt-6 flex items-center justify-center gap-2 text-white/20">
               <ShieldCheck size={14} />
               <span className="text-[9px] font-mono tracking-[0.2em]">NEURAL_ENCRYPTION_ACTIVE</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}