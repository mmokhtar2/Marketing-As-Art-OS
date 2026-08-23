'use client';

// app/pending-review/page.tsx
// ─────────────────────────────────────────────────────────────────────────────
// ONBOARDING WELCOME CEREMONY
// Shown immediately after the user completes /swot-workspace.
// Displays MAA brand + user brand, welcome statement. There is no
// admin-approval gate in this product — this page is a cosmetic
// "finalizing your workspace" transition, not a wait state; the user's
// dashboard is already accessible.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';

// ── Constants ─────────────────────────────────────────────────────────────────
const MAA_LOGO =
  'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg';
const MAA_LOGO_SM =
  'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg';

// ── Types ─────────────────────────────────────────────────────────────────────
interface BrandData {
  name: string;
  logo: string | null;
  email: string;
}

// ── Particle definition ───────────────────────────────────────────────────────
interface Particle {
  id: number;
  x: number;
  y: number;
  size: number;
  dur: number;
  delay: number;
  opacity: number;
}

function generateParticles(count: number): Particle[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    x: Math.random() * 100,
    y: Math.random() * 100,
    size: 1 + Math.random() * 2,
    dur: 2.5 + Math.random() * 4,
    delay: Math.random() * 5,
    opacity: 0.15 + Math.random() * 0.55,
  }));
}

// ── Milestone data ────────────────────────────────────────────────────────────
const MILESTONES = [
  { label: 'Brand DNA Captured',               done: true  },
  { label: 'Audience Intelligence Mapped',     done: true  },
  { label: 'Competitive SWOT Generated',       done: true  },
  { label: 'Finalizing Workspace Setup',        done: false, active: true },
  { label: 'Credentials Activation',           done: false },
];

const CAPABILITY_TAGS = [
  '17 AI Models', '5-Layer ML', 'Arabic-Native', 'MENA-First',
  'Self-Improving', 'Science-Backed', 'WhatsApp-First', 'Closes Deals',
];

