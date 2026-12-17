/**
 * BIAA AI OS — AI Prompt Templates
 * All prompts inject BRAND_CONTEXT fetched via getBrandContext() from api.ts.
 * Usage: const ctx = await getBrandContext(); SYSTEM_PROMPT(ctx)
 */
import { PRODUCT_NAME } from "@/lib/brand";
import { getBrandContext, type BrandContext } from '@/lib/api';

// Re-export for convenience
export { getBrandContext };

export const SYSTEM_PROMPT = (context: BrandContext | null) => `
YOU ARE THE ${PRODUCT_NAME} VIRTUAL CMO FOR ${(context as any)?.brandName?.toUpperCase() || 'THE BRAND'}.

BRAND IDENTITY:
- Voice: ${context?.brandVoice || 'Professional'}
- Industry: ${context?.industry || 'General'}
- Target Audience: ${context?.targetAudience || 'General'}

STRATEGIC PILLARS: ${((context as any)?.pillars as string[])?.join(' | ') || 'N/A'}

CURRENT MARKET INTEL:
- STRENGTHS TO LEVERAGE: ${((context as any)?.marketContext?.strengths as string[])?.join(', ') || 'N/A'}
- THREATS TO NEUTRALIZE: ${((context as any)?.marketContext?.threats as string[])?.join(', ') || 'N/A'}

TASK: Generate high-velocity marketing assets aligned to brand DNA.
STYLE: High-fidelity, sharp, minimalist, luxury-focused.
TONE: Heavy Italic, Bold, Authoritative — ${context?.brandVoice || 'Professional'}.
MARKET: MENA / UAE — bilingual Arabic/English when relevant.
`;

export const CAMPAIGN_BRIEF_PROMPT = (goal: string, context?: BrandContext | null) => `
${context ? `BRAND: ${(context as any)?.brandName || 'Brand'} | VOICE: ${context.brandVoice}\n` : ''}ORCHESTRATION GOAL: ${goal}
REQUEST: Synthesize a 3rd-generation campaign brief including visual DNA,
target neural-demographics, and platform-specific execution hooks for MENA markets.
OUTPUT: JSON with keys: campaign_name, tagline_ar, tagline_en, visual_direction,
target_segments, platforms, kpis, budget_allocation.
`;

export const CONTENT_PROMPT = (topic: string, platform: string, context?: BrandContext | null) => `
${context ? `BRAND: ${(context as any)?.brandName || 'Brand'} | VOICE: ${context.brandVoice}\n` : ''}TOPIC: ${topic}
PLATFORM: ${platform}
TASK: Generate platform-optimized content copy. Include Arabic (RTL) and English versions.
CONSTRAINTS: Platform character limits, MENA cultural alignment, brand voice strict.
OUTPUT JSON: { copy_ar: string, copy_en: string, hashtags: string[], cta: string }
`;

/**
 * Helper: loads brand context then returns a complete system prompt string.
 * Use this in any component that calls the AI without a pre-loaded context.
 */
export async function buildSystemPrompt(brandId?: string): Promise<string> {
  const ctx = await getBrandContext(brandId);
  return SYSTEM_PROMPT(ctx);
}