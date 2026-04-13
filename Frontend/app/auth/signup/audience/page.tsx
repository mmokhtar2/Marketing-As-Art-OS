'use client';

import React from 'react';
import { Target, Users, ArrowRight, ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function AudiencePage() {
  const router = useRouter();

  return (
    // Fixed height h-screen and overflow-hidden ensures 0 scrolling
    <div 
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent flex flex-col items-center justify-center"
      style={{ fontFamily: "'Sleek Glass', sans-serif" }}
    >
      {/* BACKGROUND - FULL FRAME */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/2.jpg')",
        }}
      />
      
      {/* GRID OVERLAY */}
      <div className="absolute inset-0 z-10 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:50px_50px]" />

      {/* CONTENT CONTAINER - SCALED DOWN (ZOOM OUT) TO FIT 100% VH */}
      <div className="relative z-20 w-full max-w-[1400px] flex flex-col items-center justify-center h-full py-6 transition-transform scale-90 md:scale-[0.80] lg:scale-90">
        
        {/* HEADER - Compacted to save vertical space */}
        <div className="text-center mb-8">
          <h1 className="text-5xl font-black text-[#F8FAFC] tracking-[0.3em] drop-shadow-2xl italic uppercase">
            Audience
          </h1>
          <p className="text-[#A855F7] text-xs tracking-[0.5em] mt-2 font-bold uppercase">
            Neural Targeting System // Stage 03
          </p>
        </div>

        {/* NAVIGATION - BACK */}
        <button
          onClick={() => router.push('/onboarding/ecosystem-connect')}
          className="absolute top-0 left-10 flex items-center gap-3 text-[#F8FAFC] hover:text-[#A855F7] transition-all uppercase text-[10px] tracking-widest font-black group px-4 py-2 bg-white/10 backdrop-blur-md rounded-full border border-white/20"
        >
          <ArrowLeft size={14} />
          Back
        </button>

        {/* MAIN PANEL AREA - Wide Gap for Zoom-out feel */}
        <div className="flex flex-col md:flex-row justify-between items-stretch w-full gap-12 md:gap-[15vw]">
          
          {/* LEFT CARD: Inputs */}
          <div className="flex-1 max-w-[420px] bg-white/10 backdrop-blur-xl border-2 border-[#A855F7]/30 rounded-[2.5rem] p-8 shadow-2xl">
            <div className="flex items-center gap-4 mb-8">
              <div className="p-2 bg-[#A855F7] rounded-xl shadow-[0_0_15px_#A855F7]">
                <Target className="text-white" size={24} />
              </div>
              <h2 className="text-xl font-black text-[#F8FAFC] uppercase tracking-tighter italic">
                Audience_Target
              </h2>
            </div>

            <div className="space-y-6">
              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Primary_Segment</label>
                <select className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase focus:border-[#A855F7] outline-none appearance-none rounded-t-lg">
                  <option className="bg-[#581C87]">High-Net-Worth Individuals</option>
                  <option className="bg-[#581C87]">Tech-Forward Enterprise</option>
                </select>
              </div>

              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Geographic_Zone</label>
                <input
                  type="text"
                  placeholder="DUBAI, UAE // GLOBAL"
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase placeholder:text-[#F8FAFC]/30 outline-none rounded-t-lg"
                />
              </div>

              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Psychographic_Nodes</label>
                <textarea
                  rows={2}
                  placeholder="INPUT_NEURAL_DATA..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase placeholder:text-[#F8FAFC]/30 outline-none resize-none rounded-t-lg"
                />
              </div>
            </div>
          </div>

          {/* RIGHT CARD: Preview */}
          <div className="flex-1 max-w-[420px] bg-white/10 backdrop-blur-xl border-2 border-[#F8FAFC]/20 rounded-[2.5rem] p-8 flex flex-col justify-between shadow-2xl">
            <div className="text-center mt-4">
              <div className="relative w-24 h-24 mx-auto mb-6">
                <div className="absolute inset-0 border-t-4 border-[#A855F7] rounded-full animate-spin shadow-[0_0_20px_#A855F7]" />
                <Users className="w-full h-full p-7 text-[#A855F7]/60" />
              </div>
              <h3 className="text-[#F8FAFC] font-black text-xl uppercase tracking-tighter italic mb-3">
                Neural_Preview
              </h3>
              <p className="text-[10px] text-[#E9D5FF] font-bold tracking-widest uppercase opacity-70">
                System ready. Data nodes synced for clustering.
              </p>
            </div>

            <button
              onClick={() => router.push('/the-war-room')}
              className="group relative w-full overflow-hidden bg-[#A855F7] p-5 mt-6 rounded-xl shadow-lg transition-all active:scale-95"
            >
              <div className="absolute inset-0 w-0 bg-white group-hover:w-full transition-all duration-500 ease-out z-0" />
              <div className="relative z-10 flex items-center justify-between text-white group-hover:text-[#581C87] font-black uppercase text-xs tracking-[0.3em]">
                <span>Initialize Core</span>
                <ArrowRight size={18} className="group-hover:translate-x-2 transition-transform" />
              </div>
            </button>
          </div>

        </div>

        {/* FOOTER */}
        <div className="mt-12">
          <p className="text-[#581C87] text-[9px] font-black uppercase tracking-[1em] opacity-60">
            MAA // Industrial_Sleek_v3
          </p>
        </div>
      </div>
    </div>
  );
}