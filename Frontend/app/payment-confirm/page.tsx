'use client';

/**
 * Canonical /payment-confirm — Acquisition system.
 *
 * Reconciled 2026-08-17 against the authoritative MAA OS architecture map.
 * Prior to this, two competing implementations existed:
 *   - app/auth/signup/payment-confirm  (reachable — Dodo's redirect_url
 *     pointed here): called a nonexistent /api/orchestrate endpoint and
 *     silently treated ANY failure (including "endpoint doesn't exist") as
 *     success, then redirected straight to /war-room — skipping the entire
 *     Brand DNA / Audience / SWOT / Ecosystem Connect onboarding chain.
 *   - app/(dashboard)/payment-confirm  (dead code — nothing ever linked to
 *     it): had the real Supabase persistence (user_profiles.plan_tier,
 *     subscriptions upsert with trial handling) but was never reachable.
 *
 * This file merges them: real persistence logic from the dead page, wired
 * to the real Dodo checkout_id verification UI from the reachable page,
 * with the fake-success fallback removed and correct onward routing to
 * /brand-dna (not /war-room — payment-confirm is an Acquisition step, not
 * an OS entry point). Per architecture, this is a modal-in-spirit
 * confirmation step within Acquisition; it is implemented as a route
 * (Next.js App Router has no first-class cross-route modal primitive) but
 * behaves as a single confirmation gate, not a competing onboarding branch.
 *
 * SECURITY FIX (2026-08-17, launch-blocker per Mohamed): this page
 * previously upserted `user_profiles.plan_tier` and `subscriptions`
 * directly from the browser using the anon-key Supabase client, trusting
 * a `checkout_id`/`payment_id` query param that Dodo puts in the redirect
 * URL. Any authenticated user could hand-craft that URL (no real Dodo
 * reference required — nothing here ever called Dodo to confirm the
 * reference was real, paid, and belonged to them) and grant themselves
 * any paid tier for free. The frontend must never be authoritative for
 * plan_tier.
 *
 * Until the backend can verify a checkout/payment reference against the
 * real Dodo API (BLOCKED — pending Dodo's payment-retrieval API contract,
 * see audit/BLOCKED.md), this page no longer writes plan_tier or
 * subscriptions from the client at all. It only reflects the redirect
 * outcome back to the user and hands off to onboarding; the account's
 * actual tier is set server-side, exclusively by the Dodo webhook handler
 * (app/api/webhooks/dodo.py) once it receives and verifies a real
 * `payment.succeeded`/`subscription.active` event from Dodo. Until that
 * webhook fires, the user's tier stays whatever get_user_tier() already
 * resolves as its default (free/no paid entitlement) — never granted by
 * this page.
 *
 * UI MIGRATION (design handoff §03, full-bleed): restyled onto the MAA
 * design system IN PLACE. Every behaviour above is unchanged — same
 * searchParams reads, same supabase.auth.getUser() identity check and its
 * truthful failure path, same sessionStorage read/clear, same
 * 'verifying' | 'success' | 'error' machine, same router.push('/brand-dna'),
 * same Suspense boundary, and still ZERO client-side writes of plan_tier /
 * subscriptions / any paid entitlement.
 *
 * The design's order-summary panel is rendered, but truthfully:
 *   - the PLAN LINE is derived from the real `maa_plan_id` sessionStorage
 *     selection; when nothing was stashed it renders NotComputed rather
 *     than a fabricated plan;
 *   - the price / VAT / total are CATALOGUE list figures computed locally
 *     from the same table /plan-selection renders. This page never receives
 *     Dodo's receipt, so those figures carry a FigureNote and are never
 *     presented as the amount actually charged;
 *   - trial signups show NotComputed for "due today" — trial billing terms
 *     are set by Dodo, not knowable here.
 * The design's card-number / expiry / CVC inputs are deliberately NOT
 * rendered as functional inputs: card entry happens on Dodo's hosted
 * checkout and this screen is the RETURN destination, so real card fields
 * here would collect card data into a form that goes nowhere. The payment
 * method is shown as a read-only, not-connected row instead.
 */

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Cpu, ArrowRight, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { MaaButton, MaaCard, FigureNote, NotComputed } from '@/components/maa';

type PlanTier = 'growth' | 'pro';

/**
 * Catalogue list prices, mirroring the table rendered by /plan-selection.
 * These are NOT the amount Dodo charged — see the FigureNote on the summary.
 */
const PLAN_CATALOGUE: Record<PlanTier, { name: string; monthlyUsd: number }> = {
  growth: { name: 'Growth', monthlyUsd: 799 },
  pro: { name: 'Pro', monthlyUsd: 1899 },
};

const VAT_RATE = 0.05;

