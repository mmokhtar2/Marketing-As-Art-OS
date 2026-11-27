// The precomputed samples of the public ORDI demo. Nothing here calls a worker or reads customer data.
import { REFUSAL_FILES, SAMPLE_FILES } from './generated';
import type { DemoEntry } from './types';
import { assertSample } from './validate';

export type { DemoEntry, DemoResult, DemoSample } from './types';

// Neutral names: a heading must not claim more than the stored result does.
const TITLES: Record<string, string> = {
  capital_budget: 'Capital budget',
  portfolio: 'Portfolio weights',
  revenue_forecast: 'Revenue forecast',
  liquidity_stress: 'Liquidity stress',
  adviser_visit_routes: 'Adviser visit routes',
  client_attrition: 'Client attrition estimate',
  fee_waiver: 'Fee waiver study',
  stock_budget: 'Stock budget',
  demand_forecast: 'Demand forecast',
  last_mile_routes: 'Last-mile routes',
  customer_churn: 'Customer churn estimate',
  promotion_lift: 'Promotion study',
  delivery_jobs: 'Delivery job schedule',
  delivery_routes: 'Delivery routes',
  shipment_forecast: 'Shipment forecast',
  disruption_stress: 'Disruption stress',
  delivery_delay: 'Delivery delay estimate',
  extra_staff: 'Extra staff hours study',
  claims_forecast: 'Claims forecast',
  adjuster_roster: 'Adjuster roster',
  claim_triage: 'Claim handling estimate',
  arr_forecast: 'Recurring revenue forecast',
  success_capacity: 'Customer success hours',
  success_review: 'Success review study',
  production_schedule: 'Production schedule',
  product_mix: 'Product mix',
  downtime_stress: 'Downtime stress',
  admissions_forecast: 'Admissions forecast',
  nurse_roster: 'Nurse roster',
  surge_simulation: 'Surge stress',
  load_forecast: 'Load forecast',
  crew_schedule: 'Crew schedule',
  outage_stress: 'Outage stress',
  occupancy_forecast: 'Occupancy forecast',
  maintenance_budget: 'Maintenance budget',
  maintenance_teams: 'Maintenance team schedule',
  leads_forecast: 'Leads forecast',
  media_mix: 'Media budget',
  outreach_response: 'Outreach study',
};

const ORDER = ['allocate', 'schedule', 'route', 'forecast', 'simulate', 'predict', 'causal'];

export const DEMO_SAMPLES: DemoEntry[] = SAMPLE_FILES.map(([id, raw]) => {
  const sample = assertSample(raw, id);
  const model = id.slice(id.indexOf('__') + 2);
  if (!id.startsWith(`${sample.result.industry}__`)) {
    throw new Error(`ORDI demo sample "${id}" holds a result for ${sample.result.industry}`);
  }
  return { id, model, title: TITLES[model] ?? model.replace(/_/g, ' '), sample };
});

/** Results in which a data gate refused to estimate. Checked like the samples; no page shows them yet. */
export const REFUSAL_SAMPLES: DemoEntry[] = REFUSAL_FILES.map(([id, raw]) => {
  const sample = assertSample(raw, id);
  const model = id.slice(id.indexOf('__') + 2);
  if (sample.result.status !== 'insufficient_data' || !id.startsWith(`${sample.result.industry}__`)) {
    throw new Error(`ORDI demo refusal "${id}" is not a refusal of its own industry`);
  }
  return { id, model, title: TITLES[model] ?? model.replace(/_/g, ' '), sample };
});

export const samplesFor = (industry: string): DemoEntry[] =>
  DEMO_SAMPLES.filter((e) => e.sample.result.industry === industry)
    .sort((a, b) => ORDER.indexOf(a.sample.result.capability) - ORDER.indexOf(b.sample.result.capability));
