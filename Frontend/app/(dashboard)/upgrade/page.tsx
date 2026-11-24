'use client';

import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
/**
 * /upgrade — plan comparison + checkout hand-off.
 *
 * UI migration note (2026-08-19): restyled onto the MAA design system in
 * place. Plan definitions and checkout now come from lib/plans.ts
 * (2026-10-02): Growth, Pro and Enterprise; checkout URLs are built server-side.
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
import { Rocket, Crown, Building2, Check, ArrowRight } from 'lucide-react';
import { PLAN_CARDS, TRIAL_DAYS, enterpriseMailto, startCheckout, type PaidPlanId } from '@/lib/plans';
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

// Plans, prices and checkout come from lib/plans.ts. The old static payment links
// that used to live here carried no user id, so a payment could not be matched
// to the account that made it; checkout URLs are now built by the backend.
const ACCENTS: Record<string, string> = { growth: '#00D1FF', pro: '#E8B04B' };
const TAGLINES: Record<string, string> = {
  growth: 'For scaling teams running full-funnel marketing',
  pro: 'For agencies and multi-brand growth teams',
};
const ICONS: Record<string, React.ReactNode> = {
  growth: <Rocket size={20} aria-hidden="true" />,
  pro: <Crown size={20} aria-hidden="true" />,
};
const PLANS = PLAN_CARDS.filter(p => p.id === 'growth' || p.id === 'pro');
const ENTERPRISE = PLAN_CARDS.find(p => p.id === 'enterprise')!;

/** Human label for a feature key, falling back to the key itself. */
function featureLabel(key: string) {
  return key.replace(/_/g, ' ');
}

export default function Upgrade() {
  const { loading, tier, entitlements } = useEntitlements();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);

  // A 3-day trial requires card details on the checkout page; the plan is
  // granted only when the payment provider confirms it.
  const lastCheckout = React.useRef<[PaidPlanId, boolean] | null>(null);
  const checkout = async (plan: PaidPlanId, trial: boolean) => {
    lastCheckout.current = [plan, trial];
    setCheckoutError(null);
    setBusy(`${plan}:${trial}`);
    try {
      await startCheckout(plan, trial);
    } catch (e) {
      setCheckoutError(friendlyMessage(e));
      setBusy(null);
    }
  };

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
              <MaaButton disabled={busy !== null} onClick={() => checkout('pro', false)}>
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
        {checkoutError ? (
          <div>
            <p role="alert" className="font-mono text-[11px] text-maa-accent-label">{checkoutError}</p>
            <RetryButton onRetry={() => { const a = lastCheckout.current; if (a) void checkout(a[0], a[1]); }} />
          </div>
        ) : null}
        <ul className="grid grid-cols-2 gap-3.5 maa-lg:grid-cols-1">
          {PLANS.map(plan => (
            <MaaCard as="li" key={plan.id} highlighted={plan.highlight} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2" style={{ color: ACCENTS[plan.id] }}>
                  {ICONS[plan.id]}
                  <h2 className="font-sora text-[16px] leading-none">{plan.name}</h2>
                  {plan.highlight ? (
                    <span className="ml-auto rounded-maa-chip border border-maa-accent bg-[rgba(232,176,75,0.08)] px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                      Most popular
                    </span>
                  ) : null}
                </div>
                <p className="text-[12px] leading-relaxed text-maa-45">{TAGLINES[plan.id]}</p>
                <p className="font-sora text-[26px] font-light leading-none text-white">
                  ${plan.price}
                  <span className="ml-1 font-mono text-[11px] text-maa-38">/ month</span>
                </p>
              </div>

              <ul className="flex flex-1 flex-col gap-2">
                {plan.features.map(f => (
                  <li key={f} className="flex items-start gap-2 text-[12px] leading-relaxed text-maa-62">
                    <Check size={12} className="mt-1 shrink-0" style={{ color: ACCENTS[plan.id] }} aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => checkout(plan.id as PaidPlanId, false)}
                  className="maa-cta inline-flex items-center justify-center gap-2 px-5 py-3 font-mono text-xs uppercase tracking-[0.14em] disabled:cursor-wait disabled:opacity-60"
                >
                  {busy === `${plan.id}:false` ? 'Opening checkout…' : `Subscribe to ${plan.name}`}{' '}
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => checkout(plan.id as PaidPlanId, true)}
                  className="maa-ghost inline-flex items-center justify-center px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] disabled:cursor-wait disabled:opacity-60"
                >
                  {busy === `${plan.id}:true`
                    ? 'Opening checkout…'
                    : `Start ${TRIAL_DAYS}-day trial · card required`}
                </button>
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
              <p className="mt-1 font-sora text-[15px] text-maa-violet-text">${ENTERPRISE.price} / month</p>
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
              href={enterpriseMailto()}
              className="maa-cta inline-flex items-center justify-center gap-2 px-5 py-3 font-mono text-xs uppercase tracking-[0.14em]"
            >
              Contact Sales <ArrowRight size={14} aria-hidden="true" />
            </a>
          </div>
        </MaaCard>

        <p className="text-center font-mono text-[10px] uppercase tracking-[0.14em] text-maa-38">
          All plans include AI Safety Guard · Payments are processed by a secure payment provider · Cancel anytime
        </p>

      </div>
    </div>
  );
}
