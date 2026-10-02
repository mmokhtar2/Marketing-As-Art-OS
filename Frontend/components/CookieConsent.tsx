'use client';

/**
 * Cookie consent for analytics (launch review P1, 2026-10-02).
 *
 * Google Analytics used to start on every page with no choice offered. It now
 * loads in Consent Mode with analytics storage DENIED by default (set in
 * app/layout.tsx and public/landing.html); this banner is what grants it.
 *
 * The choice is stored in localStorage under one key shared with the static
 * landing page, so a visitor who answers there is not asked again in the app.
 * Essential cookies (the sign-in session) are not affected by this choice.
 */
import React, { useEffect, useState } from 'react';

export const CONSENT_KEY = 'maa_cookie_consent';
type Choice = 'granted' | 'denied';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

function apply(choice: Choice) {
  window.gtag?.('consent', 'update', { analytics_storage: choice });
}

export default function CookieConsent() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(CONSENT_KEY);
    } catch {
      /* storage unavailable: ask every time, default stays denied */
    }
    if (stored === 'granted' || stored === 'denied') {
      apply(stored);
    } else {
      setOpen(true);
    }
  }, []);

  const choose = (choice: Choice) => {
    try {
      localStorage.setItem(CONSENT_KEY, choice);
    } catch {
      /* ignore */
    }
    apply(choice);
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      className="fixed inset-x-3 bottom-3 z-[100] mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#0b0d12]/95 px-5 py-4 text-[12.5px] leading-relaxed text-white/75 shadow-2xl backdrop-blur"
    >
      <p className="min-w-[240px] flex-1">
        We use essential cookies to keep you signed in. With your permission we also use analytics
        cookies to understand how the product is used.{' '}
        <a href="/privacy" className="text-[#f0c574] underline-offset-2 hover:underline">
          Privacy policy
        </a>
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => choose('denied')}
          className="rounded-lg border border-white/20 px-4 py-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/80 hover:bg-white/5"
        >
          Essential only
        </button>
        <button
          type="button"
          onClick={() => choose('granted')}
          className="rounded-lg bg-[#e8b04b] px-4 py-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#1a1204] hover:bg-[#f0c574]"
        >
          Allow analytics
        </button>
      </div>
    </div>
  );
}