// ─────────────────────────────────────────────────────────────────────────────
export default function PendingReviewPage() {
  const [brand, setBrand] = useState<BrandData>({ name: '', logo: null, email: '' });
  const [phase, setPhase] = useState(0);
  const [particles] = useState<Particle[]>(() => generateParticles(55));

  // ── Load brand data ──────────────────────────────────────────────────────
  useEffect(() => {
    let resolvedName = '';
    let resolvedLogo: string | null = null;
    let resolvedEmail = '';

    // 1. sessionStorage (fastest — set during brand-dna and swot-workspace)
    try {
      const swotRaw = sessionStorage.getItem('maa_swot_data');
      if (swotRaw) {
        const swot = JSON.parse(swotRaw);
        if (swot.brand) resolvedName = swot.brand;
      }
      const dnaRaw = sessionStorage.getItem('maa_brand_data');
      if (dnaRaw) {
        const dna = JSON.parse(dnaRaw);
        if (dna.brand_name) resolvedName = dna.brand_name;
      }
      const logoRaw = sessionStorage.getItem('maa_brand_logo_preview');
      if (logoRaw) resolvedLogo = logoRaw;
    } catch { /* non-fatal */ }

    setBrand(prev => ({ ...prev, name: resolvedName, logo: resolvedLogo }));

    // 2. Supabase auth + user_profiles (authoritative source)
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      resolvedEmail = user.email ?? '';
      setBrand(prev => ({ ...prev, email: resolvedEmail }));

      supabase
        .from('user_profiles')
        .select('brand_name, logo_url')
        .eq('user_id', user.id)
        .single()
        .then(({ data }) => {
          if (data?.brand_name) setBrand(prev => ({ ...prev, name: data.brand_name }));
          if (data?.logo_url)   setBrand(prev => ({ ...prev, logo: data.logo_url }));
        });
    });

    // 3. Phased entrance animation
    const t1 = setTimeout(() => setPhase(1), 150);
    const t2 = setTimeout(() => setPhase(2), 650);
    const t3 = setTimeout(() => setPhase(3), 1200);
    const t4 = setTimeout(() => setPhase(4), 1800);
    const t5 = setTimeout(() => setPhase(5), 2300);
    return () => { [t1,t2,t3,t4,t5].forEach(clearTimeout); };
  }, []);

  // ── Brand initials (fallback if no logo) ────────────────────────────────
  const initials = brand.name
    ? brand.name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase()).join('')
    : '◆';

  // ── CSS animation string helper ─────────────────────────────────────────
  const fade = (n: number) => phase >= n
    ? { opacity: 1, transform: 'translateY(0px)', transition: 'opacity 0.9s ease, transform 0.9s ease' }
    : { opacity: 0, transform: 'translateY(28px)' };

  return (
    <>
      {/* ── Global keyframes injected once ──────────────────────────────── */}
      <style>{`
        @keyframes starFloat {
          0%,100% { opacity: var(--base-op,0.3); transform: translateY(0px) scale(1); }
          50%      { opacity: 1; transform: translateY(-6px) scale(1.4); }
        }
        @keyframes ringPulse {
          0%,100% { opacity: 0.08; transform: scale(1); }
          50%      { opacity: 0.22; transform: scale(1.04); }
        }
        @keyframes glowPulse {
          0%,100% { box-shadow: 0 0 30px rgba(139,92,246,0.35), 0 0 60px rgba(139,92,246,0.12); }
          50%      { box-shadow: 0 0 55px rgba(139,92,246,0.65), 0 0 110px rgba(139,92,246,0.25), 0 0 160px rgba(139,92,246,0.08); }
        }
        @keyframes cyanGlow {
          0%,100% { box-shadow: 0 0 25px rgba(6,182,212,0.30), 0 0 50px rgba(6,182,212,0.10); }
          50%      { box-shadow: 0 0 45px rgba(6,182,212,0.55), 0 0 90px rgba(6,182,212,0.20); }
        }
        @keyframes shimmer {
          0%,100% { background-position: 0% 50%;   }
          50%      { background-position: 100% 50%; }
        }
        @keyframes scanLine {
          0%   { top: -4px; }
          100% { top: 110%;  }
        }
        @keyframes dotBlink {
          0%,80%,100% { opacity: 0.1; }
          40%          { opacity: 1;   }
        }
        @keyframes connectorFlow {
          0%   { opacity: 0.2; transform: scaleY(1);     }
          50%  { opacity: 1;   transform: scaleY(1.02);  }
          100% { opacity: 0.2; transform: scaleY(1);     }
        }
        @keyframes tagIn {
          from { opacity: 0; transform: scale(0.85); }
          to   { opacity: 1; transform: scale(1);    }
        }
        @keyframes orbiting {
          from { transform: rotate(0deg) translateX(200px) rotate(0deg); }
          to   { transform: rotate(360deg) translateX(200px) rotate(-360deg); }
        }
        @keyframes reviewPing {
          0%   { transform: scale(1);    opacity: 1;   }
          70%  { transform: scale(2.2);  opacity: 0;   }
          100% { transform: scale(2.2);  opacity: 0;   }
        }

        .star-dot {
          position: absolute; border-radius: 50%; background: white;
          animation: starFloat var(--dur,3s) var(--delay,0s) infinite ease-in-out;
          opacity: var(--base-op,0.3);
        }
        .ring-circle {
          position: absolute; border-radius: 50%;
          border: 1px solid rgba(139,92,246,0.25);
          animation: ringPulse var(--rd,4s) var(--rdel,0s) infinite ease-in-out;
        }
        .maa-glow  { animation: glowPulse  3.5s ease-in-out infinite; }
        .cyan-glow { animation: cyanGlow   3s   ease-in-out infinite; }
        .gradient-text {
          background: linear-gradient(135deg, #C4B5FD 0%, #818CF8 30%, #67E8F9 60%, #A7F3D0 100%);
          background-size: 300% 300%;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          animation: shimmer 5s ease infinite;
        }
        .scan-line {
          position: absolute; left: 0; width: 100%; height: 1px;
          background: linear-gradient(90deg, transparent, rgba(139,92,246,0.5), transparent);
          animation: scanLine 5s linear infinite;
          pointer-events: none;
        }
        .dot-b { display:inline-block; animation: dotBlink 1.6s ease-in-out infinite; }
        .dot-b:nth-child(2) { animation-delay: 0.25s; }
        .dot-b:nth-child(3) { animation-delay: 0.50s; }
        .connector-beam { animation: connectorFlow 2.5s ease-in-out infinite; }
        .review-ping::before {
          content:''; position:absolute; inset:0; border-radius:50%;
          background: rgba(139,92,246,0.45);
          animation: reviewPing 2s cubic-bezier(0,0,0.2,1) infinite;
        }
        .tag-item { animation: tagIn 0.5s ease forwards; opacity:0; }
      `}</style>

      <div
        className="relative min-h-screen w-full overflow-x-hidden"
        style={{ fontFamily: "'Violet-Void', sans-serif", background: '#020810' }}
      >

        {/* ── BACKGROUND: image + layered gradients ──────────────────────── */}
        <div
          className="fixed inset-0 -z-30 bg-cover bg-center"
          style={{
            backgroundImage:
              "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/24.jpg')",
            filter: 'saturate(0.4) brightness(0.25)',
          }}
        />
        <div className="fixed inset-0 -z-20 bg-gradient-to-b from-[#020810]/90 via-[#040C1E]/70 to-[#020810]" />
        <div className="fixed inset-0 -z-10 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse 70% 60% at 50% 10%, rgba(139,92,246,0.08) 0%, transparent 70%)' }} />

        {/* ── STARS ──────────────────────────────────────────────────────── */}
        {particles.map(p => (
          <div
            key={p.id}
            className="star-dot"
            style={{
              width:  `${p.size}px`,
              height: `${p.size}px`,
              left:   `${p.x}%`,
              top:    `${p.y}%`,
              '--dur':     `${p.dur}s`,
              '--delay':   `${p.delay}s`,
              '--base-op': `${p.opacity}`,
            } as React.CSSProperties}
          />
        ))}

        {/* ── SCAN LINE ──────────────────────────────────────────────────── */}
        <div className="fixed inset-0 -z-5 overflow-hidden pointer-events-none">
          <div className="scan-line" />
        </div>

        {/* ── PULSING RINGS (centered behind hero) ───────────────────────── */}
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none -z-5" style={{ top: '20vh' }}>
          {[320, 520, 720, 940].map((sz, i) => (
            <div
              key={i}
              className="ring-circle absolute"
              style={{
                width: `${sz}px`, height: `${sz}px`,
                '--rd':  `${3 + i * 1.4}s`,
                '--rdel': `${i * 0.6}s`,
              } as React.CSSProperties}
            />
          ))}
        </div>

        {/* ── TOP-LEFT WORDMARK ─────────────────────────────────────────── */}
        <div className="fixed top-5 left-6 z-50 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full overflow-hidden border border-white/15 shadow-lg">
            <Image src={MAA_LOGO_SM} alt="MAA" width={36} height={36} className="object-cover" />
          </div>
          <div>
            <p className="text-white text-xs font-black uppercase tracking-[2px]">Marketing As Art</p>
            <p className="text-[#8B5CF6] text-[8px] font-mono tracking-[3px] uppercase">OS · Deep Tech · MENA</p>
          </div>
        </div>

        {/* ── TOP-RIGHT STATUS BADGE ────────────────────────────────────── */}
        <div className="fixed top-5 right-6 z-50">
          <div className="bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-[9px] font-mono px-3 py-1.5 rounded-full flex items-center gap-2 tracking-widest uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Onboarding Complete
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            MAIN CONTENT
        ══════════════════════════════════════════════════════════════════ */}
        <div className="relative z-10 min-h-screen flex flex-col items-center justify-center px-4 sm:px-6 py-28">

          {/* ── MAA LOGO (THE STAR) ─────────────────────────────────────── */}
          <div style={fade(1)} className="flex flex-col items-center mb-6">

            {/* Outer aura layers */}
            <div className="relative flex items-center justify-center">
              <div className="absolute w-56 h-56 rounded-full bg-[#8B5CF6]/6 blur-3xl" />
              <div className="absolute w-40 h-40 rounded-full bg-[#8B5CF6]/10 blur-2xl" />
              <div className="absolute w-28 h-28 rounded-full bg-[#8B5CF6]/15 blur-xl" />

              {/* Logo ring */}
              <div
                className="maa-glow relative w-28 h-28 rounded-full overflow-hidden border-[2.5px] border-[#8B5CF6]/70 shadow-2xl"
              >
                <Image src={MAA_LOGO} alt="Marketing As Art OS" fill className="object-cover" />
              </div>

              {/* Verified checkmark */}
              <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#8B5CF6] flex items-center justify-center border-2 border-[#020810] z-10 text-white text-xs font-black">
                ✓
              </div>
            </div>

            <p className="mt-4 text-white/40 text-[9px] font-mono tracking-[4px] uppercase">
              Marketing As Art OS
            </p>
            <p className="text-[#8B5CF6]/70 text-[8px] font-mono tracking-[3px] uppercase mt-0.5">
              Powered by 17 NVIDIA NIM Models
            </p>
          </div>

          {/* ── CONNECTOR BEAM ──────────────────────────────────────────── */}
          <div style={fade(2)} className="flex flex-col items-center mb-6">
            <div className="connector-beam w-px h-14 bg-gradient-to-b from-[#8B5CF6]/80 via-[#818CF8]/60 to-[#06B6D4]/60 relative">
              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 left-1/2 w-2 h-2 rounded-full bg-white/80 shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
            </div>
            <p className="text-[#06B6D4]/60 text-[8px] font-mono tracking-[4px] uppercase mt-2">
              Partnership Initiated
            </p>
          </div>

          {/* ── USER BRAND ──────────────────────────────────────────────── */}
          <div style={fade(2)} className="flex flex-col items-center mb-12">
            <div className="relative flex items-center justify-center">
              <div className="absolute w-44 h-44 rounded-full bg-[#06B6D4]/5 blur-3xl" />
              <div className="absolute w-32 h-32 rounded-full bg-[#06B6D4]/8 blur-2xl" />

              <div
                className="cyan-glow relative w-24 h-24 rounded-full overflow-hidden border-2 border-[#06B6D4]/60 shadow-xl"
                style={{ background: 'linear-gradient(135deg, #0D1B2A, #1a2a40)' }}
              >
                {brand.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={brand.logo}
                    alt={brand.name || 'Your Brand'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <span className="text-2xl font-black text-[#06B6D4] tracking-wider select-none">
                      {initials}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* A11Y FIX: this page rendered no <h1> at all — its title was an
                <h2>, and it was conditional on `brand.name`, so with no brand
                loaded the document had no top-level heading whatsoever. The
                heading is now unconditional with an honest fallback label. */}
            <h1 className="mt-5 text-3xl sm:text-4xl font-black text-white tracking-wide text-center max-w-xs">
              {brand.name || 'Brand profile'}
            </h1>
            <p className="text-[#06B6D4]/60 text-[9px] font-mono tracking-[3px] uppercase mt-2">
              Brand Intelligence Profile · Ready
            </p>
          </div>

          {/* ── MAIN STATEMENT CARD ─────────────────────────────────────── */}
          <div style={fade(3)} className="max-w-2xl w-full mb-8">
            <div className="relative overflow-hidden bg-white/[0.03] backdrop-blur-2xl border border-white/[0.08] rounded-3xl p-8 sm:p-10">

              {/* Card inner glow */}
              <div className="absolute inset-0 pointer-events-none"
                style={{ background: 'radial-gradient(ellipse 80% 60% at 50% 0%, rgba(139,92,246,0.07) 0%, transparent 70%)' }} />

              {/* Icon quartet */}
              <div className="flex items-center justify-center gap-6 sm:gap-8 mb-8">
                {['🧠', '🎯', '⚡', '🌐'].map((emoji, i) => (
                  <div key={i} className="flex flex-col items-center gap-1.5 opacity-80">
                    <span className="text-2xl">{emoji}</span>
                  </div>
                ))}
              </div>

              {/* Headline */}
              <p className="gradient-text text-center text-2xl sm:text-3xl font-black leading-tight mb-3 tracking-wide">
                Let&apos;s Build the Future
              </p>
              <p className="text-white/50 text-center text-xs font-mono tracking-[3px] uppercase mb-6">
                With Our Unique Deep Technology
              </p>

              {/* Divider */}
              <div className="flex items-center gap-3 mx-auto mb-6 max-w-xs">
                <div className="flex-1 h-px bg-gradient-to-r from-transparent to-[#8B5CF6]/40" />
                <div className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6]/60" />
                <div className="flex-1 h-px bg-gradient-to-l from-transparent to-[#8B5CF6]/40" />
              </div>

              {/* Core tagline */}
              <blockquote className="text-center mb-8">
                <p className="text-[#C4B5FD] text-base sm:text-lg font-light leading-relaxed italic">
                  &ldquo;Marketing As Art:
                </p>
                <p className="text-white text-base sm:text-xl font-bold leading-relaxed mt-1">
                  Where Marketing Becomes Art,<br />
                  <span className="text-[#8B5CF6]">and Results Become Certain.</span>
                </p>
                <p className="text-[#C4B5FD] text-base sm:text-lg font-light leading-relaxed italic mt-1">
                  &rdquo;
                </p>
              </blockquote>

              {/* Deep tech descriptor */}
              <div className="border-t border-white/[0.06] pt-6">
                <p className="text-white/55 text-center text-sm leading-relaxed">
                  We don&apos;t just use technology — we engineer intelligence.
                </p>
                <div className="flex items-center justify-center gap-4 mt-4 flex-wrap">
                  <span className="text-[#8B5CF6] text-xs font-semibold">17 NVIDIA AI Models</span>
                  <span className="text-white/20 text-xs">·</span>
                  <span className="text-[#06B6D4] text-xs font-semibold">5-Layer ML Infrastructure</span>
                  <span className="text-white/20 text-xs">·</span>
                  <span className="text-[#F59E0B] text-xs font-semibold">1 Mission</span>
                </div>
              </div>
            </div>
          </div>

          {/* ── REVIEW STATUS CARD ──────────────────────────────────────── */}
          <div style={fade(4)} className="max-w-xl w-full mb-8">
            <div className="bg-[#8B5CF6]/[0.07] border border-[#8B5CF6]/20 rounded-2xl p-6 sm:p-7">

              {/* Header */}
              <div className="flex items-center gap-3 mb-6">
                <div className="review-ping relative w-10 h-10 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 text-[#8B5CF6]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <p className="text-white text-sm font-bold">Setting Up Your Workspace</p>
                  <p className="text-[#8B5CF6] text-[9px] font-mono tracking-[2px] uppercase mt-0.5">
                    Finalizing Your MAA OS
                  </p>
                </div>
              </div>

              {/* Milestones */}
              <div className="space-y-3 mb-6">
                {MILESTONES.map((ms, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] transition-all ${
                      ms.done
                        ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-400'
                        : ms.active
                          ? 'bg-[#8B5CF6]/20 border border-[#8B5CF6]/50 text-[#8B5CF6]'
                          : 'bg-white/[0.04] border border-white/15 text-white/20'
                    }`}>
                      {ms.done
                        ? '✓'
                        : ms.active
                          ? <span><span className="dot-b">·</span><span className="dot-b">·</span><span className="dot-b">·</span></span>
                          : '○'
                      }
                    </div>
                    <span className={`text-xs leading-none ${
                      ms.done   ? 'text-emerald-400' :
                      ms.active ? 'text-[#8B5CF6] font-semibold' :
                                  'text-white/30'
                    }`}>
                      {ms.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Message */}
              <div className="border-t border-white/[0.06] pt-5 text-center">
                <p className="text-white/55 text-xs leading-relaxed">
                  We&apos;re personalizing your MAA OS experience from what
                  you&apos;ve shared.
                </p>
                <p className="text-white/70 text-sm font-medium mt-3">
                  Your workspace is ready
                  {brand.email && (
                    <> for{' '}
                      <span className="text-white font-bold">{brand.email}</span>
                    </>
                  )}
                  {' '}— head to your dashboard whenever you&apos;re ready.
                </p>
              </div>
            </div>
          </div>

          {/* ── CAPABILITY TAGS ─────────────────────────────────────────── */}
          <div style={fade(5)} className="flex flex-wrap justify-center gap-2 max-w-lg mb-8">
            {CAPABILITY_TAGS.map((tag, i) => (
              <span
                key={tag}
                className="tag-item bg-white/[0.04] border border-white/[0.08] text-white/40 text-[9px] font-mono tracking-widest px-3 py-1.5 rounded-full uppercase"
                style={{ animationDelay: `${2.5 + i * 0.07}s` }}
              >
                {tag}
              </span>
            ))}
          </div>

          {/* ── CONTACT + FOOTER ────────────────────────────────────────── */}
          <div style={fade(5)} className="text-center">
            <p className="text-white/25 text-[10px] font-mono tracking-wider">
              Questions?{' '}
              <a
                href="mailto:hello@marketing-as-art.com"
                className="text-[#8B5CF6]/70 hover:text-[#C4B5FD] transition-colors underline underline-offset-2"
              >
                onboarding@marketingasart.art
              </a>
            </p>
            <p className="text-white/10 text-[8px] font-mono mt-4 tracking-[3px] uppercase">
              © 2026 Marketing As Art OS &nbsp;·&nbsp; All Rights Reserved
            </p>
          </div>

        </div>
      </div>
    </>
  );
}
