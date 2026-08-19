'use client';

/**
 * /upgrade — plan comparison + checkout hand-off.
 *
 * UI migration note (2026-08-19): restyled onto the MAA design system in
 * place. Every DodoPayments checkout URL, trial URL, plan definition and the
 * enterprise mailto below is unchanged from the pre-migration file.
 *
 * TRUTHFULNESS — the handoff personalises this screen with a logged-outcome
 * count ("388 / 500"). That is demo content and is NOT reproduced. The
 * "why Pro, for you specifically" block reads only from EntitlementsProvider:
 * the account's real tier, its real ATU usage/limit, and which features its
 * plan really enables. When entitlements have not loaded or the fetch failed
 * (the provider fails CLOSED and returns null), the block says so and renders
 * NotComputed rather than inventing a persuasive number.
 */

import React from 'react';
import { Zap, Rocket, Crown, Building2, Check, ArrowRight } from 'lucide-react';
import { useEntitlements } from '@/components/entitlements/EntitlementsProvider';
import { TIER_LABELS, type Tier } from '@/lib/entitlements';
import {
  ScreenHeader,
  MaaCard,
  MaaButton,
  MetricWall,
  FigureNote,
  NotComputed,
  type MetricCellData,
} from '@/components/maa';

const REDIRECT = encodeURIComponent('https://www.marketingasart.art/payment-confirm');
const DODO = {
  creator:       `https://checkout.dodopayments.com/buy/pdt_0NdrfuhUpC3o2OiXIE8gC?quantity=1&redirect_url=${REDIRECT}`,
  creator_trial: `https://checkout.dodopayments.com/buy/pdt_0NgqNkzPweP2kuDi25qEE?quantity=1&redirect_url=${REDIRECT}`,
  growth:        `https://checkout.dodopayments.com/buy/pdt_0NdrgOCxzXIjzhM0DIQcA?quantity=1&redirect_url=${REDIRECT}`,
  growth_trial:  `https://checkout.dodopayments.com/buy/pdt_0NgqO89tecGAWcPvn5jdE?quantity=1&redirect_url=${REDIRECT}`,
  pro:           `https://checkout.dodopayments.com/buy/pdt_0NdzV1wa8C08626kQ108Q?quantity=1&redirect_url=${REDIRECT}`,
  pro_trial:     `https://checkout.dodopayments.com/buy/pdt_0NgqO3L8FgfX5S8mHFJ7E?quantity=1&redirect_url=${REDIRECT}`,
};

const PLANS = [
  {
    id: 'creator', name: 'Creator', price: '399', accent: '#6366F1',
    icon: <Zap size={20} aria-hidden="true" />, highlight: false,
    tagline: 'For freelancers, consultants & solo founders',
    features: [
      '1 Brand Workspace',
      '10 AI Campaigns / month',
      'Bilingual Arabic / English Generation',
      'Content Calendar (30 posts/mo)',
      '40 AI Image Generations / month',
      '3 Landing Pages / month',
      '100 Lead Captures / month',
      'Analytics Dashboard (5 KPIs)',
      'Meta & Twitter/X Integrations',
      'GA4 & Tracking Pixel Setup',
    ],
    cta: 'Start Creator',
    link: DODO.creator,
    trialLink: DODO.creator_trial,
  },
  {
    id: 'growth', name: 'Growth', price: '799', accent: '#00E5FF',
    icon: <Rocket size={20} aria-hidden="true" />, highlight: true,
    tagline: 'For growing businesses ready to scale',
    features: [
      'Everything in Creator',
      'Full Strategy Engine (90-day plans)',
      'WhatsApp Business Inbox + 500 Messages',
      'CRM Pipeline & AI Lead Scoring',
      'Market Intelligence & SWOT Analysis',
      'A/B Testing & Campaign Scoring',
      'Funnel & Revenue Analytics',
      '5 Automation Rules',
      'Google Ads, TikTok, LinkedIn, YouTube',
      'Unlimited Content Generation',
      '3 Brand Workspaces',
    ],
    cta: 'Upgrade to Growth',
    link: DODO.growth,
    trialLink: DODO.growth_trial,
  },
  {
    id: 'pro', name: 'Pro', price: '1,899', accent: '#A855F7',
    icon: <Crown size={20} aria-hidden="true" />, highlight: false,
    tagline: 'For agencies managing multiple brands',
    features: [
      'Everything in Growth',
      'Unlimited Brand Workspaces',
      'White-Label Agency Mode',
      'Priority NVIDIA GPU Allocation',
      'Dedicated Account Manager',
      'Advanced Competitor Intelligence',
      'Custom AI Model Fine-tuning',
      'Full API Access',
      'Custom Reporting & Exports',
      'SLA 99.9% Uptime Guarantee',
    ],
    cta: 'Upgrade to Pro',
    link: DODO.pro,
    trialLink: DODO.pro_trial,
  },
];

