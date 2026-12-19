// app/marketing/page.tsx
'use client';

import { BRAND_LOGO_URL } from '@/lib/brandLogo';
import { PRODUCT_NAME } from "@/lib/brand";
import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { CLAIMS } from '@/lib/claims';
import { Zap, Rocket, Crown, ArrowRight, Shield, BrainCircuit, TrendingUp, Globe } from 'lucide-react';

const BG = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/25.jpg';
const LOGO = BRAND_LOGO_URL;

export default function LandingPage() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden" style={{ fontFamily: "'Prism-Web', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url('${BG}')` }} />
      <div className="fixed inset-0 -z-10 bg-black/55" />

      {/* Nav */}
      <nav className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-10 py-4 bg-black/30 backdrop-blur-md border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-white/20">
            <Image src={LOGO} alt="MAA" fill className="object-cover" />
          </div>
          <span className="text-white font-black text-sm uppercase tracking-[0.2em]">{PRODUCT_NAME}</span>
        </div>
        <div className="flex items-center gap-4">
          {/* Added 2026-09-24. The Google for Startups review asked for company
              and team information on the site; a page a reviewer cannot reach
              from the homepage does not count as being on the site. */}
          <Link href="/about" className="text-white/60 hover:text-white text-xs font-bold uppercase tracking-widest transition-colors">About</Link>
          <Link href="/login" className="text-white/60 hover:text-white text-xs font-bold uppercase tracking-widest transition-colors">Sign In</Link>
          <Link href="/login?earlyAccess=1" className="px-5 py-2 text-black text-xs font-black uppercase tracking-widest rounded-lg transition-all" style={{ background: 'linear-gradient(135deg, #C9A84C, #f0cc70)' }}>Early Access</Link>
          <Link href="/auth/signup/plan-selection" className="px-6 py-2 bg-[#A855F7] text-white text-xs font-black uppercase tracking-widest rounded-lg hover:bg-[#9333EA] transition-all">Get Started</Link>
        </div>
      </nav>

      {/* Hero */}
      <div className="relative z-10 flex flex-col items-center justify-center min-h-screen px-8 pt-20 pb-16">
        <div className="flex items-center gap-2 px-4 py-1.5 bg-[#A855F7]/20 border border-[#A855F7]/40 rounded-full mb-8">
          <BrainCircuit size={12} className="text-[#A855F7] animate-pulse" />
          <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-[#A855F7]">{CLAIMS.aiModels} AI Models &middot; MENA-Calibrated</span>
        </div>

        <h1 className="text-center text-7xl font-black italic tracking-tighter text-white leading-none mb-6 max-w-5xl">
          The Autonomous<br />
          <span className="text-[#A855F7]">Marketing OS</span><br />
          Built to Win
        </h1>

        <p className="text-center text-[#DDD6FE]/70 text-lg max-w-2xl leading-relaxed mb-10">
          Strategy Engine. Intelligence Hub. Vision Lab. War Room. One autonomous system that plans, creates, executes, and optimizes your marketing.
        </p>

        {/* CTA buttons */}
        <div className="flex flex-wrap items-center justify-center gap-4 mb-16">
          <Link href="/auth/signup/plan-selection" className="flex items-center gap-2 px-10 py-4 bg-[#A855F7] text-white font-black uppercase tracking-widest text-sm rounded-xl hover:bg-[#9333EA] transition-all shadow-[0_0_40px_rgba(168,85,247,0.4)]">
            Request Early Access <ArrowRight size={16} />
          </Link>
          <Link href="/login?earlyAccess=1" className="flex items-center gap-2 px-8 py-4 text-black font-black uppercase tracking-widest text-sm rounded-xl transition-all shadow-[0_0_30px_rgba(201,168,76,0.35)]" style={{ background: 'linear-gradient(135deg, #C9A84C, #f0cc70)' }}>
            &#10022; Early Access
          </Link>
          <Link href="/login" className="flex items-center gap-2 px-8 py-4 bg-white/10 border border-white/25 text-white font-black uppercase tracking-widest text-sm rounded-xl hover:bg-white/20 transition-all">
            Sign In
          </Link>
        </div>

        {/* Feature cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 w-full max-w-5xl">
          {[
            { icon: <Zap size={20} />, title: 'Strategy Engine', desc: 'Deep 90-day marketing plans generated in 60 seconds' },
            { icon: <BrainCircuit size={20} />, title: 'Intelligence Hub', desc: 'Real-time market trends, competitor analysis, prediction' },
            { icon: <TrendingUp size={20} />, title: 'Vision Lab', desc: 'AI creative scoring and auto-optimized content generation' },
            { icon: <Globe size={20} />, title: 'War Room', desc: 'Live KPI command center with autonomous alert scoring' },
          ].map(({ icon, title, desc }) => (
            <div key={title} className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-5 hover:bg-white/12 transition-all">
              <div className="text-[#A855F7] mb-3">{icon}</div>
              <h3 className="text-xs font-black uppercase tracking-widest text-white mb-2">{title}</h3>
              <p className="text-[11px] text-white/50 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>

        {/* Pricing tease */}
        <div className="mt-16 flex items-center gap-8">
          {[
            { name: 'Creator', price: '$399', icon: <Zap size={14} /> },
            { name: 'Growth', price: '$799', icon: <Rocket size={14} /> },
            { name: 'Pro', price: '$1,899', icon: <Crown size={14} /> },
          ].map(({ name, price, icon }) => (
            <div key={name} className="flex items-center gap-2 text-white/40 text-xs">
              <span className="text-[#A855F7]">{icon}</span>
              <span className="font-bold">{name}</span>
              <span className="font-mono text-[#A855F7]">{price}/mo</span>
            </div>
          ))}
          <Link href="/auth/signup/plan-selection" className="text-[#A855F7] text-xs font-bold hover:underline">View all plans</Link>
        </div>

        <div className="mt-10 flex items-center gap-3 text-white/25">
          <Shield size={12} />
          <span className="text-[9px] font-mono uppercase tracking-[0.4em]">3 days of early access &middot; No credit card required &middot; Limited-time offer</span>
        </div>

        <div className="mt-4 flex items-center gap-4 text-white/20 text-[9px] uppercase tracking-[0.3em]">
          <Link href="/about" className="hover:text-white/50 transition-colors">About</Link>
          <span>&middot;</span>
          <Link href="https://www.biaaai.com/privacy" target="_blank" rel="noopener noreferrer" className="hover:text-[#C9A84C] transition-colors">Privacy Policy</Link>
          <span>&middot;</span>
          <Link href="/terms" className="hover:text-white/50 transition-colors">Terms</Link>
        </div>
      </div>
    </div>
  );
}
