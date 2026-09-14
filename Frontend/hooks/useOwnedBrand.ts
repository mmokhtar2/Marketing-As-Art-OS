'use client';

/**
 * useOwnedBrand — resolves the signed-in user's brand id from the server.
 *
 * WHY THIS EXISTS (2026-09-14)
 * ----------------------------
 * Six screens hardcoded `MAA_CONSTANTS.BRAND_ID`, a single UUID baked into
 * the frontend bundle:
 *
 *     BRAND_ID: '6872580a-993d-4c3d-986c-2f95c10214a1'
 *
 * That id is not a row in `brands` at all. Every brand-scoped backend route
 * verifies ownership before answering, and an id that belongs to nobody fails
 * that check — so the routes answered **404 Brand not found** and the screens
 * rendered empty. Confirmed live against production: /api/zone/leads,
 * /api/zone/pipeline, /api/zone/revenue/attribution and
 * /api/zone/crm/integrations all returned 404 with the constant and 200 with
 * the caller's real brand id.
 *
 * A client cannot know which brands a user owns — only the server can. This
 * hook asks GET /api/brands and hands back the resolved id.
 *
 * DELIBERATELY NO FALLBACK. If the request fails or the user owns no brand,
 * `brandId` stays null and `error` is set. Screens must render a stated
 * "no brand" or "could not load" state rather than firing requests with a
 * placeholder id — substituting a guess is what produced the silent 404s
 * this hook exists to remove.
 */

import { useCallback, useEffect, useState } from 'react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

export interface OwnedBrand {
  id: string;
  name?: string | null;
}

export interface UseOwnedBrandResult {
  /** All brands the caller owns. Empty array once loaded means "owns none". */
  brands: OwnedBrand[];
  /** The active brand id, or null while loading / when none is owned. */
  brandId: string | null;
  /** The active brand's display name, when known. */
  brandName: string | null;
  loading: boolean;
  /** Set when the brand list could not be loaded. Never set for "owns none". */
  error: string | null;
  /** Switch the active brand (multi-brand accounts). Ignores unknown ids. */
  selectBrand: (id: string) => void;
  /** Re-fetch, e.g. after onboarding creates the first brand. */
  refresh: () => Promise<void>;
}

export function useOwnedBrand(): UseOwnedBrandResult {
  const [brands, setBrands] = useState<OwnedBrand[]>([]);
  const [brandId, setBrandId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await authedFetch(`${MAA_CONSTANTS.BACKEND_URL}/api/brands`);
      if (!res.ok) throw new Error(`Could not load your brands (${res.status}).`);
      const data = await res.json();
      const list: OwnedBrand[] = Array.isArray(data?.brands)
        ? data.brands.filter((b: OwnedBrand) => b && typeof b.id === 'string')
        : [];
      setBrands(list);
      setBrandId((prev: string | null) =>
        prev && list.some((b: OwnedBrand) => b.id === prev) ? prev : list[0]?.id ?? null,
      );
    } catch (e) {
      setBrands([]);
      setBrandId(null);
      setError(e instanceof Error ? e.message : 'Could not load your brands.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectBrand = useCallback(
    (id: string) => {
      setBrandId((prev: string | null) => (brands.some((b: OwnedBrand) => b.id === id) ? id : prev));
    },
    [brands],
  );

  const brandName = brands.find((b: OwnedBrand) => b.id === brandId)?.name ?? null;

  return { brands, brandId, brandName, loading, error, selectBrand, refresh: load };
}

export default useOwnedBrand;