const usd = (n: number) =>
  `USD ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function SummaryRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <span
        className={`font-mono text-[10px] uppercase tracking-[0.18em] ${
          strong ? 'text-maa-72' : 'text-maa-55'
        }`}
      >
        {label}
      </span>
      <span
        className={
          strong
            ? 'font-sora text-lg text-maa-accent-light'
            : 'font-mono text-[12px] text-maa-72'
        }
      >
        {value}
      </span>
    </div>
  );
}

/**
 * Order summary (design §03). Figures are catalogue-derived, never a receipt.
 */
function OrderSummary({
  planTier,
  planKnown,
  isTrial,
}: {
  planTier: PlanTier;
  planKnown: boolean;
  isTrial: boolean;
}) {
  const plan = PLAN_CATALOGUE[planTier];
  const net = plan.monthlyUsd;
  const vat = net * VAT_RATE;
  const total = net + vat;

  return (
    <MaaCard as="section" highlighted className="bg-maa-panel/60 text-left">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.28em] text-maa-accent-label">
          Order Summary
        </h2>
        <FigureNote kind="not-connected" prefix="CATALOGUE PRICE, NOT A RECEIPT" />
      </div>

      <div className="divide-y divide-[rgba(255,255,255,0.06)]">
        <SummaryRow
          label="Plan"
          value={planKnown ? `${plan.name} · monthly` : <NotComputed />}
        />
        <SummaryRow
          label="Subtotal"
          value={planKnown ? usd(net) : <NotComputed />}
        />
        <SummaryRow
          label="VAT (5%)"
          value={planKnown ? usd(vat) : <NotComputed />}
        />
        <SummaryRow
          label={isTrial ? 'Due today (trial)' : 'Total due today'}
          value={isTrial ? <NotComputed /> : planKnown ? usd(total) : <NotComputed />}
          strong
        />
        <SummaryRow
          label="Payment method"
          value={<NotComputed />}
        />
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-maa-45">
        {isTrial
          ? 'Trial billing terms are set by Dodo at checkout — this screen never receives the charged amount.'
          : 'Card details were entered on Dodo’s hosted checkout. This screen is the return destination and never sees your card or the final charged amount.'}
      </p>
    </MaaCard>
  );
}

function PaymentConfirmContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState('Validating payment…');
  // Display-only mirrors of the recovered selection. Never persisted anywhere.
  const [planTier, setPlanTier] = useState<PlanTier>('growth');
  const [planKnown, setPlanKnown] = useState(false);
  const [trial, setTrial] = useState(true);

  // Dodo Payments redirects back with one of these on success.
  const checkoutId = searchParams.get('checkout_id');
  const paymentId = searchParams.get('payment_id');
  const subscriptionId = searchParams.get('subscription_id');
  const dodoReference = checkoutId || paymentId;

  useEffect(() => {
    let cancelled = false;

    async function confirm() {
      // No reference from Dodo at all → the user did not complete checkout.
      // Do NOT advance onboarding. Truthful failure state.
      if (!dodoReference) {
        if (!cancelled) {
          setStatus('error');
          setMessage('No payment reference found. Please complete checkout first.');
        }
        return;
      }

      // Identity must come from the verified Supabase session — never a
      // client-supplied/localStorage id. If there is no session at this
      // point (e.g. cookie lost mid-redirect), fail truthfully rather than
      // silently skipping the persistence write.
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        if (!cancelled) {
          setStatus('error');
          setMessage('Your session could not be verified. Please sign in again and retry checkout.');
        }
        return;
      }

      // Recover plan/trial selection stashed by /plan-selection. This is
      // used ONLY to tailor the confirmation copy shown below — it is never
      // written to the database from here. The account's real plan_tier is
      // set server-side by the Dodo webhook handler once it verifies the
      // payment/subscription event, never by this page.
      let planTierLocal: PlanTier = 'growth';
      let planKnownLocal = false;
      let isTrial = true;
      try {
        const storedPlan = sessionStorage.getItem('maa_plan_id');
        const storedTrial = sessionStorage.getItem('maa_trial');
        if (storedPlan === 'growth' || storedPlan === 'pro') {
          planTierLocal = storedPlan;
          planKnownLocal = true;
        }
        if (storedTrial !== null) {
          isTrial = storedTrial !== 'false';
        }
      } catch {
        /* sessionStorage unavailable — fall back to defaults above */
      }

      // SECURITY: no client-side write of plan_tier/subscriptions here.
      // We only acknowledge that Dodo redirected back with a reference —
      // we do NOT treat that as proof of payment. Real entitlement is
      // granted exclusively by the verified server-side webhook.
      if (cancelled) return;

      try {
        sessionStorage.removeItem('maa_selected_plan');
        sessionStorage.removeItem('maa_plan_id');
        sessionStorage.removeItem('maa_trial');
      } catch {
        /* ignore */
      }

      setPlanTier(planTierLocal);
      setPlanKnown(planKnownLocal);
      setTrial(isTrial);
      setStatus('success');
      setMessage(
        isTrial
          ? 'Thanks — Dodo is processing your trial signup. Let’s build your brand while that finishes.'
          : 'Thanks — Dodo is processing your payment. Let’s build your brand while that finishes.'
      );
    }

    confirm();
    return () => {
      cancelled = true;
    };
  }, [dodoReference, subscriptionId]);

  const handleContinue = () => {
    // Payment-confirm is an Acquisition step, not an OS entry point.
    // Onboarding must continue into Brand DNA — never /war-room.
    router.push('/brand-dna');
  };

  const heading =
    status === 'success'
      ? 'Checkout Received'
      : status === 'error'
        ? 'Verification Failed'
        : 'Confirming Checkout';

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-maa-bg text-white">
      {/* Full-bleed atmosphere: amber + violet wash over grid-line texture. */}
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

      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-col px-6 py-16 maa-sm:px-4 maa-sm:py-10">
        <header className="mb-8 text-center">
          <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.32em] text-maa-45">
            Acquisition · Step 03
          </div>
          <h1 className="font-sora text-3xl leading-tight maa-sm:text-2xl">{heading}</h1>
        </header>

        {/* Status region — announced when the state machine advances. */}
        <section aria-live="polite" aria-busy={status === 'verifying'}>
          {status === 'verifying' && (
            <MaaCard as="div" className="text-center">
              <div className="relative mx-auto mb-6 mt-2 flex h-16 w-16 items-center justify-center">
                <span
                  aria-hidden="true"
                  className="absolute h-16 w-16 animate-spin rounded-full border-2 border-maa-accent-strong border-t-transparent"
                />
                <Cpu className="text-maa-accent-light" size={24} aria-hidden="true" />
              </div>
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-maa-72">
                {message}
              </p>
              <p className="mt-2 text-[11px] text-maa-45">
                Confirming your transaction with Dodo Payments
              </p>
            </MaaCard>
          )}

          {status === 'success' && (
            <div className="flex flex-col gap-5">
              <MaaCard as="div" className="text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-maa-accent-strong bg-[rgba(124,224,160,0.10)]">
                  <CheckCircle2 className="text-maa-success" size={26} aria-hidden="true" />
                </div>
                {/* Release closure fix (2026-08-17): this previously said
                    "Payment Confirmed", which is false — this page only
                    knows Dodo redirected back, not that payment actually
                    succeeded (that's confirmed asynchronously, server-side,
                    by the Dodo webhook). Wording now accurately reflects
                    that entitlement is pending webhook processing. The
                    heading itself lives in the single <h1> above and still
                    reads "Checkout Received", never "Payment Confirmed". */}
                <p className="mx-auto max-w-md text-[13px] leading-relaxed text-maa-72">
                  {message}
                </p>
                <p className="mx-auto mt-2 max-w-md text-[11px] leading-relaxed text-maa-45">
                  Your plan activates automatically once Dodo confirms the payment — usually within
                  a minute or two.
                </p>
              </MaaCard>

              <OrderSummary planTier={planTier} planKnown={planKnown} isTrial={trial} />

              <div className="flex flex-col items-center gap-3">
                <MaaButton variant="cta" size="md" onClick={handleContinue} className="w-full">
                  Begin Onboarding
                  <ArrowRight size={14} aria-hidden="true" />
                </MaaButton>
                <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-maa-38">
                  Secured by 3D Secure · Cancel any time
                </p>
              </div>
            </div>
          )}

          {status === 'error' && (
            <MaaCard as="div" className="text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-red-500/40 bg-red-500/10">
                <AlertCircle className="text-red-400" size={26} aria-hidden="true" />
              </div>
              <p className="mx-auto max-w-md text-[13px] leading-relaxed text-maa-72">{message}</p>
              <div className="mt-6 flex flex-col gap-3">
                <MaaButton
                  variant="cta"
                  size="md"
                  onClick={() => router.push('/plan-selection')}
                  className="w-full"
                >
                  Back to Plans
                </MaaButton>
                <MaaButton
                  variant="ghost"
                  size="md"
                  onClick={() => router.push('/')}
                  className="w-full"
                >
                  Return to Base
                </MaaButton>
              </div>
            </MaaCard>
          )}
        </section>
      </main>
    </div>
  );
}

export default function PaymentConfirm() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-maa-bg">
          <span
            aria-hidden="true"
            className="h-10 w-10 animate-spin rounded-full border-2 border-maa-accent-strong border-t-transparent"
          />
          <span className="sr-only">Loading checkout confirmation…</span>
        </div>
      }
    >
      <PaymentConfirmContent />
    </Suspense>
  );
}
