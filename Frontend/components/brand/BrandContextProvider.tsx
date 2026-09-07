'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { getBrandContext, type BrandContext } from '@/lib/api';
import { authedFetch } from '@/lib/api/authedFetch';
import { MAA_CONSTANTS } from '@/lib/supabase';

const BACKEND_URL = MAA_CONSTANTS.BACKEND_URL;

interface BrandMemory {
  brand_name?: string;
  brand_voice?: string;
  positioning?: string;
  campaign_history?: string;
}

interface BrandContextValue {
  brand: BrandContext | null;
  memory: BrandMemory | null;
  loading: boolean;
  sessionId: string | undefined;
}

const BrandContextCtx = createContext<BrandContextValue>({
  brand: null,
  memory: null,
  loading: true,
  sessionId: undefined,
});

export function useBrandContext() {
  return useContext(BrandContextCtx);
}

function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return '';
  const KEY = 'maa_session_id';
  let id = window.localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(KEY, id);
  }
  return id;
}

/**
 * Shared root-level brand context provider.
 *
 * Fetches the current brand/tenant's memory once per session from the real
 * backend (`GET /api/brand/memory`) and exposes it to any page via
 * `useBrandContext()`, instead of every dashboard page re-fetching it
 * independently.
 *
 * NOT YET IMPLEMENTED: multi-tenant brand switching, and any fields the
 * backend doesn't currently return (industry, target audience) — these stay
 * undefined here rather than being fabricated. Pages that need them should
 * keep their own fallback fetch, as market-opportunity/page.tsx already does.
 */
export function BrandContextProvider({ children }: { children: React.ReactNode }) {
  const [brand, setBrand] = useState<BrandContext | null>(null);
  const [memory, setMemory] = useState<BrandMemory | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setSessionId(getOrCreateSessionId());

    let cancelled = false;

    (async () => {
      try {
        const ctx = await getBrandContext();
        if (!cancelled) setBrand(ctx);
      } catch {
        /* leave brand null — pages fall back to their own fetch */
      }

      try {
        // AUTH FIX (2026-09-07): same missing-token bug as getBrandContext
        // above — this endpoint requires a bearer token, and without one
        // the 401 fell into the `res.ok` guard and left memory null,
        // indistinguishable from a brand with nothing stored.
        const res = await authedFetch(`${BACKEND_URL}/api/brand/memory`);
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data && Object.keys(data).length) setMemory(data);
        }
      } catch {
        /* leave memory null */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <BrandContextCtx.Provider value={{ brand, memory, loading, sessionId }}>
      {children}
    </BrandContextCtx.Provider>
  );
}

export default BrandContextProvider;
