'use client';

import React from 'react';
import { Eye, Image as ImageIcon, Sparkles, SlidersHorizontal, CheckCircle2 } from 'lucide-react';

export default function VisionLab() {
  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 overflow-hidden bg-black text-white">
      
      {/* 🖼️ BACKGROUND LAYER (LAYER 1) - UPDATED BG LINK */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale-[0.2]"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/31.jpg')" }}
      />
      
      {/* 🚀 CONTENT LAYER - Scaled to 85% for "Zoom Out" effect */}
      <div className="relative z-10 w-full max-w-[1600px] mx-auto flex flex-col h-full gap-6 transform scale-[0.85] origin-top">
        
        {/* HEADER SECTION */}
        <div className="flex justify-between items-center border-b border-white/10 pb-4">
          <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3">
            <Eye className="text-pink-400"/> Vision Lab
          </h1>
          <button className="px-6 py-2 bg-pink-600 text-white rounded-full text-xs font-bold uppercase hover:bg-pink-500 transition-all shadow-[0_0_15px_rgba(236,72,153,0.4)]">
            Upload Creative
          </button>
        </div>

        <div className="flex flex-col lg:flex-row gap-6 h-full">
          
          {/* Main Preview Area - Fully Transparent, No Blur */}
          <div className="flex-1 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col relative shadow-[0_0_30px_rgba(0,0,0,0.3)]">
            <div className="absolute top-4 right-4 bg-transparent border border-pink-500/30 px-3 py-1 rounded-full text-[10px] font-mono flex items-center gap-2 text-pink-400">
              <Sparkles size={12} className="animate-pulse"/> AI Analyzing
            </div>
            
            <div className="flex-1 border border-dashed border-white/20 rounded-2xl bg-transparent flex items-center justify-center relative overflow-hidden group">
               {/* Placeholder for uploaded image */}
               <ImageIcon size={64} className="text-white/10" />
               <div className="absolute inset-0 bg-gradient-to-t from-pink-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
               
               {/* ⚡ Scanning line animation - Fully Visible */}
               <div className="absolute top-0 left-0 w-full h-1 bg-pink-500 shadow-[0_0_15px_rgba(236,72,153,1)] animate-[scan_3s_ease-in-out_infinite] z-20" />
            </div>
          </div>

          {/* Analysis Panel */}
          <div className="w-full lg:w-96 flex flex-col gap-6">
            
            {/* Scores Card - Fully Transparent */}
            <div className="bg-transparent border border-white/10 rounded-3xl p-6 shadow-[0_0_20px_rgba(0,0,0,0.2)]">
              <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-4 flex items-center gap-2">
                <SlidersHorizontal size={14}/> Creative Scoring
              </h3>
              <div className="space-y-4">
                {[
                  { metric: 'Attention Capture', score: 92 },
                  { metric: 'Brand Consistency', score: 85 },
                  { metric: 'Text Readability', score: 76 }
                ].map((s, i) => (
                  <div key={i}>
                    <div className="flex justify-between text-xs mb-1 font-mono uppercase tracking-tighter">
                      <span>{s.metric}</span>
                      <span className="text-pink-400 font-bold">{s.score}/100</span>
                    </div>
                    <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-pink-500" style={{ width: `${s.score}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recommendations Card - Fully Transparent */}
            <div className="flex-1 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col shadow-[0_0_20px_rgba(0,0,0,0.2)]">
              <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-4">AI Recommendations</h3>
              <div className="space-y-3 flex-1 overflow-y-auto pr-2 scrollbar-hide">
                {[
                  'Increase contrast on the main CTA button by 15%.',
                  'Subject face is positioned too low; move up 50px for optimal eye-tracking.',
                  'Color palette aligns well with "Growth" emotional triggers.'
                ].map((rec, i) => (
                  <div key={i} className="flex gap-3 bg-white/5 p-3 rounded-xl border border-white/5 hover:border-pink-500/20 transition-all">
                    <CheckCircle2 size={16} className="text-pink-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-white/70 leading-relaxed italic">{rec}</p>
                  </div>
                ))}
              </div>
              <button className="w-full mt-4 py-3 bg-transparent hover:bg-pink-500/10 border border-white/20 hover:border-pink-500/40 rounded-xl text-xs font-bold uppercase tracking-widest transition-all">
                Auto-Fix Creative
              </button>
            </div>

          </div>
        </div>
      </div>

      {/* Animation Definition */}
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes scan { 
          0% { top: 0; } 
          50% { top: 100%; } 
          100% { top: 0; } 
        }
      `}} />
    </div>
  );
}