'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle, Loader2, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

function PaymentConfirmContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Confirming your payment…');

  useEffect(() => {
    async function confirm() {
      try {
        // DodoPay appends ?payment_id=... or ?subscription_id=... on redirect
        const paymentId     = searchParams.get('payment_id');
        const subscriptionId = searchParams.get('subscription_id');

        // Retrieve session plan data set before checkout
        let planTier = 'creator';
        let isTrial  = true;
        try {
          const storedPlan = sessionStorage.getItem('maa_plan_id') || 'creator';
          const storedTrial = sessionStorage.getItem('maa_trial') !== 'false';
          planTier = storedPlan;
          isTrial  = storedTrial;
        } catch { /* storage unavailable */ }

        // Update user_profiles with paid plan tier
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const tier = isTrial ? 'free_trial' : planTier as 'creator' | 'growth' | 'pro';

          // Update user_profiles
          await supabase
            .from('user_profiles')
            .upsert({
              user_id: user.id,
              plan_tier: tier,
              updated_at: new Date().toISOString(),
            }, { onConflict: 'user_id' });

          // Create subscription record
          const trialEnd = isTrial
            ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
            : null;

          await supabase
            .from('subscriptions')
            .upsert({
              user_id:       user.id,
              plan_tier:     tier,
              status:        'active',
              dodo_sub_id:   subscriptionId || null,
              trial_ends_at: trialEnd,
              updated_at:    new Date().toISOString(),
            }, { onConflict: 'user_id' });
        }

        // Clear session storage
        try {
          sessionStorage.removeItem('maa_selected_plan');
          sessionStorage.removeItem('maa_plan_id');
          sessionStorage.removeItem('maa_trial');
        } catch { /* ignore */ }

        setStatus('success');
        setMessage(
          isTrial
            ? 'Your 7-day free trial is active! Welcome to MAA OS.'
            : 'Payment confirmed! Welcome to MAA OS.'
        );

        // Redirect to dashboard after 3 seconds
        setTimeout(() => {
          router.push('/war-room');
        }, 3000);

      } catch (err) {
        console.error('[payment-confirm]', err);
        setStatus('error');
        setMessage('Something went wrong confirming your payment. Please contact support.');
      }
    }

    confirm();
  }, [searchParams, router]);

  return (
    <div className="text-center space-y-6 px-8 max-w-md">
      {status === 'loading' && (
        <>
          <Loader2 className="w-16 h-16 text-[#00d4ff] animate-spin mx-auto" />
          <p className="text-[#00d4ff] text-lg tracking-widest uppercase">{message}</p>
        </>
      )}
      {status === 'success' && (
        <>
          <CheckCircle className="w-16 h-16 text-[#00ffb3] mx-auto" />
          <h1 className="text-white text-2xl font-bold">{message}</h1>
          <p className="text-white/50 text-sm">Redirecting to your dashboard…</p>
        </>
      )}
      {status === 'error' && (
        <>
          <XCircle className="w-16 h-16 text-[#ff4d6a] mx-auto" />
          <h1 className="text-white text-xl font-bold">{message}</h1>
          <button
            onClick={() => router.push('/auth/signup/plan-selection')}
            className="mt-4 px-6 py-3 bg-[#00d4ff] text-black rounded-xl font-bold text-sm"
          >
            Back to Plans
          </button>
        </>
      )}
    </div>
  );
}

export default function PaymentConfirmPage() {
  return (
    <div
      className="min-h-screen flex items-center justify-center"
      style={{
        background: '#050508',
        fontFamily: "'Syne', sans-serif",
      }}
    >
      <Suspense fallback={<Loader2 className="w-16 h-16 text-[#00d4ff] animate-spin mx-auto" />}>
        <PaymentConfirmContent />
      </Suspense>
    </div>
  );
}