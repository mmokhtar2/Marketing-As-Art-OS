'use client';

/**
 * /payment-confirm: placeholder while online payment is being set up.
 *
 * No payment provider is connected (the previous one was removed; its replacement is not wired
 * yet), so there is nothing to confirm. This page never claims a payment happened and never
 * grants a plan: the tier is only ever written by the backend after a verified provider webhook
 * (see Backend/app/services/payment_provider.py). It exists so old return links, bookmarks and
 * /auth/signup/payment-confirm redirects land on a working screen, and so the onboarding chain
 * continues: Brand DNA -> Audience -> SWOT -> Ecosystem Connect.
 */
import React from 'react';
import { ArrowRight, Cpu } from 'lucide-react';
import { MaaButton, MaaCard } from '@/components/maa';

export default function PaymentConfirm() {
  return (
    <div className="relative flex min-h-screen w-full items-center justify-center bg-maa-bg px-4 text-white">
      <MaaCard className="w-full max-w-lg p-8 text-center">
        <Cpu className="mx-auto mb-4 h-8 w-8 text-maa-72" aria-hidden="true" />
        <h1 className="text-[22px] leading-snug">Online payment is being set up</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-maa-72">
          Nothing was charged and no plan has changed. You can keep building your brand now with
          Early Access, and choose a paid plan as soon as payment opens.
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <MaaButton href="/brand-dna" variant="cta" size="sm">
            Continue to Brand DNA <ArrowRight className="ml-1 inline h-4 w-4" aria-hidden="true" />
          </MaaButton>
          <MaaButton href="/plan-selection" variant="ghost" size="sm">Back to plans</MaaButton>
        </div>
      </MaaCard>
    </div>
  );
}
