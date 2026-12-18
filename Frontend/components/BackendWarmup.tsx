'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MAA_CONSTANTS } from '@/lib/supabase';

/** Pages visitors land on before signing in: wake the (free-plan) backend early. */
export const WARMUP_PATHS = ['/', '/login'];
export const SLOW_MS = 5000;

/**
 * Fire-and-forget GET /health on the landing and login pages so the backend is awake by the
 * time the user signs in. If it has not answered after 5s, say so instead of looking frozen.
 */
export default function BackendWarmup() {
  const path = (usePathname() || '/').replace(/\/+$/, '') || '/';
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    if (!WARMUP_PATHS.includes(path)) return;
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
