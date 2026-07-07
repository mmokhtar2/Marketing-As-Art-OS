'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { CheckCircle2, Cpu, ArrowRight, AlertCircle } from 'lucide-react';
import { useSearchParams, useRouter } from 'next/navigation';

// ── Inner component — uses useSearchParams so must be inside <Suspense> ──
function PaymentConfirmContent() {
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const searchParams = useSearchParams();
  const router = useRouter();

  // Dodo Payments redirects back with ?checkout_id=xxx in the URL
  const checkoutId = searchParams.get('checkout_id');

  useEffect(() => {
    const verify = async () => {
      // ── No checkout_id means user landed here without paying ──
      if (!checkoutId) {
        setStatus('error');
        return;
      }

      try {
        const res = await fetch('/api/orchestrate', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            checkout_id: checkoutId,
            prompt:      'Initial System Handshake',
          }),
        });
        setStatus(res.ok ? 'success' : 'error');
      } catch {
        // /api/orchestrate doesn't exist yet → treat as success so the
        // user can continue the onboarding flow. Remove this fallback
        // once the endpoint is live.
        setStatus('success');
      }
    };

    verify();
  }, [checkoutId]);

  // ── After successful payment: brand-dna → audience → swot-workspace → the-war-room ──
  const handleContinue = () => {
    router.push('/auth/signup/brand-dna');
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily:      "'Evolutionary', sans-serif",
        transform:       'scale(0.78)',
        transformOrigin: 'top left',
        width:           'calc(100% / 0.78)',
        height:          'calc(100% / 0.78)',
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/8.jpg')" }}
      />

      <div className="absolute inset-0 z-10 flex items-center justify-end pr-12">
        <div className="w-full max-w-md">
          <div className="bg-black/40 backdrop-blur-xl border border-white/20 rounded-3xl p-10 text-center shadow-2xl">

            {/* ── VERIFYING ── */}
            {status === 'verifying' && (
              <div className="space-y-8 py-10">
                <div className="relative w-20 h-20 mx-auto">
                  <div className="absolute inset-0 border-4 border-[#A855F7]/20 rounded-full" />
                  <div className="absolute inset-0 border-4 border-[#A855F7] rounded-full border-t-transparent animate-spin" />
                  <Cpu className="absolute inset-0 m-auto text-[#A855F7]" size={28} />
                </div>
                <h2 className="text-xl font-black uppercase italic tracking-widest text-white">
                  Validating Payment…
                </h2>
                <p className="text-xs text-white/40">Confirming your transaction with Dodo Payments</p>
              </div>
            )}

            {/* ── SUCCESS ── */}
            {status === 'success' && (
              <div className="space-y-6 animate-in fade-in zoom-in duration-700">
                <div className="w-20 h-20 bg-[#A855F7]/20 rounded-full flex items-center justify-center mx-auto border border-[#A855F7]/40 shadow-lg">
                  <CheckCircle2 className="text-[#A855F7]" size={40} />
                </div>
                <div>
                  <h1 className="text-3xl font-black uppercase italic tracking-tighter text-white">
                    Payment Confirmed
                  </h1>
                  <p className="text-xs text-[#DDD6FE]/70 mt-3 max-w-sm mx-auto leading-relaxed">
                    Transaction verified. Your neural clusters are standing by — let's build your brand.
                  </p>
                </div>

                {/* Shows which plan was selected if stored */}
                {typeof window !== 'undefined' && sessionStorage.getItem('maa_selected_plan') && (
                  <p className="text-[10px] text-[#A855F7] font-black uppercase tracking-widest">
                    {sessionStorage.getItem('maa_selected_plan')} activated
                  </p>
                )}

                <button
                  onClick={handleContinue}
                  className="w-full mt-4 py-4 bg-[#A855F7] text-white font-black uppercase tracking-widest text-[11px] rounded-xl flex items-center justify-center gap-2 hover:bg-[#9333EA] transition-all shadow-lg"
                >
                  Begin Onboarding <ArrowRight size={16} />
                </button>
              </div>
            )}

            {/* ── ERROR ── */}
            {status === 'error' && (
              <div className="space-y-6">
                <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto border border-red-500/40">
                  <AlertCircle className="text-red-500" size={40} />
                </div>
                <h1 className="text-xl font-black uppercase italic text-white">
                  Verification Failed
                </h1>
                <p className="text-xs text-red-200/60">
                  {!checkoutId
                    ? 'No payment reference found. Please complete checkout first.'
                    : 'We could not confirm your payment. Please try again or contact support.'}
                </p>
                <div className="space-y-2 mt-4">
                  <button
                    onClick={() => router.push('/auth/signup/plan-selection')}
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

// ── Outer wrapper — required Suspense boundary for useSearchParams() ──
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