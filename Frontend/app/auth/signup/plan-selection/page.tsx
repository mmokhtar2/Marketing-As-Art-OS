'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Check, Zap, Rocket, Crown, ShieldCheck } from 'lucide-react';
import Image from 'next/image';

const plans = [
  {
    name: "Creator Plan",
    price: "299",
    theme: "#A855F7",
    icon: <Zap size={18} />,
    features: ["AI Strategy Engine", "100 Content Credits", "6-Month Roadmap", "Llama-3.3 Engine", "Market Positioning"],
    position: "left"
  },
  {
    name: "Growth Plan",
    price: "499",
    theme: "#A855F7",
    icon: <Rocket size={18} />,
    features: ["Growth Prediction", "500 Content Credits", "Viral Insights Panel", "DeepSeek-V3.2 Engine", "NLP Clustering"],
    position: "center"
  },
  {
    name: "PRO Card",
    price: "1,500",
    theme: "#A855F7",
    icon: <Crown size={22} />,
    popular: true,
    features: ["Optimization Engine", "Unlimited Content", "Full API Access", "NVIDIA H100 Access", "Neural Architect"],
    position: "right"
  }
];

export default function PlanSelectionPage() {
  const router = useRouter();

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Prism-Web', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/20.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Main Interface - Centered Content, Zero Blur */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="w-full max-w-7xl flex flex-col items-center justify-center">
          
          {/* Header */}
          <div className="flex items-center gap-6 mb-12 border-l-[3px] border-[#A855F7] pl-10">
            <div className="relative w-16 h-16 shrink-0">
              <Image 
                src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg" 
                alt="MAA Icon" 
                fill 
                className="rounded-lg object-cover border border-white/20" 
              />
            </div>
            <div className="flex flex-col">
              <h1 className="text-5xl font-black text-[#F8FAFC] italic tracking-tighter uppercase leading-none">
                Marketing As Art
              </h1>
              <p className="text-[#A855F7] font-mono text-[12px] tracking-[0.9em] uppercase mt-2">
                Right Move. Right Time. Every Time.
              </p>
            </div>
          </div>

          {/* 3 Cards Grid - Zero Blur, Bright and Clean */}
          <div className="grid grid-cols-3 gap-6 w-full items-stretch">
            {plans.map((plan, index) => (
              <div 
                key={plan.name} 
                className={`relative flex flex-col p-8 bg-white/10 border border-white/20 transition-all duration-700 ${
                  plan.price === "499" ? 'ring-2 ring-[#A855F7] shadow-xl' : ''
                }`}
                style={{ 
                  borderTop: `3px solid ${plan.theme}`,
                }}
              >
                {plan.price === "499" && (
                  <div className="absolute -top-3 left-1/2 transform -translate-x-1/2 bg-[#A855F7] text-white text-[8px] font-black uppercase tracking-wider px-3 py-1">
                    RECOMMENDED
                  </div>
                )}
                
                <div className="flex justify-between items-center mb-8">
                  <span className="text-[9px] font-black uppercase tracking-[5px] text-[#DDD6FE]/60">
                    {plan.name}
                  </span>
                  <div style={{ color: plan.theme }}>
                    {plan.icon}
                  </div>
                </div>

                <div className="mb-8">
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-7xl font-black text-[#F8FAFC] italic tracking-tighter">
                      {plan.price}
                    </h2>
                    <span className="text-[11px] font-bold text-[#DDD6FE] uppercase tracking-[2px]">AED</span>
                  </div>
                  {plan.price === "499" && (
                    <p className="text-[8px] text-[#A855F7] font-mono uppercase tracking-wider mt-1">MOST POPULAR</p>
                  )}
                </div>

                <ul className="space-y-3 mb-10 flex-1">
                  {plan.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-3 text-[9px] font-bold text-[#DDD6FE]/70 uppercase tracking-tighter">
                      <Check size={12} style={{ color: plan.theme }} className="shrink-0" /> {f}
                    </li>
                  ))}
                </ul>

                <div className="space-y-3">
                  <button 
                    onClick={() => router.push('/auth/signup/brand-dna')}
                    className={`w-full py-4 font-black uppercase tracking-[0.3em] text-[10px] transition-all ${
                      plan.price === "499" 
                        ? 'bg-[#A855F7] text-white hover:bg-[#9333EA]' 
                        : 'bg-white/20 text-[#F8FAFC] hover:bg-white/30'
                    }`}
                  >
                    Select Protocol
                  </button>
                  <button 
                    onClick={() => router.push('/auth/signup/brand-dna')}
                    className="w-full py-3 border border-white/20 text-[#DDD6FE]/50 font-black uppercase tracking-[0.2em] text-[8px] hover:text-[#F8FAFC] hover:border-white/40 transition-all"
                  >
                    Start Trial
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="mt-12 flex items-center gap-8 opacity-40">
            <ShieldCheck size={16} className="text-[#A855F7]" />
            <span className="text-[8px] font-black uppercase tracking-[12px] text-[#F8FAFC]">
              NEURAL_ENCRYPTION_V4.2
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}