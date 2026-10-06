'use client';

import React, { useState } from 'react';
import { Target, Users, ArrowRight, ArrowLeft, RefreshCcw, ShieldCheck, Menu } from 'lucide-react';
import { RoadmapLabel } from '@/components/maa';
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
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Rose-Glow', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/11.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#F43F5E]" />
        </div>
      </div>

      {/* NAVIGATION - BACK */}
      <button
        onClick={() => router.back()}
        className="absolute top-12 left-28 z-30 flex items-center gap-3 text-white/40 hover:text-white transition-colors uppercase text-[10px] tracking-[0.3em] font-black group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
        Abort Recalibration
      </button>

      {/* HEADER - Centered */}
      <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 text-center w-full">
        <RoadmapLabel feature="Whole screen" className="mb-3" />
        <h1 className="text-6xl font-black text-[#F1F5F9] tracking-[0.2em] italic uppercase">
          TARGET <span className="text-[#F43F5E]">SHIFT</span>
        </h1>
        <p className="text-[#F43F5E] text-[10px] tracking-[0.4em] mt-3 font-mono font-black animate-pulse">
          AUDIENCE RE-CALIBRATION PROTOCOL // SECURE_UPDATE
        </p>
      </div>

      <div className="absolute inset-0 z-20 flex justify-center items-center gap-12 px-10 pt-20">
        
        {/* LEFT PANEL: ACTIVE TARGETING - Minimum Blur */}
        <div className="w-[450px] bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-[40px] p-10">
          <div className="flex items-center gap-4 mb-10">
            <div className="p-3 bg-[#F43F5E]/20 rounded-2xl">
              <Target className="text-[#F43F5E]" size={24} />
            </div>
            <h2 className="text-xl font-black text-[#FFFFFF] uppercase tracking-tighter">
              Recalibrate <span className="text-[#F43F5E]">Nodes</span>
            </h2>
          </div>

          <div className="space-y-8">
            <div className="group">
              <label className="text-[10px] text-[#F43F5E] font-black uppercase mb-3 block tracking-widest font-mono">
                Current_Segment_Focus
              </label>
              <select className="w-full bg-white/10 border border-white/20 p-5 text-[#FFFFFF] text-[11px] font-black uppercase focus:border-[#F43F5E] outline-none transition-all appearance-none cursor-pointer hover:bg-white/15 rounded-xl">
                <option>High-Net-Worth Individuals (HNWI)</option>
                <option>Tech-Forward Enterprise</option>
                <option>Gen-Z Digital Natives</option>
                <option>Mass-Market Retail</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-[#F43F5E] font-black uppercase mb-3 block tracking-widest font-mono">
                Update_Geographic_Zone
              </label>
              <input
                type="text"
                placeholder="DUBAI, UAE // GLOBAL"
                className="w-full bg-white/10 border border-white/20 p-5 text-[#FFFFFF] text-[11px] font-black uppercase placeholder:opacity-30 focus:border-[#F43F5E] outline-none transition-all rounded-xl"
              />
            </div>

            <div>
              <label className="text-[10px] text-[#F43F5E] font-black uppercase mb-3 block tracking-widest font-mono">
                Market_Pain_Points (Live Edit)
              </label>
              <textarea
                rows={4}
                placeholder="LACK_OF_AI_INTEGRATION, MANUAL_SCALING_ISSUES..."
                className="w-full bg-white/10 border border-white/20 p-5 text-[#FFFFFF] text-[11px] font-black uppercase placeholder:opacity-30 focus:border-[#F43F5E] outline-none transition-all resize-none rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: LIVE STATUS - Minimum Blur */}
        <div className="w-[400px] flex flex-col gap-6">
          <div className="bg-gradient-to-b from-[#F43F5E]/20 to-transparent backdrop-blur-[2px] border border-[#F43F5E]/30 rounded-[40px] p-10 flex flex-col justify-between min-h-[500px]">
            <div className="text-center mt-12">
              <div className="relative w-32 h-32 mx-auto mb-8">
                <div className="absolute inset-0 border-t-2 border-[#F43F5E] rounded-full animate-spin" />
                <div className="absolute inset-4 border-b-2 border-white/20 rounded-full animate-pulse" />
                <Users className="w-full h-full p-8 text-white/40" />
              </div>

              <h3 className="text-[#FFFFFF] font-black text-xl uppercase tracking-widest mb-4 italic">
                Neural <span className="text-[#F43F5E]">Preview</span>
              </h3>

              <p className="text-[10px] text-[#FFE4E6]/60 font-mono tracking-widest uppercase leading-loose max-w-[280px] mx-auto">
                Audience clusters will be re-indexed across all active campaign nodes upon deployment.
              </p>
            </div>

            <button
              onClick={handleUpdate}
              className="group relative w-full overflow-hidden bg-white p-6 mt-10 transition-all duration-500 rounded-2xl"
            >
              <div className="relative z-10 flex items-center justify-between text-[#9F1239] font-black uppercase text-[12px] tracking-[0.3em]">
                <span>{isUpdating ? "Syncing..." : "Commit Changes"}</span>
                {isUpdating ? <RefreshCcw size={18} className="animate-spin" /> : <ArrowRight className="group-hover:translate-x-2 transition-transform" size={18} />}
              </div>
            </button>
            
            <div className="mt-6 flex items-center justify-center gap-2 text-white/30">
               <ShieldCheck size={14} />
               <span className="text-[9px] font-mono tracking-[0.2em]">NEURAL_ENCRYPTION_ACTIVE</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}