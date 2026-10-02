/**
 * Plans — the frontend's ONE description of what is sold.
 *
 * Prices and limits are decided on the server (Backend/app/services/plans.py,
 * served at GET /api/plans). This file holds only what the server cannot: the
 * marketing copy for each card, and the call that starts a checkout.
 *
 * WHY: the landing page, /plan-selection, /upgrade and the backend each carried
 * their own copy of the price list and they had drifted apart (launch review,
 * 2026-10-02). Pricing pages import from here; none of them may hard-code a
 * price or a checkout link again.
 */
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

export type PaidPlanId = 'growth' | 'pro';
export type PlanId = 'early_access' | PaidPlanId | 'enterprise';

export const EARLY_ACCESS_DAYS = 3;
export const TRIAL_DAYS = 7;
export const ENTERPRISE_EMAIL = 'enterprise@marketingasart.art';

export interface PlanCard {
  id: PlanId;
  name: string;
  /** Display price without currency symbol, e.g. "799". */
  price: string;
  priceNote: string;
  hasTrial: boolean;
  highlight: boolean;
  features: string[];
}

export const PLAN_CARDS: PlanCard[] = [
  {
    id: 'growth',
    name: 'Growth',
    price: '799',
    priceNote: '/ month',
    hasTrial: true,
    highlight: true,
    features: [
      '1 Brand Workspace · 5 Seats',
      'Strategy Engine (2 strategies / month)',
      'Unlimited Content & Campaign Generation',
      'Bilingual Arabic / English Generation',
      'Market Intelligence & SWOT Analysis',
      'CRM Pipeline & AI Lead Scoring',
      'WhatsApp Business Inbox',
      '150 AI Images · 15 Landing Pages / month',
      '5 Automation Rules',
      '13 Platform Integrations',
      '3,500 AI Transaction Units / month',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '1,899',
    priceNote: '/ month',
    hasTrial: true,
    highlight: false,
    features: [
      'Everything in Growth',
      '5 Brand Workspaces · 20 Seats',
      'Strategy Engine (5 strategies / month)',
      'Performance Forecasting & Scenario Simulation',
      'Revenue Impact Simulator',
      'Deep Research (20 / month)',
      'Voice AI (Arabic + English)',
      'CRM Sync (HubSpot / Zoho / Salesforce)',
      'Neural OS API Access',
      '500 AI Images · Unlimited Landing Pages',
      '9,000 AI Transaction Units / month',
    ],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: '5,000 – 15,000+',
    priceNote: '/ month · quoted',
    hasTrial: false,
    highlight: false,
    features: [
      'Everything in Pro',
      'Unlimited Brand Workspaces & Seats',
      'Dedicated Infrastructure',
      'Private AI Environment',
      'Custom Brand Model Fine-Tuning',
      'SSO / Azure AD Enforcement',
      'White-Labeling',
      'Named Technical Account Manager',
      'Custom SLAs & Compliance Modules',
      'Extended Audit Log Retention',
      '30,000+ AI Transaction Units / month',
    ],
  },
];

export const EARLY_ACCESS_FEATURES = [
  `${EARLY_ACCESS_DAYS} days of access from signup`,
  'No card required',
  'One generation of each output type',
  '1 Strategy · 1 Content set · 1 Campaign',
  '1 Brand DNA · 1 Persona set · 1 SWOT',
  '1 Landing Page · 1 Image · 1 Forecast',
  'Limited-time offer',
];

export interface CheckoutResult {
  url?: string;
  contact_sales?: boolean;
  email?: string;
}

/**
 * Ask the backend for a hosted-checkout URL and go there.
 *
 * The URL is built on the server so it always carries the signed-in user's id;
 * that is how the payment webhook knows whose plan to activate. A 7-day trial
 * collects card details on the checkout page — there is no card-less trial.
 *
 * Throws with a readable message on failure; callers show it to the user.
 */
export async function startCheckout(plan: PaidPlanId, trial: boolean): Promise<void> {
  const res = await authedFetch(`${MAA_CONSTANTS.BACKEND_URL}/api/payments/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan, trial }),
  });
  if (res.status === 401) {
    throw new Error('Please sign in again to continue to checkout.');
  }
  const body = (await res.json().catch(() => ({}))) as CheckoutResult & { detail?: unknown };
  if (!res.ok || !body.url) {
    throw new Error('Checkout is unavailable right now. Please try again in a moment.');
  }
  window.location.assign(body.url);
}

export function enterpriseMailto(subject = 'Enterprise Plan Inquiry'): string {
  return `mailto:${ENTERPRISE_EMAIL}?subject=${encodeURIComponent(subject)}`;
}
