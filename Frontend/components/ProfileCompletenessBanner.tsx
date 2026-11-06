'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authedFetch } from '@/lib/api/authedFetch';
import { MAA_CONSTANTS } from '@/lib/supabase';

/**
 * Shown on dashboards until the guided profile interview is complete, so an
 * empty screen explains itself instead of looking broken. Renders nothing
 * while loading, on error, or once the profile is complete: it never shows a
 * guessed percentage.
 */
export default function ProfileCompletenessBanner() {
  const [pct, setPct] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await authedFetch(`${MAA_CONSTANTS.BACKEND_URL}/api/onboarding/interview`);
        if (!res.ok) return;
        const d = (await res.json()) as { progress?: { percent?: number }; complete?: boolean };
        if (live && !d.complete && typeof d.progress?.percent === 'number') setPct(d.progress.percent);
      } catch {
        /* banner is optional */
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  if (pct === null) return null;
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.08)] px-4 py-3"
    >
      <p className="text-sm">
        Your profile is {pct}% complete. Some figures on this screen stay empty until you answer a few
        questions.
      </p>
      <Link href="/interview" className="maa-cta px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.14em]">
        {pct === 0 ? 'Start' : 'Continue'}
      </Link>
    </div>
  );
}
