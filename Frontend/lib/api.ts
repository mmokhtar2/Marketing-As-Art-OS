import { MAA_CONSTANTS } from './supabase';
import { authedFetch } from './api/authedFetch';

const BACKEND_URL = MAA_CONSTANTS.BACKEND_URL;

let memoryInflight: Promise<Record<string, unknown> | null> | null = null;
let memoryCache: { at: number; data: Record<string, unknown> | null } | null = null;
const MEMORY_TTL_MS = 30_000;

/** One shared GET /api/brand/memory per page load (in-flight dedupe + 30s cache). Never caches failures. */
export function fetchBrandMemory(): Promise<Record<string, unknown> | null> {
  if (memoryCache && Date.now() - memoryCache.at < MEMORY_TTL_MS) return Promise.resolve(memoryCache.data);
  if (memoryInflight) return memoryInflight;
  memoryInflight = (async () => {
    try {
      const res = await authedFetch(`${BACKEND_URL}/api/brand/memory`);
      if (!res.ok) return null;
      const data = await res.json();
      memoryCache = { at: Date.now(), data };
      return data;
    } catch {
      return null;
    } finally {
      memoryInflight = null;
    }
  })();
  return memoryInflight;
}

export interface BrandContext {
  brandName: string;
  industry: string;
  targetAudience: string;
  brandVoice: string;
  positioning: string;
}

/**
 * Fetches the current brand's context from the real backend endpoint
 * (GET /api/brand/memory, backed by the `businesses` table).
 *
 * NOTE: the backend endpoint currently only returns brand_name, brand_voice,
 * positioning and campaign_history — it does not return industry or
 * targetAudience. Those fields are intentionally left undefined rather than
 * fabricated; callers must handle their absence.
 */
export async function getBrandContext(_brandId?: string): Promise<BrandContext | null> {
  try {
    // AUTH FIX (2026-09-07): GET /api/brand/memory sits behind
    // Depends(get_current_user), so this bare fetch returned 401 on every
    // call. The `if (!res.ok) return null` below swallowed it, so the
    // brand context silently resolved to null and pages rendered as though
    // the brand simply had no memory stored. Vision Lab showed four of
    // these 401s per load.
    const data = (await fetchBrandMemory()) as any;
    if (!data || Object.keys(data).length === 0) return null;
    return {
      brandName: data.brand_name || '',
      brandVoice: data.brand_voice || '',
      positioning: data.positioning || '',
      // Not returned by the backend today — left empty intentionally
      // (not fabricated) rather than typed as optional, since callers
      // (e.g. market-opportunity/page.tsx) treat these as plain strings.
      industry: '',
      targetAudience: '',
    };
  } catch {
    return null;
  }
}
