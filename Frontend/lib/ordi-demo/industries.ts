// Titles and copy of the industry packs in ordi/industries/*.yaml, word for word (checked by a test).
export const WAVE_A = ['financial_services', 'ecommerce_retail', 'logistics_supply_chain'] as const;
export const WAVE_B = [
  'insurance', 'saas_technology', 'manufacturing', 'healthcare_operations', 'energy_utilities', 'real_estate',
  'marketing_advertising',
] as const;

export type WaveASlug = (typeof WAVE_A)[number];
export type IndustrySlug = WaveASlug | (typeof WAVE_B)[number];

export interface Industry {
  title: string;
  headline?: string;
  disclaimer?: string;
  notes: string[];
  humanReview: boolean;
}

const soon = (title: string): Industry => ({ title, notes: [], humanReview: false });

export const INDUSTRIES: Record<IndustrySlug, Industry> = {
  financial_services: {
    title: 'Financial Services',
    headline: 'Compare capital allocations under your own assumptions',
    disclaimer: 'Decision support only. Not investment advice. Returns and risk are your assumptions.',
    notes: ['This is not investment advice.', 'Attrition estimates are not credit, eligibility or pricing decisions.'],
    humanReview: true,
  },
  ecommerce_retail: {
    title: 'E-commerce and Retail',
    headline: 'Stock the mix that earns the most within your budget',
    disclaimer: 'Demand limits are inputs; this model does not forecast demand.',
    notes: [],
    humanReview: false,
  },
  logistics_supply_chain: {
    title: 'Logistics and Supply Chain',
    headline: 'Place every job inside its time window',
    disclaimer:
      'Job scheduling does not add travel between jobs; the route model does. Travel times are estimates from straight lines.',
    notes: [],
    humanReview: false,
  },
  insurance: soon('Insurance'),
  saas_technology: soon('SaaS and Technology'),
  manufacturing: soon('Manufacturing'),
  healthcare_operations: soon('Healthcare Operations'),
  energy_utilities: soon('Energy and Utilities'),
  real_estate: soon('Real Estate'),
  marketing_advertising: soon('Marketing and Advertising'),
};

export const isIndustry = (slug: string): slug is IndustrySlug => Object.prototype.hasOwnProperty.call(INDUSTRIES, slug);
export const isWaveA = (slug: string): slug is WaveASlug => (WAVE_A as readonly string[]).includes(slug);
