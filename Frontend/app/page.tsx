// app/page.tsx — MAA OS Coming Soon Page
'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';

const LOGO = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/zpro.png';

const SOCIALS = [
  {
    name: 'LinkedIn',
    href: 'https://linkedin.com/company/marketting-as-art-ai',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
  },
  {
    name: 'X',
    href: 'https://x.com/marketingasart?s=11',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    name: 'Instagram',
    href: 'https://www.instagram.com/marketingasartai',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
      </svg>
    ),
  },
  {
    name: 'YouTube',
    href: 'https://www.youtube.com/channel/UCY8cUGJHGUMYDiZeiOwfJjA',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    ),
  },
  {
    name: 'TikTok',
    href: 'https://www.tiktok.com/@marketingasart?_r=1&_t=ZS-97Dd6gnUnYn',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.79 1.54V6.78a4.85 4.85 0 01-1.02-.09z" />
      </svg>
    ),
  },
  {
    name: 'Facebook',
    href: 'https://www.facebook.com/share/1CGSjfmHgD/?mibextid=wwXIfr',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },
];

export default function ComingSoonPage() {
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;

  return (
    <div
      className="relative min-h-screen w-full flex flex-col items-center justify-between overflow-hidden"
      style={{ fontFamily: "'Prism-Web', sans-serif", background: '#04070F' }}
    >
      {/* Radial glow background */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% 60%, rgba(168,85,247,0.12) 0%, transparent 70%), radial-gradient(ellipse 40% 30% at 80% 20%, rgba(99,102,241,0.08) 0%, transparent 60%)',
        }}
      />

      {/* Top bar */}
      <div className="w-full px-10 py-6 flex items-center justify-between z-10">
        <div className="flex items-center gap-2.5">
          <div className="relative w-8 h-8 rounded-lg overflow-hidden border border-white/15">
            <Image src={LOGO} alt="MAA" fill className="object-cover" unoptimized />
          </div>
          <span className="text-white/70 font-black text-[11px] uppercase tracking-[0.22em]">Marketing As Art</span>
        </div>
        <a
          href="mailto:contact@marketingasart.art"
          className="text-[10px] font-mono text-white/30 hover:text-white/60 transition-colors uppercase tracking-widest"
        >
          contact@marketingasart.art
        </a>
      </div>

      {/* Hero */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center z-10 py-12">

        {/* Pill badge */}
        <div className="flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#A855F7]/30 bg-[#A855F7]/10 mb-10">
          <span className="w-1.5 h-1.5 rounded-full bg-[#A855F7] animate-pulse" />
          <span className="text-[10px] font-black uppercase tracking-[0.4em] text-[#A855F7]">
            Launching Soon
          </span>
        </div>

        {/* Logo / hero image */}
        <div className="relative mb-10" style={{ width: 220, height: 220 }}>
          <div
            className="absolute inset-0 rounded-full"
            style={{ boxShadow: '0 0 80px 20px rgba(168,85,247,0.25)' }}
          />
          <Image
            src={LOGO}
            alt="Marketing As Art OS"
            fill
            className="object-contain rounded-2xl"
            unoptimized
          />
        </div>

        {/* Headline */}
        <h1
          className="text-white font-black tracking-tighter leading-none mb-4"
          style={{ fontSize: 'clamp(2.5rem, 6vw, 5rem)' }}
        >
          The Autonomous<br />
          <span style={{ color: '#A855F7' }}>Marketing OS</span><br />
          Is Almost Here
        </h1>

        <p className="text-white/40 text-base max-w-lg leading-relaxed mb-10">
          AI-powered strategy, content, intelligence, and automation — built for the MENA market.
          We&apos;re putting the final touches on something big.
        </p>

        {/* Email capture */}
        {!submitted ? (
          <form
            onSubmit={e => { e.preventDefault(); if (email) setSubmitted(true); }}
            className="flex items-center gap-2 w-full max-w-md"
          >
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter your email for early access"
              className="flex-1 bg-white/6 border border-white/15 rounded-xl px-5 py-3 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#A855F7]/50 transition-colors"
            />
            <button
              type="submit"
              className="px-6 py-3 bg-[#A855F7] text-white text-sm font-black uppercase tracking-wider rounded-xl hover:bg-[#9333EA] transition-all whitespace-nowrap"
            >
              Notify Me
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-2 px-6 py-3 bg-[#A855F7]/15 border border-[#A855F7]/30 rounded-xl">
            <span className="text-[#A855F7] text-sm font-black">✓ You&apos;re on the list!</span>
            <span className="text-white/40 text-xs">We&apos;ll notify you at launch.</span>
          </div>
        )}

        {/* Powered by */}
        <p className="mt-6 text-[10px] font-mono text-white/15 uppercase tracking-widest">
          Powered by 17 NVIDIA AI Models · MENA-Calibrated
        </p>
      </div>

      {/* Footer — social icons */}
      <div className="w-full px-10 py-8 flex flex-col items-center gap-5 z-10 border-t border-white/5">
        <p className="text-[9px] font-mono text-white/20 uppercase tracking-[0.3em]">Follow Our Journey</p>
        <div className="flex items-center gap-5">
          {SOCIALS.map(({ name, href, icon }) => (
            <a
              key={name}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={name}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white/35 hover:text-white hover:bg-white/10 border border-transparent hover:border-white/15 transition-all duration-200"
              title={name}
            >
              {icon}
            </a>
          ))}
        </div>
        <p className="text-[8px] font-mono text-white/12 uppercase tracking-widest">
          © {new Date().getFullYear()} Marketing As Art · marketingasart.art
        </p>
      </div>
    </div>
  );
}
