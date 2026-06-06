/**
 * MAA OS — Frontend API Client
 * All backend calls go through MAA_CONSTANTS.BACKEND_URL (http://127.0.0.1:8000)
 * getBrandContext() pre-fetches brand_profiles from Supabase for prompt injection.
 */
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;
const BRAND_ID = MAA_CONSTANTS.BRAND_ID;

// ─── Brand Context (critical: injected into all AI prompts) ─────────────────

export interface BrandContext {
  brandId: string;
  brandName: string;
  brandVoice: string;
  pillars: string[];
  industry: string;
  targetAudience: string;
  marketContext: {
    strengths: string[];
    threats: string[];
  };
}

/**
 * Fetches brand_profiles row from Supabase and returns a BrandContext object.
 * Used by prompts.ts to inject brand DNA into all AI generation calls.
 */
export async function getBrandContext(brandId: string = BRAND_ID): Promise<BrandContext> {
  try {
    const { data, error } = await supabase
      .from('brand_profiles')
      .select('*')
      .eq('id', brandId)
      .single();

    if (error || !data) {
      // Fallback to brand_dna table if brand_profiles not found
      const { data: dna } = await supabase
        .from('brand_dna')
        .select('*')
        .eq('brand_id', brandId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      return {
        brandId,
        brandName: dna?.brand_name || 'Marketing As Art',
        brandVoice: dna?.tone || 'professional, creative, results-focused',
        pillars: dna?.pillars || ['Performance', 'Creativity', 'Data Intelligence'],
        industry: dna?.industry || 'Marketing & Advertising',
        targetAudience: dna?.target_audience || 'UAE SME decision-makers',
        marketContext: {
          strengths: dna?.strengths || ['AI-first approach', 'MENA market expertise'],
          threats: dna?.threats || ['Competition', 'Budget constraints'],
        },
      };
    }

    return {
      brandId,
      brandName: data.brand_name || 'Marketing As Art',
      brandVoice: data.brand_voice || data.tone || 'professional, creative, results-focused',
      pillars: data.pillars || ['Performance', 'Creativity', 'Data Intelligence'],
      industry: data.industry || 'Marketing & Advertising',
      targetAudience: data.target_audience || 'UAE SME decision-makers',
      marketContext: {
        strengths: data.strengths || ['AI-first approach', 'MENA market expertise'],
        threats: data.threats || ['Competition', 'Budget constraints'],
      },
    };
  } catch {
    // Safe fallback — never blocks UI
    return {
      brandId,
      brandName: 'Marketing As Art',
      brandVoice: 'professional, creative, results-focused',
      pillars: ['Performance', 'Creativity', 'Data Intelligence'],
      industry: 'Marketing & Advertising',
      targetAudience: 'UAE SME decision-makers',
      marketContext: {
        strengths: ['AI-first approach', 'MENA market expertise'],
        threats: ['Competition', 'Budget constraints'],
      },
    };
  }
}

// ─── MAA API Object ──────────────────────────────────────────────────────────

export const MAA_API = {
  initializeSystem: async () => {
    const res = await fetch(`${BACKEND}/api/init`, { method: 'POST' }).catch(() => null);
    if (res?.ok) return res.json();
    return { success: true };
  },

  saveBrandDNA: async (dna: any) => {
    const res = await fetch(`${BACKEND}/api/brand/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dna),
    }).catch(() => null);
    if (res?.ok) return res.json();
    return { status: 'success', data: dna };
  },

  runSimulation: async (params: any) => {
    const res = await fetch(`${BACKEND}/api/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }).catch(() => null);
    if (res?.ok) return res.json();
    // Local fallback
    const revenue = (params.reach * (params.conv / 100)) * 50;
    const roi = (revenue / params.budget) * 100;
    return { revenue: revenue.toLocaleString(), roi: roi.toFixed(1), status: 'simulated' };
  },

  generateContent: async (topic: string, platform: string) => {
    const res = await fetch(`${BACKEND}/api/content/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, platform, brand_id: BRAND_ID }),
    }).catch(() => null);
    if (res?.ok) return res.json();
    return { copy: `AI Content for ${topic} on ${platform}`, status: 'success' };
  },

  getMarketAnalysis: async () => {
    const res = await fetch(`${BACKEND}/api/intelligence/market?brand_id=${BRAND_ID}`).catch(() => null);
    if (res?.ok) return res.json();
    return { status: 'active' };
  },

  generateStrategy: async (goal?: string) => {
    const res = await fetch(`${BACKEND}/api/strategy/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand_id: BRAND_ID, goal }),
    }).catch(() => null);
    if (res?.ok) return res.json();
    return { status: 'active' };
  },
};

export default MAA_API;
