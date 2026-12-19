import { CLAIMS } from './claims';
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
import { UserMessageError } from '@/lib/friendlyError';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

export type PaidPlanId = 'growth' | 'pro';
export type PlanId = 'early_access' | PaidPlanId | 'enterprise';

export const EARLY_ACCESS_DAYS = 3;
export const TRIAL_DAYS = 3;
export const ENTERPRISE_EMAIL = 'enterprise@biaaai.com';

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
      '1 Brand Workspace',
      'Strategy Engine (2 strategies / month)',
      'Content & Campaign Generation (within your monthly ATU budget)',
      'Bilingual Arabic / English Generation',
      'Market Intelligence & SWOT Analysis',
      'CRM Pipeline & AI Lead Scoring',
      'WhatsApp Business Inbox',
      '150 AI Images · 15 Landing Pages / month',
      '5 Automation Rules',
      `${CLAIMS.connectors} platform connectors`,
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
      '5 Brand Workspaces',
      'Strategy Engine (5 strategies / month)',
      'Performance Forecasting & Scenario Simulation',
      'Revenue Impact Simulator',
      'Deep Research (20 / month)',
      'Voice AI (Arabic + English)',
      'CRM Sync (HubSpot / Zoho / Salesforce)',
      'Neural OS API Access',
      '500 AI Images · Landing Pages (within your ATU budget)',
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
      'Brand Workspaces scoped to your agreement',
      'Dedicated infrastructure (by agreement)',
      'Private AI environment (by agreement)',
      'Custom brand model tuning (by agreement)',
      'SSO / Azure AD (by agreement)',
      'White-label (by agreement)',
      'Named Technical Account Manager',
      'Custom SLAs & Compliance Modules',
      'Audit-log retention (by agreement)',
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
 * that is how the payment webhook knows whose plan to activate. A 3-day trial
 * collects card details on the checkout page — there is no card-less trial.
 *
 * Throws with a readable message on failure; callers show it to the user.
 */
/** Not a failure: the plan change was accepted and there is no checkout page
 *  to go to. Carried as an Error so existing callers surface the message. */
export class PlanChangeNotice extends UserMessageError {}

/** No payment provider is connected yet. Not a crash: the caller shows the message and the
 *  customer continues with Early Access. */
export class PaymentsNotConfiguredNotice extends UserMessageError {}

/** A checkout failure whose message is written for the customer and may be shown as is. */
export class CheckoutError extends UserMessageError {}

/**
 * Change the plan of an account that is already subscribed. Upgrades charge
 * the prorated difference to the card on file; downgrades take effect at the
 * end of the current billing period. Returns the sentence to show the user.
 */
export async function changePlan(plan: PaidPlanId): Promise<string> {
  const call = (confirm: boolean) =>
    authedFetch(`${MAA_CONSTANTS.BACKEND_URL}/api/payments/change-plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(confirm ? { target_tier: plan, resource_selection: { confirmed: true } } : { target_tier: plan }),
    });
  let res = await call(false);
  let body = (await res.json().catch(() => ({}))) as {
    status?: string; checkout_url?: string; effective_at?: string; features_lost?: string[];
    detail?: { message?: string; error?: string };
  };
  if (res.ok && body.status === 'resource_selection_required') {
    const lost = body.features_lost?.length
      ? ` You will lose: ${body.features_lost.map((f) => f.replace(/_/g, ' ')).join(', ')}.`
      : '';
    if (!window.confirm(`Move to the lower plan at the end of this billing period?${lost}`)) {
      return 'Your plan was not changed.';
    }
    res = await call(true);
    body = await res.json().catch(() => ({}));
  }
  if (res.status === 503 && (body.detail as { error?: string } | undefined)?.error === 'payments_not_configured') {
    throw new PaymentsNotConfiguredNotice('Online payment is being set up and is not open yet. Your plan was not changed.');
  }
  if (!res.ok) throw new Error(body.detail?.message ?? 'Your plan could not be changed. Nothing was charged.');
  if (body.status === 'checkout_required' && body.checkout_url) {
    window.location.assign(body.checkout_url);
    return 'Opening checkout…';
  }
  if (body.status === 'upgrade_requested') {
    return 'Upgrade requested. The prorated difference is charged to your card on file, and the new plan starts when that payment is confirmed.';
  }
  if (body.status === 'downgrade_scheduled') {
    return `Your plan changes on ${(body.effective_at ?? '').slice(0, 10) || 'your next billing date'}. You keep your current plan until then.`;
  }
  if (body.status === 'noop') return 'You are already on this plan.';
  return 'Your plan change was received.';
}

export async function startCheckout(plan: PaidPlanId, trial: boolean): Promise<void> {
  const res = await authedFetch(`${MAA_CONSTANTS.BACKEND_URL}/api/payments/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan, trial }),
  });
  if (res.status === 401) {
    throw new CheckoutError('Please sign in again to continue to checkout.');
  }
  const body = (await res.json().catch(() => ({}))) as CheckoutResult & { detail?: { error?: string; message?: string } };
  if (res.status === 409 && body.detail?.error === 'trial_used') {
    throw new CheckoutError(body.detail.message ?? 'This account has already had a trial.');
  }
  if (res.status === 409 && body.detail?.error === 'already_subscribed') {
    // Already a paying account: move the existing subscription to this plan.
    const outcome = await changePlan(plan);
    throw new PlanChangeNotice(outcome);
  }
  if (res.status === 503 && body.detail?.error === 'payments_not_configured') {
    throw new PaymentsNotConfiguredNotice(
      'Online payment is being set up and is not open yet. Continue with Early Access now; you can pick a paid plan here as soon as payment opens.',
    );
  }
  if (!res.ok || !body.url) {
    throw new CheckoutError(
      body.detail?.message ??
        `Checkout did not open (error ${res.status}). Nothing was charged. Please try again in a moment.`,
    );
  }
  window.location.assign(body.url);
}

export function enterpriseMailto(subject = 'Enterprise Plan Inquiry'): string {
  return `mailto:${ENTERPRISE_EMAIL}?subject=${encodeURIComponent(subject)}`;
}
