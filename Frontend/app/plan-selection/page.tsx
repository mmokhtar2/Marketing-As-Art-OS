'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Check, Zap, Rocket, Crown, ShieldCheck, Building2 } from 'lucide-react';
import { MaaButton, MaaCard, FigureNote } from '@/components/maa';

// ─────────────────────────────────────────────
// DODO PAYMENT LINKS — live product IDs (updated July 2026)
// ─────────────────────────────────────────────
// Canonical top-level payment-confirm route (reconciled 2026-08-17 — was
// /auth/signup/payment-confirm, an implementation artifact; the MAA OS
// architecture map defines /payment-confirm as a top-level Acquisition route).
const REDIRECT = encodeURIComponent('https://www.marketingasart.art/payment-confirm');

// Plan ids whose free trial skips the payment step entirely and start the
// 7-day trial immediately. Default 'pro' (the 1,899 tier); set the env var to
// change the list, or to an empty string to send every trial via checkout.
const TRIAL_SKIP_CHECKOUT: string[] = (
  process.env.NEXT_PUBLIC_TRIAL_SKIP_CHECKOUT ?? 'pro'
).split(',').map((p) => p.trim()).filter(Boolean);

const DODO_LINKS = {
  creator:        `https://checkout.dodopayments.com/buy/pdt_0NdrfuhUpC3o2OiXIE8gC?quantity=1&redirect_url=${REDIRECT}`,
  creator_trial:  `https://checkout.dodopayments.com/buy/pdt_0NgqNkzPweP2kuDi25qEE?quantity=1&redirect_url=${REDIRECT}`,
  growth:         `https://checkout.dodopayments.com/buy/pdt_0NdrgOCxzXIjzhM0DIQcA?quantity=1&redirect_url=${REDIRECT}`,
  growth_trial:   `https://checkout.dodopayments.com/buy/pdt_0NgqO89tecGAWcPvn5jdE?quantity=1&redirect_url=${REDIRECT}`,
  pro:            `https://checkout.dodopayments.com/buy/pdt_0NdzV1wa8C08626kQ108Q?quantity=1&redirect_url=${REDIRECT}`,
  pro_trial:      `https://checkout.dodopayments.com/buy/pdt_0NgqO3L8FgfX5S8mHFJ7E?quantity=1&redirect_url=${REDIRECT}`,
} as const;

type PlanId = 'creator' | 'growth' | 'pro';

// Onboarding wizard tracker (§03). This is a STATIC sequence label describing
// the six-screen onboarding path — it is not live progress state, and the app
// has no step-state source. Step 1 is the current screen.
const WIZARD_STEPS = [
  'PLAN',
  'PAYMENT',
  'BRAND DNA',
  'AUDIENCE',
  'ECOSYSTEM',
  'INITIALIZE',
];

// The design's "fit score" for the Growth recommendation. There is NO scoring
// model behind this in the application — it is demo content in the handoff.
// It therefore renders with a FigureNote and is never presented as computed.
const GROWTH_FIT_PERCENT = 78;

const plans: {
  id: PlanId; name: string; price: string; currency: string;
  period: string; hasTrial: boolean; icon: React.ReactNode;
  features: string[]; highlight: boolean;
}[] = [
  {
    id: 'creator', name: 'Creator', price: '399', currency: 'USD',
    period: '/ month', hasTrial: true, icon: <Zap size={18} />,
    features: [
      '1 Brand Workspace',
      '10 AI Campaigns / month',
      'Bilingual Arabic / English Generation',
      'Content Calendar & Scheduling (30 posts)',
      '40 AI Image Generations / month',
      '3 Landing Pages / month',
      '100 Lead Captures / month',
      'Analytics Dashboard (5 KPIs)',
      'Meta & Twitter/X Integrations',
      'GA4 & Tracking Pixel Setup',
      'AI Safety Guard (all tiers)',
    ],
    highlight: false,
  },
  {
    id: 'growth', name: 'Growth', price: '799', currency: 'USD',
    period: '/ month', hasTrial: true, icon: <Rocket size={18} />,
    features: [
      'Everything in Creator',
      'Full Strategy Engine (90-day plans)',
      'WhatsApp Business Inbox & 500 Messages',
      'CRM Pipeline & AI Lead Scoring',
      'Market Intelligence & SWOT Analysis',
      'A/B Testing & Campaign Scoring',
      'Funnel & Revenue Analytics',
      '5 Automation Rules',
      'Google Ads, TikTok, LinkedIn, YouTube',
      'Unlimited Content Generation',
      'Cross-Session AI Memory',
    ],
    highlight: true,
  },
  {
    id: 'pro', name: 'Pro', price: '1,899', currency: 'USD',
    period: '/ month', hasTrial: true, icon: <Crown size={22} />,
    features: [
      'Everything in Growth',
      'Autonomous Campaign Execution',
      'Voice AI (Arabic + English)',
      'RLHF Self-Improving ML Infrastructure',
      'Neural OS API Access',
      'Performance Forecasting & Scenario Simulation',
      'Revenue Impact Simulator',
      'Win Probability & CRM Sync (HubSpot/Zoho/Salesforce)',
      '5,000 WhatsApp Messages / month',
      '25 Automation Workflows',
      'Multi-Brand Workspaces',
    ],
    highlight: false,
  },
];

