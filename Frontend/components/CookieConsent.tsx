'use client';

/**
 * Cookie consent for analytics (launch review P1, 2026-10-02).
 *
 * Google Analytics used to start on every page with no choice offered. Google Tag Manager (lib/analytics.ts)
 * now loads only after analytics has been allowed: the loader first in <head> (app/layout.tsx and
 * public/landing.html) loads it at once for a visitor who allowed it earlier, and this banner calls it when the
 * visitor presses "Allow analytics". "Essential only" loads nothing from Google.
 *
 * The choice is stored in localStorage under one key shared with the static
 * landing page, so a visitor who answers there is not asked again in the app.
 * Essential cookies (the sign-in session) are not affected by this choice.
 */
import React, { useEffect, useState } from 'react';
import { CONSENT_KEY } from '@/lib/analytics';

export { CONSENT_KEY };
type Choice = 'granted' | 'denied';

declare global {
  interface Window {
    /** Set by the loader in <head> (lib/analytics.ts): appends the Tag Manager snippet, once. */
    maaLoadAnalytics?: () => void;
  }
}

function apply(choice: Choice) {
  // A snippet already loaded cannot be unloaded: a later "Essential only" takes effect from the next page load.
  if (choice === 'granted') window.maaLoadAnalytics?.();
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
