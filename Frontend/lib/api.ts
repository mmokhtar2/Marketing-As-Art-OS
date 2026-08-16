import { MAA_CONSTANTS } from './supabase';

const BACKEND_URL = MAA_CONSTANTS.BACKEND_URL;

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
export async function getBrandContext(brandId?: string): Promise<BrandContext | null> {
  try {
    const url = new URL(`${BACKEND_URL}/api/brand/memory`);
    if (brandId) url.searchParams.set('user_id', brandId);
    const res = await fetch(url.toString());
    if (!res.ok) return null;
    const data = await res.json();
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