const ENTERPRISE_FEATURES = [
  'Everything in Pro',
  'Dedicated GPU Infrastructure',
  'Private AI Environment',
  'Custom Brand Model Fine-Tuning',
  'SSO / Azure AD Enforcement',
  'Unlimited Brand Workspaces',
  'White-Labeling',
  'Named Technical Account Manager',
  'Custom SLAs & Compliance Modules',
  'Audit Logging (12+ months)',
  'Unlimited Everything',
];

function FeatureList({ features }: { features: string[] }) {
  return (
    <ul className="mb-7 mt-5 flex-1 space-y-2">
      {features.map((f) => (
        <li key={f} className="flex items-start gap-2.5 text-[11px] leading-snug text-maa-62">
          <Check size={12} className="mt-[3px] shrink-0 text-maa-accent-label" aria-hidden="true" />
          <span>{f}</span>
        </li>
      ))}
    </ul>
  );
}

function WizardTracker() {
  return (
    <nav aria-label="Onboarding progress" className="w-full max-w-5xl">
      <div className="mb-3 flex items-center justify-center gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.32em] text-maa-45">Onboarding</span>
        <FigureNote kind="local-demo" prefix="SEQUENCE LABEL" />
      </div>
      <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2">
        {WIZARD_STEPS.map((step, i) => {
          const isCurrent = i === 0;
          return (
            <li key={step} className="flex items-center gap-2">
              <span
                aria-current={isCurrent ? 'step' : undefined}
                className={`rounded-maa-chip border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] ${
                  isCurrent ? 'border-maa-accent text-maa-accent-label' : 'border-maa text-maa-55'
                }`}
              >
                {i + 1} {step}
              </span>
              {i < WIZARD_STEPS.length - 1 ? (
                <span aria-hidden="true" className="font-mono text-[10px] text-maa-38">→</span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default function PlanSelectionPage() {
  const router = useRouter();
  void router; // preserved from the pre-migration file; checkout navigation uses window.location (external URL)

  // ── PAID FLOW — direct subscribe → Dodo checkout ────────────────────
  const handleSubscribe = (planId: PlanId, planName: string) => {
    try {
      sessionStorage.setItem('maa_selected_plan', planName);
      sessionStorage.setItem('maa_plan_id', planId);
      sessionStorage.setItem('maa_trial', 'false');
    } catch { /* storage unavailable */ }
    window.location.href = DODO_LINKS[planId];
  };

  // ── FREE TRIAL FLOW ────────────────────────────────────────────────
  // Plans listed in NEXT_PUBLIC_TRIAL_SKIP_CHECKOUT start their 7-day trial
  // immediately and go straight to Brand DNA — no card, no Dodo checkout.
  // Everything else keeps the existing checkout-first trial.
  //
  // Default is 'pro' (the 1,899 tier). Set the env var to change the list,
  // or to an empty string to send every trial back through checkout.
  const handleFreeTrial = (planId: PlanId, planName: string) => {
    try {
      sessionStorage.setItem('maa_selected_plan', planName);
      sessionStorage.setItem('maa_plan_id', planId);
      sessionStorage.setItem('maa_trial', 'true');
    } catch { /* storage unavailable */ }

    if (TRIAL_SKIP_CHECKOUT.includes(planId)) {
      router.push('/brand-dna');
      return;
    }

    /* eslint-disable-next-line react-hooks/immutability --
       External navigation. This leaves the Next app entirely (OAuth provider /
       hosted checkout), so useRouter().push() cannot be used — it only handles
       internal routes. Assigning window.location.href is the correct API here;
       the react-hooks/immutability rule is over-firing on a browser global. */
    window.location.href = DODO_LINKS[`${planId}_trial` as keyof typeof DODO_LINKS];
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-maa-bg text-white">
      {/* Ambient hero wash + grid texture (decorative) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage:
            'radial-gradient(60% 45% at 18% 12%, rgba(232,176,75,0.16), transparent 70%), radial-gradient(55% 45% at 84% 8%, rgba(139,92,246,0.14), transparent 72%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      <main className="relative z-10 mx-auto flex w-full max-w-[1400px] flex-col items-center px-8 py-14 maa-md:px-5 maa-sm:px-4 maa-sm:py-10">

        {/* Header */}
        <header className="mb-10 flex w-full flex-col items-center gap-6 text-center">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
              alt="Marketing As Art logo"
              className="h-10 w-10 rounded-maa-chip object-cover"
            />
            <div className="text-left">
              <h1 className="font-sora text-3xl font-semibold tracking-wide text-white maa-sm:text-2xl">
                Choose Your Plan
              </h1>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.32em] text-maa-45">
                Right Move. Right Time. Every Time.
              </p>
            </div>
          </div>

          <WizardTracker />
        </header>

        {/* Plan cards — repeat(4, 1fr), collapsing responsively */}
        <div className="grid w-full grid-cols-4 items-stretch gap-5 maa-lg:grid-cols-2 maa-sm:grid-cols-1">
          {plans.map((plan) => (
            <MaaCard
              key={plan.id}
              as="section"
              highlighted={plan.highlight}
              className="relative flex flex-col"
            >
              {plan.highlight && (
                <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-maa-chip border border-maa-accent bg-[rgba(232,176,75,0.14)] px-2.5 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.18em] text-maa-accent-label">
                  Recommended
                </span>
              )}

              <div className="mb-5 flex items-center justify-between">
                <h2 className="font-mono text-[10px] uppercase tracking-[0.3em] text-maa-55">{plan.name}</h2>
                <span className="text-maa-accent-label" aria-hidden="true">{plan.icon}</span>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-sora text-4xl font-semibold tracking-tight text-white">${plan.price}</span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-maa-55">{plan.currency}</span>
                </div>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">{plan.period}</p>
                {plan.hasTrial && (
                  <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-accent-label">
                    7 Days Free Trial Available
                  </p>
                )}
              </div>

              <FeatureList features={plan.features} />

              <div className="flex flex-col gap-2.5">
                {/* FREE TRIAL — 7-day trial via Dodo */}
                {plan.hasTrial && (
                  <MaaButton
                    variant={plan.highlight ? 'cta' : 'ghost'}
                    size="md"
                    className="w-full"
                    onClick={() => handleFreeTrial(plan.id, plan.name)}
                  >
                    Start Free Trial →
                  </MaaButton>
                )}

                {/* SUBSCRIBE NOW — direct payment via Dodo */}
                <MaaButton
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => handleSubscribe(plan.id, plan.name)}
                >
                  Subscribe Now (No Trial)
                </MaaButton>
              </div>
            </MaaCard>
          ))}

          {/* ── ENTERPRISE CARD ── */}
          <MaaCard as="section" className="relative flex flex-col">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.3em] text-maa-55">Enterprise</h2>
              <span className="text-maa-accent-label" aria-hidden="true"><Building2 size={22} /></span>
            </div>

            <div>
              <p className="font-sora text-2xl font-semibold leading-tight tracking-tight text-white">
                Custom Pricing
              </p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                From ~$5,000 / month
              </p>
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-accent-label">
                Dedicated Infrastructure
              </p>
            </div>

            <FeatureList features={ENTERPRISE_FEATURES} />

            <div className="flex flex-col gap-2.5">
              {/* Real mailto link — href preserved verbatim from the pre-migration file. */}
              <a
                href="mailto:contact@marketingasart.art?subject=Enterprise%20Quote%20Request"
                className="maa-cta inline-flex w-full cursor-pointer select-none items-center justify-center gap-2 px-5 py-3 font-mono text-xs font-medium uppercase tracking-[0.14em]"
              >
                Request a Quote →
              </a>
            </div>
          </MaaCard>
        </div>

        {/* ── WHY GROWTH IS RECOMMENDED ──
            Demo content from the design handoff. No scoring model exists in the
            application, so the fit bar is explicitly labelled NOT CONNECTED and
            is never described as a computed score. */}
        <MaaCard as="section" className="mt-10 w-full">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.3em] text-maa-accent-label">
              Why Growth Is Recommended
            </h2>
            <FigureNote kind="not-connected" prefix="FIT SCORE" />
          </div>

          <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-maa-55">
            Growth is the default recommendation in the product design because it is the first
            tier that includes the full strategy engine, CRM pipeline and multi-channel
            integrations. This is an editorial recommendation, not a personalised result — no
            scoring model has evaluated your account.
          </p>

          <div className="mt-5">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-maa-45">
                Illustrative fit
              </span>
              <span className="font-mono text-[11px] text-maa-62">{GROWTH_FIT_PERCENT}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={GROWTH_FIT_PERCENT}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Illustrative Growth plan fit — demo value, not computed"
              className="h-2 w-full overflow-hidden rounded-maa-chip border border-maa bg-[rgba(255,255,255,0.03)]"
            >
              <div
                className="h-full rounded-maa-chip bg-[var(--maa-accent)]"
                style={{ width: `${GROWTH_FIT_PERCENT}%` }}
              />
            </div>
          </div>
        </MaaCard>

        {/* Footer */}
        <div className="mt-12 flex items-center gap-4 opacity-50">
          <ShieldCheck size={14} className="text-maa-accent-label" aria-hidden="true" />
          <span className="font-mono text-[9px] uppercase tracking-[0.4em] text-maa-45">
            NEURAL_ENCRYPTION_V4.2
          </span>
        </div>
      </main>
    </div>
  );
}
