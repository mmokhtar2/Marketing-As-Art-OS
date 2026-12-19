'use client';

import { BRAND_LOGO_URL } from '@/lib/brandLogo';
import { PRODUCT_NAME } from "@/lib/brand";
import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
import React from 'react';
import EntitlementsProvider, { useEntitlements } from '@/components/entitlements/EntitlementsProvider';
import { useRouter } from 'next/navigation';
import { Check, Zap, Rocket, Crown, ShieldCheck, Building2 } from 'lucide-react';
import { MaaButton, MaaCard, FigureNote } from '@/components/maa';
import {
  PLAN_CARDS,
  EARLY_ACCESS_FEATURES,
  EARLY_ACCESS_DAYS,
  enterpriseMailto,
  startCheckout,
  type PaidPlanId,
} from '@/lib/plans';

// Prices, plan copy and checkout all come from lib/plans.ts (prices and limits
// themselves are decided on the server — Backend/app/services/plans.py).
// Checkout URLs are built by the backend so they carry the signed-in user's id;
// the old static payment links that used to live here identified nobody, which is why
// a payment could not be matched to an account.
type PlanIcon = Record<PaidPlanId, React.ReactNode>;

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

const PLAN_ICONS: PlanIcon = {
  growth: <Rocket size={18} />,
  pro: <Crown size={22} />,
};

const paidPlans = PLAN_CARDS.filter((p) => p.id === 'growth' || p.id === 'pro');
const enterprise = PLAN_CARDS.find((p) => p.id === 'enterprise')!;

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
  // This page sits outside the dashboard layout, so it brings its own provider.
  return <EntitlementsProvider><PlanSelection /></EntitlementsProvider>;
}

function PlanSelection() {
  const router = useRouter();
  const { tier, loading: entitlementsLoading } = useEntitlements();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // ── PAID + TRIAL — both go through hosted checkout ──────────────────
  // A 3-day trial REQUIRES card details: it is a trial product on the
  // checkout page, and the plan is only granted when the payment provider
  // confirms it. There is no card-less trial of a paid plan.
  const lastCheckout = React.useRef<[PaidPlanId, string, boolean] | null>(null);
  const goToCheckout = async (planId: PaidPlanId, planName: string, trial: boolean) => {
    lastCheckout.current = [planId, planName, trial];
    setError(null);
    setBusy(`${planId}:${trial ? 'trial' : 'paid'}`);
    try {
      sessionStorage.setItem('maa_selected_plan', planName);
      sessionStorage.setItem('maa_plan_id', planId);
      sessionStorage.setItem('maa_trial', String(trial));
    } catch { /* storage unavailable */ }
    try {
      await startCheckout(planId, trial);
    } catch (e) {
      setError(friendlyMessage(e));
      setBusy(null);
    }
  };

  // ── EARLY ACCESS — no card, 3 days, one generation per output type ──
  // Nothing is granted here: every new account already starts in early
  // access, and the server enforces the window and the one-each rule.
  const startEarlyAccess = () => {
    try {
      sessionStorage.setItem('maa_selected_plan', 'Early Access');
      sessionStorage.setItem('maa_plan_id', 'early_access');
      sessionStorage.setItem('maa_trial', 'false');
    } catch { /* storage unavailable */ }
    router.push('/brand-dna');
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
              src={BRAND_LOGO_URL}
              alt={`${PRODUCT_NAME} logo`}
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
          {error ? (
            <div>
              <p role="alert" className="font-mono text-[11px] text-[var(--maa-danger,#ff6b6b)]">
                {error}
              </p>
              <RetryButton onRetry={() => { const a = lastCheckout.current; if (a) void goToCheckout(a[0], a[1], a[2]); }} />
            </div>
          ) : null}
        </header>

        {/* Plan cards — repeat(4, 1fr), collapsing responsively */}
        <div className="grid w-full grid-cols-4 items-stretch gap-5 maa-lg:grid-cols-2 maa-sm:grid-cols-1">
          {/* ── EARLY ACCESS CARD ── */}
          <MaaCard as="section" className="relative flex flex-col">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.3em] text-maa-55">Early Access</h2>
              <span className="text-maa-accent-label" aria-hidden="true"><Zap size={18} /></span>
            </div>
            <div>
              <p className="font-sora text-4xl font-semibold tracking-tight text-white">Free</p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                {EARLY_ACCESS_DAYS} days · no card
              </p>
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-accent-label">
                One generation per output
              </p>
            </div>
            <FeatureList features={EARLY_ACCESS_FEATURES} />
            <div className="flex flex-col gap-2.5">
              <MaaButton variant="ghost" size="md" className="w-full" onClick={startEarlyAccess}>
                Request Early Access →
              </MaaButton>
            </div>
          </MaaCard>

          {paidPlans.map((plan) => (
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
                <span className="text-maa-accent-label" aria-hidden="true">{PLAN_ICONS[plan.id as PaidPlanId]}</span>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-sora text-4xl font-semibold tracking-tight text-white">${plan.price}</span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-maa-55">USD</span>
                </div>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">{plan.priceNote}</p>
              </div>

              <FeatureList features={plan.features} />

              <div className="flex flex-col gap-2.5">
                {tier === plan.id ? (
                  <>
                    <p className="text-center font-mono text-[11px] uppercase tracking-[0.18em] text-maa-accent-label">Current plan</p>
                    <MaaButton variant="ghost" size="sm" className="w-full" href={enterpriseMailto('Manage my plan')}>
                      Manage plan
                    </MaaButton>
                  </>
                ) : (
                  <MaaButton
                    variant={plan.highlight ? 'cta' : 'ghost'}
                    size="md"
                    className="w-full"
                    disabled={busy !== null || entitlementsLoading}
                    onClick={() => goToCheckout(plan.id as PaidPlanId, plan.name, false)}
                  >
                    {busy === `${plan.id}:paid` ? 'Opening checkout…'
                      : tier && tier !== 'early_access' ? `Switch to ${plan.name}` : 'Subscribe →'}
                  </MaaButton>
                )}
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
                Contact us
              </p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                Custom pricing · no online checkout
              </p>
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-accent-label">
                Dedicated Infrastructure
              </p>
            </div>

            <FeatureList features={enterprise.features} />

            <div className="flex flex-col gap-2.5">
              <a
                href={enterpriseMailto('Enterprise Quote Request')}
                className="maa-cta inline-flex w-full cursor-pointer select-none items-center justify-center gap-2 px-5 py-3 font-mono text-xs font-medium uppercase tracking-[0.14em]"
              >
                Contact us →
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
              aria-label="Illustrative Growth plan fit — demo value only"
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
