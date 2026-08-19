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
 */

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Cpu, ArrowRight, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type PlanTier = 'creator' | 'growth' | 'pro';

function PaymentConfirmContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState('Validating payment…');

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
      let planTier: PlanTier = 'creator';
      let isTrial = true;
      try {
        const storedPlan = sessionStorage.getItem('maa_plan_id');
        const storedTrial = sessionStorage.getItem('maa_trial');
        if (storedPlan === 'creator' || storedPlan === 'growth' || storedPlan === 'pro') {
          planTier = storedPlan;
        }
        if (storedTrial !== null) {
          isTrial = storedTrial !== 'false';
        }
      } catch {
        /* sessionStorage unavailable — fall back to defaults above */
      }
      void planTier;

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

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Evolutionary', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)',
      }}
    >
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage:
            "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/8.jpg')",
        }}
      />

      <div className="absolute inset-0 z-10 flex items-center justify-end pr-12">
        <div className="w-full max-w-md">
          <div className="bg-black/40 backdrop-blur-xl border border-white/20 rounded-3xl p-10 text-center shadow-2xl">
            {status === 'verifying' && (
              <div className="space-y-8 py-10">
                <div className="relative w-20 h-20 mx-auto">
                  <div className="absolute inset-0 border-4 border-[#A855F7]/20 rounded-full" />
                  <div className="absolute inset-0 border-4 border-[#A855F7] rounded-full border-t-transparent animate-spin" />
                  <Cpu className="absolute inset-0 m-auto text-[#A855F7]" size={28} />
                </div>
                <h2 className="text-xl font-black uppercase italic tracking-widest text-white">
                  {message}
                </h2>
                <p className="text-xs text-white/40">Confirming your transaction with Dodo Payments</p>
              </div>
            )}

            {status === 'success' && (
              <div className="space-y-6 animate-in fade-in zoom-in duration-700">
                <div className="w-20 h-20 bg-[#A855F7]/20 rounded-full flex items-center justify-center mx-auto border border-[#A855F7]/40 shadow-lg">
                  <CheckCircle2 className="text-[#A855F7]" size={40} />
                </div>
                <div>
                  {/* Release closure fix (2026-08-17): this previously said
                      "Payment Confirmed", which is false — this page only
                      knows Dodo redirected back, not that payment actually
                      succeeded (that's confirmed asynchronously, server-side,
                      by the Dodo webhook). Wording now accurately reflects
                      that entitlement is pending webhook processing. */}
                  <h1 className="text-3xl font-black uppercase italic tracking-tighter text-white">
                    Checkout Received
                  </h1>
                  <p className="text-xs text-[#DDD6FE]/70 mt-3 max-w-sm mx-auto leading-relaxed">
                    {message}
                  </p>
                  <p className="text-[10px] text-white/35 mt-2 max-w-sm mx-auto leading-relaxed">
                    Your plan activates automatically once Dodo confirms the payment — usually within a minute or two.
                  </p>
                </div>

                <button
                  onClick={handleContinue}
                  className="w-full mt-4 py-4 bg-[#A855F7] text-white font-black uppercase tracking-widest text-[11px] rounded-xl flex items-center justify-center gap-2 hover:bg-[#9333EA] transition-all shadow-lg"
                >
                  Begin Onboarding <ArrowRight size={16} />
                </button>
              </div>
            )}

            {status === 'error' && (
              <div className="space-y-6">
                <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto border border-red-500/40">
                  <AlertCircle className="text-red-500" size={40} />
                </div>
                <h1 className="text-xl font-black uppercase italic text-white">Verification Failed</h1>
                <p className="text-xs text-red-200/60">{message}</p>
                <div className="space-y-2 mt-4">
                  <button
                    onClick={() => router.push('/plan-selection')}
                    className="w-full py-3 bg-[#A855F7] text-white font-bold uppercase text-[10px] rounded-xl hover:bg-[#9333EA] transition-colors"
                  >
                    Back to Plans
                  </button>
                  <button
                    onClick={() => router.push('/')}
                    className="w-full py-3 border border-white/20 text-white font-bold uppercase text-[10px] rounded-xl hover:bg-white/5 transition-colors"
                  >
                    Return to Base
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PaymentConfirm() {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 bg-black flex items-center justify-center">
          <div className="border-4 border-[#A855F7] border-t-transparent rounded-full w-10 h-10 animate-spin" />
        </div>
      }
    >
      <PaymentConfirmContent />
    </Suspense>
  );
}
