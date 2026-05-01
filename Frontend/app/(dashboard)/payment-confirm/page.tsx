'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { CheckCircle2, Cpu, ArrowRight, AlertCircle } from 'lucide-react';
import { useSearchParams, useRouter } from 'next/navigation';

// ── Inner component — uses useSearchParams so must be inside <Suspense> ──
function PaymentConfirmContent() {
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const searchParams = useSearchParams();
  const router = useRouter();

  // Dodo Payments redirects back with checkout_id in the URL
  const checkoutId = searchParams.get('checkout_id');

  useEffect(() => {
    const verifyTransaction = async () => {
      if (!checkoutId) {
        setStatus('error');
        return;
      }

      try {
        const response = await fetch('/api/orchestrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            checkout_id: checkoutId,
            prompt: 'Initial System Handshake',
          }),
        });

        setStatus(response.ok ? 'success' : 'error');
      } catch {
        setStatus('error');
      }
    };

    verifyTransaction();
  }, [checkoutId]);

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
      {/* Background */}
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

            {/* ── VERIFYING ── */}
            {status === 'verifying' && (
              <div className="space-y-8 py-10">
                <div className="relative w-20 h-20 mx-auto">
                  <div className="absolute inset-0 border-4 border-[#06B6D4]/20 rounded-full" />
                  <div className="absolute inset-0 border-4 border-[#06B6D4] rounded-full border-t-transparent animate-spin" />
                  <Cpu className="absolute inset-0 m-auto text-[#06B6D4]" size={28} />
                </div>
                <h2 className="text-xl font-black uppercase italic tracking-widest text-white">
                  Validating Dodo Payment…
                </h2>
                <p className="text-xs text-white/40">Confirming your transaction with Dodo Payments</p>
              </div>
            )}

            {/* ── SUCCESS ── */}
            {status === 'success' && (
              <div className="space-y-6 animate-in fade-in zoom-in duration-700">
                <div className="w-20 h-20 bg-[#06B6D4]/20 rounded-full flex items-center justify-center mx-auto border border-[#06B6D4]/40 shadow-lg">
                  <CheckCircle2 className="text-[#06B6D4]" size={40} />
                </div>
                <div>
                  <h1 className="text-3xl font-black uppercase italic tracking-tighter text-white">
                    System Activated
                  </h1>
                  <p className="text-xs text-[#CFFAFE]/70 mt-3 max-w-sm mx-auto leading-relaxed">
                    Transaction verified via Dodo Secure Nodes. Neural clusters are now standing by.
                  </p>
                </div>
                <button
                  onClick={() => router.push('/dashboard')}
                  className="w-full mt-6 py-4 bg-[#06B6D4] text-[#164E63] font-black uppercase tracking-widest text-[11px] rounded-xl flex items-center justify-center gap-2 hover:brightness-110 transition-all shadow-lg"
                >
                  Enter The Command Hub <ArrowRight size={16} />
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
                    ? 'No payment reference found in the URL. Please complete checkout first.'
                    : 'We could not confirm your payment. Please try again or contact support.'}
                </p>
                <button
                  onClick={() => router.push('/')}
                  className="w-full mt-6 py-3 border border-white/20 text-white font-bold uppercase text-[10px] rounded-xl hover:bg-white/5 transition-colors"
                >
                  Return to Base
                </button>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}

// ── Outer component — required Suspense wrapper for useSearchParams() ──
export default function PaymentConfirm() {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 bg-black flex items-center justify-center">
          <div className="border-4 border-[#06B6D4] border-t-transparent rounded-full w-10 h-10 animate-spin" />
        </div>
      }
    >
      <PaymentConfirmContent />
    </Suspense>
  );
}