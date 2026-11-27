// Titles and copy of the industry packs in ordi/industries/*.yaml, word for word (checked by a test).
export const WAVE_A = ['financial_services', 'ecommerce_retail', 'logistics_supply_chain'] as const;
export const WAVE_B = [
  'insurance', 'saas_technology', 'manufacturing', 'healthcare_operations', 'energy_utilities', 'real_estate',
  'marketing_advertising',
] as const;

export type IndustrySlug = (typeof WAVE_A)[number] | (typeof WAVE_B)[number];

export interface Industry {
  title: string;
  headline?: string;
  disclaimer?: string;
  notes: string[];
  humanReview: boolean;
}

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
  insurance: {
    title: 'Insurance',
    headline: 'Plan claims workload and adjuster cover',
    disclaimer: 'Decision support only. Estimates help order a review queue; people make every claim decision.',
    notes: [
      'No underwriting or claim denial decisions.',
      'Fairness must be reviewed before any use.',
      'No fairness review has been carried out on this demo.',
      'Triage estimates must never be used to refuse, price or close a claim.',
    ],
    humanReview: true,
  },
  saas_technology: {
    title: 'SaaS and Technology',
    headline: 'Forecast recurring revenue and place customer success time',
    disclaimer: 'Decision support only. Revenue retained per hour is your assumption, not a measurement.',
    notes: ['Conclusions about what an action achieved require the data checks of a treatment study.'],
    humanReview: true,
  },
  manufacturing: {
    title: 'Manufacturing',
    headline: 'Schedule the lines and stress output against downtime',
    disclaimer: 'Decision support only. Run times, margins and demand limits are inputs.',
    notes: [],
    humanReview: true,
  },
  healthcare_operations: {
    title: 'Healthcare Operations',
    headline: 'Build rosters that respect coverage and rest rules',
    disclaimer: 'Decision support only. Operational rostering only. No clinical decisions are made.',
    notes: [
      'No clinical decisions are made by this tool.',
      'No-show estimates must never be used to refuse or delay care.',
    ],
    humanReview: true,
  },
  energy_utilities: {
    title: 'Energy and Utilities',
    headline: 'Plan for load and stress the capacity margin',
    disclaimer: 'Decision support only. Planning support only; not a grid operating tool.',
    notes: [],
    humanReview: true,
  },
  real_estate: {
    title: 'Real Estate',
    headline: 'Forecast occupancy and plan maintenance work',
    disclaimer: 'Decision support only. Priority scores and costs are your inputs. Not a property valuation.',
    notes: [],
    humanReview: true,
  },
  marketing_advertising: {
    title: 'Marketing and Advertising',
    headline: 'Split the media budget across channels',
    disclaimer:
      'Decision support only. In the budget and simulation models conversion rates are your inputs, not measurements.',
    notes: [
      'Conversion rates in the budget and simulation models are assumed inputs, not measurements.',
      'Conclusions about what an action achieved require the data checks of a treatment study.',
    ],
    humanReview: true,
  },
};

export const isIndustry = (slug: string): slug is IndustrySlug => Object.prototype.hasOwnProperty.call(INDUSTRIES, slug);
export const isWaveA = (slug: string) => (WAVE_A as readonly string[]).includes(slug);
