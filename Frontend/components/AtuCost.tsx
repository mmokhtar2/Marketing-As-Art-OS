'use client';
import React, { useEffect, useState } from 'react';
import { MAA_CONSTANTS } from '@/lib/supabase';

type Features = Record<string, { atu: number }>;
let cache: Promise<Features> | null = null;

/** The plan catalogue is public and the same for everyone: fetch it once per page load. */
function loadFeatures(): Promise<Features> {
  cache ??= fetch(`${MAA_CONSTANTS.BACKEND_URL}/api/plans`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('plans'))))
    .then((j) => (j?.features ?? {}) as Features)
    .catch(() => {
      cache = null; // allow a later retry; show nothing meanwhile
      return {} as Features;
    });
  return cache;
}

/** "Uses 40 ATU" next to a run button. Renders nothing until the real cost is known. */
export function AtuCost({ feature, className = '' }: { feature: string; className?: string }) {
  const [atu, setAtu] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    loadFeatures().then((f) => { if (alive && typeof f[feature]?.atu === 'number') setAtu(f[feature].atu); });
    return () => { alive = false; };
  }, [feature]);
  if (atu === null) return null;
  return (
    <span className={`shrink-0 whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45 ${className}`} data-testid={`atu-cost-${feature}`}>
      Uses {atu} ATU · refunded if the run fails
    </span>
  );
}