/** Human label for a feature key, falling back to the key itself. */
function featureLabel(key: string) {
  return key.replace(/_/g, ' ');
}

export default function Upgrade() {
  const { loading, tier, entitlements } = useEntitlements();

  const enabled = entitlements
    ? Object.entries(entitlements.features ?? {}).filter(([, f]) => f.enabled).map(([k]) => k)
    : [];
  const disabled = entitlements
    ? Object.entries(entitlements.features ?? {}).filter(([, f]) => !f.enabled).map(([k]) => k)
    : [];

  const atu = entitlements?.atu;

  const statCells: MetricCellData[] = [
    {
      label: 'Current plan',
      value: tier ? TIER_LABELS[tier as Tier] ?? tier : null,
      caption: tier ? 'From your entitlements record' : 'Entitlements unavailable',
      valueTone: 'accent',
      note: tier ? undefined : 'not-connected',
    },
    {
      label: 'ATU used this month',
      value: atu ? atu.used_this_month.toLocaleString() : null,
      caption: atu
        ? atu.limit === null
          ? 'No limit on your plan'
          : `of ${atu.limit.toLocaleString()} included`
        : 'Entitlements unavailable',
      valueTone: 'default',
      note: atu ? undefined : 'not-connected',
    },
    {
      label: 'Features enabled',
      value: entitlements ? `${enabled.length} / ${enabled.length + disabled.length}` : null,
      caption: entitlements ? 'On your current plan' : 'Entitlements unavailable',
      valueTone: 'success',
      note: entitlements ? undefined : 'not-connected',
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        <ScreenHeader
          system="CONTROL LAYER"
          route="/upgrade"
          title="Scale your reach"
          status={
            loading
              ? { text: 'LOADING ENTITLEMENTS', tone: 'warning' }
              : tier
                ? { text: `PLAN · ${(TIER_LABELS[tier as Tier] ?? tier).toUpperCase()}`, tone: 'success' }
                : { text: 'ENTITLEMENTS NOT AVAILABLE', tone: 'warning' }
          }
        />

        <div className="grid grid-cols-[1fr_360px] gap-6 maa-lg:grid-cols-1">
          {/* ── Rationale ── */}
          <MaaCard as="section" highlighted className="flex flex-col gap-4">
            <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Why Pro, for you specifically
            </h2>

            {loading ? (
              <p className="text-[13px] leading-relaxed text-maa-55">Reading your entitlements…</p>
            ) : entitlements ? (
              <p className="text-[13px] leading-relaxed text-maa-72">
                You are on {TIER_LABELS[tier as Tier] ?? tier}. That plan enables{' '}
                {enabled.length} of the {enabled.length + disabled.length} features tracked on
                your account
                {atu
                  ? atu.limit === null
                    ? `, and your ATU usage this month is ${atu.used_this_month.toLocaleString()} against no set limit`
                    : `, and you have used ${atu.used_this_month.toLocaleString()} of ${atu.limit.toLocaleString()} ATU this month`
                  : ''}
                . {disabled.length > 0
                  ? `Pro is the tier that opens the ${disabled.length} you cannot reach today.`
                  : 'Nothing tracked on your account is currently gated.'}
              </p>
            ) : (
              <>
                <p className="text-[13px] leading-relaxed text-maa-72">
                  Your entitlements could not be read, so this rationale cannot be personalised to
                  your account. Outcome counts, usage totals and feature gaps all render as{' '}
                  <NotComputed /> rather than as estimated figures.
                </p>
                <div>
                  <FigureNote kind="not-connected" prefix="ACCOUNT STATE" />
                </div>
              </>
            )}

            <MetricWall cells={statCells} columns={3} />

            <div className="flex flex-wrap gap-3">
              <MaaButton href={DODO.pro}>
                Upgrade to Pro <ArrowRight size={14} aria-hidden="true" />
              </MaaButton>
              <MaaButton href="/plan-selection" variant="ghost">
                Compare all plans
              </MaaButton>
            </div>
          </MaaCard>

          {/* ── Right rail ── */}
          <aside className="flex flex-col gap-4">
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                What you keep
              </h2>
              {entitlements && enabled.length > 0 ? (
                <ul className="flex flex-col gap-1.5">
                  {enabled.map(k => (
                    <li key={k} className="flex items-start gap-2 text-[12px] capitalize leading-relaxed text-maa-72">
                      <Check size={12} className="mt-1 shrink-0 text-maa-success" aria-hidden="true" />
                      {featureLabel(k)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] leading-relaxed text-maa-55">
                  <NotComputed /> — no entitlement record available for this account.
                </p>
              )}
            </MaaCard>

            <MaaCard as="section" muted={!entitlements} className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                What you are not using
              </h2>
              {entitlements && disabled.length > 0 ? (
                <ul className="flex flex-col gap-1.5">
                  {disabled.map(k => (
                    <li key={k} className="text-[12px] capitalize leading-relaxed text-maa-45">
                      {featureLabel(k)}
                    </li>
                  ))}
                </ul>
              ) : entitlements ? (
                <p className="text-[12px] leading-relaxed text-maa-55">
                  Every tracked feature is enabled on your plan.
                </p>
              ) : (
                <p className="text-[12px] leading-relaxed text-maa-55">
                  <NotComputed /> — no entitlement record available for this account.
                </p>
              )}
            </MaaCard>
          </aside>
        </div>

        {/* ── Plans ── */}
        <ul className="grid grid-cols-3 gap-3.5 maa-lg:grid-cols-1">
          {PLANS.map(plan => (
            <MaaCard as="li" key={plan.id} highlighted={plan.highlight} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2" style={{ color: plan.accent }}>
                  {plan.icon}
                  <h2 className="font-sora text-[16px] leading-none">{plan.name}</h2>
                  {plan.highlight ? (
                    <span className="ml-auto rounded-maa-chip border border-maa-accent bg-[rgba(232,176,75,0.08)] px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                      Most popular
                    </span>
                  ) : null}
                </div>
                <p className="text-[12px] leading-relaxed text-maa-45">{plan.tagline}</p>
                <p className="font-sora text-[26px] font-light leading-none text-white">
                  ${plan.price}
                  <span className="ml-1 font-mono text-[11px] text-maa-38">/ month</span>
                </p>
              </div>

              <ul className="flex flex-1 flex-col gap-2">
                {plan.features.map(f => (
                  <li key={f} className="flex items-start gap-2 text-[12px] leading-relaxed text-maa-62">
                    <Check size={12} className="mt-1 shrink-0" style={{ color: plan.accent }} aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-2">
                <a
                  href={plan.link}
                  className="maa-cta inline-flex items-center justify-center gap-2 px-5 py-3 font-mono text-xs uppercase tracking-[0.14em]"
                >
                  {plan.cta} <ArrowRight size={14} aria-hidden="true" />
                </a>
                <a
                  href={plan.trialLink}
                  className="maa-ghost inline-flex items-center justify-center px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em]"
                >
                  Start 7-day free trial
                </a>
              </div>
            </MaaCard>
          ))}
        </ul>

        {/* ── Enterprise ── */}
        <MaaCard as="section" className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-maa-control border border-maa"
            >
              <Building2 size={22} className="text-maa-violet-text" />
            </span>
            <div>
              <h2 className="font-sora text-[16px] text-white">Enterprise</h2>
              <p className="text-[12px] text-maa-45">500+ employees · Multi-brand · Custom SLAs</p>
              <p className="mt-1 font-sora text-[15px] text-maa-violet-text">From $5,000 / month</p>
            </div>
          </div>
          <div className="flex flex-col gap-2.5">
            <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
              {['Dedicated GPU Infrastructure', 'Private AI Environment', 'Custom SLA', 'White-Glove Onboarding'].map(f => (
                <li key={f} className="flex items-center gap-1.5 text-[11px] text-maa-55">
                  <Check size={11} className="text-maa-violet-text" aria-hidden="true" />
                  {f}
                </li>
              ))}
            </ul>
            <a
              href="mailto:enterprise@marketingasart.art?subject=Enterprise%20Plan%20Inquiry"
              className="maa-cta inline-flex items-center justify-center gap-2 px-5 py-3 font-mono text-xs uppercase tracking-[0.14em]"
            >
              Contact Sales <ArrowRight size={14} aria-hidden="true" />
            </a>
          </div>
        </MaaCard>

        <p className="text-center font-mono text-[10px] uppercase tracking-[0.14em] text-maa-38">
          All plans include AI Safety Guard · Payments processed securely via DodoPay · Cancel anytime
        </p>

      </div>
    </div>
  );
}
