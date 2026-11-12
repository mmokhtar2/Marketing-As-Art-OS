'use client';

/**
 * Grandfathered-user banner (PLAN.md W2 step 7, check EM7).
 *
 * An account created with a personal address before the business-email rule
 * keeps full access. It is shown this dismissible banner asking for a work
 * email. Dismissal is remembered on this device; nothing is ever locked.
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND_URL = (
  process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com'
).replace(/\/$/, '');
const DISMISS_KEY = 'maa.workEmailBanner.dismissed';

interface Banner {
  id: string;
  dismissible: boolean;
  message: string;
  action?: { label: string; href: string };
}

export default function WorkEmailBanner() {
  const [banner, setBanner] = useState<Banner | null>(null);

  useEffect(() => {
    let cancelled = false;
    try {
      if (window.localStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      /* storage unavailable: show the banner */
    }
    (async () => {
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/auth/email-status`);
        if (!res.ok) return; // never an error state: the banner is optional
        const data = await res.json();
        if (!cancelled && data?.personal_email && data?.banner) setBanner(data.banner as Banner);
      } catch {
        /* not reachable: no banner */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!banner) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
    setBanner(null);
  };

  return (
    <div
      role="status"
      data-testid="work-email-banner"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-maa bg-[rgba(232,176,75,0.08)] px-4 py-2 text-[12px] text-maa-accent-light"
    >
      <span>{banner.message}</span>
      <span className="flex items-center gap-3">
        {banner.action ? (
          <Link href={banner.action.href} className="font-mono text-[10px] uppercase tracking-[0.16em] underline">
            {banner.action.label}
          </Link>
        ) : null}
        {banner.dismissible ? (
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss"
            className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55 hover:text-white"
          >
            Dismiss
          </button>
        ) : null}
      </span>
    </div>
  );
}
