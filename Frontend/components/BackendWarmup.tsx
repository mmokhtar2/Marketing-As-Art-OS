'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MAA_CONSTANTS } from '@/lib/supabase';

export const SLOW_MS = 5000;

/**
 * Fire-and-forget GET /health on every page so the (free-plan) backend wakes early.
 * If it has not answered after 5s, say so instead of looking frozen.
 */
export default function BackendWarmup() {
  const path = (usePathname() || '/').replace(/\/+$/, '') || '/';
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    let done = false;
    const slow = setTimeout(() => { if (!done) setWaking(true); }, SLOW_MS);
    fetch(`${MAA_CONSTANTS.BACKEND_URL}/health`, { mode: 'no-cors', cache: 'no-store' })
      .catch(() => {})
      .finally(() => { done = true; clearTimeout(slow); setWaking(false); });
    return () => { done = true; clearTimeout(slow); };
  }, [path]);

  if (!waking) return null;
  return (
    <div role="status" aria-live="polite" data-testid="backend-waking"
      className="fixed bottom-4 left-4 z-50 rounded-full border border-white/20 bg-black/70 px-4 py-2 font-mono text-[11px] uppercase tracking-widest text-white/80">
      Waking up, one moment…
    </div>
  );
}
