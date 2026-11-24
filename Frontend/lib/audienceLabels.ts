/**
 * Audience driver labels. The list is industry-neutral, and wherever a label names the thing being bought it uses
 * the brand's own product words, so no brand is ever offered wording written for a different industry.
 */
export interface DriverContext {
  product?: string;
  industry?: string;
}

function noun(ctx: DriverContext): string {
  const raw = (ctx.product || ctx.industry || '').trim();
  if (!raw) return 'what you offer';
  // the brand's own words, first phrase only, kept short
  const first = raw.split(/[,;/]|\band\b/i)[0].trim();
  return (first || raw).slice(0, 48).toLowerCase();
}

export function buildDriverOptions(ctx: DriverContext = {}): string[] {
  const n = noun(ctx);
  return [
    'Desire for Status & Impressive Appearance',
    `Demand for Superior Quality in ${n}`,
    'Passion for Sustainability & Ethical Brands',
    'Value for Time-Saving & Convenience Solutions',
    'Interest in Cutting-Edge Technology & Innovation',
    'Preference for Privacy-Protected & Secure Experiences',
    'Appreciation for Personalization & Individuality',
    'Seeking Exclusivity & Premium Experiences',
    'Focus on Inclusivity & Accessibility',
    'Driven by ROI / Efficiency (for B2B buyers)',
    `Wants Confidence Before Buying ${n}`,
    'Early Adopter of New Products',
    'Busy Lifestyle Seeking Hassle-Free Solutions',
    'Values Authenticity & Transparency',
  ];
}
