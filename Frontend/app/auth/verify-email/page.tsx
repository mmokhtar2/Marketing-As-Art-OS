/* CANVAS TOKEN FIX (§11): this screen carried a literal `bg-black` on both
   the page canvas and the Suspense fallback — the same class of override the
   UI migration removed everywhere else. Flat black next to the tokenised
   #060b13 canvas reads as a different app mid-signup. Modal scrims remain the
   only intentional black in the system. */
'use client';
import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Mail, Sparkles } from 'lucide-react';

function VerifyEmailContent() {
  const params = useSearchParams();
  const email = params.get('email') ?? 'your email';

  return (
    <div className="min-h-screen bg-maa-bg flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center">
        {/* Gold badge */}
        <div className="flex items-center justify-center gap-2 mb-6">
          <Sparkles size={14} className="text-[#C9A84C]" />
          <span className="text-[10px] font-black uppercase tracking-[0.4em] text-[#C9A84C]">Early Access</span>
          <Sparkles size={14} className="text-[#C9A84C]" />
        </div>

        {/* Icon */}
        <div className="flex items-center justify-center mb-6">
          <div className="w-20 h-20 rounded-full bg-[#C9A84C]/10 border border-[#C9A84C]/30 flex items-center justify-center">
            <Mail size={32} className="text-[#C9A84C]" />
          </div>
        </div>

        <h1 className="text-2xl font-black text-white mb-3">Check your inbox</h1>
        <p className="text-white/50 text-sm leading-relaxed mb-2">
          We sent a confirmation link to
        </p>
        <p className="text-[#C9A84C] font-bold text-sm mb-6">{decodeURIComponent(email)}</p>
        <p className="text-white/40 text-xs leading-relaxed max-w-xs mx-auto">
          Click the link in the email to activate your Early Access and go directly to Brand DNA setup.
        </p>

        <div className="mt-8 pt-6 border-t border-white/10">
          <a href="/login?earlyAccess=1"
            className="text-[#C9A84C]/60 text-xs hover:text-[#C9A84C] transition-colors">
            Back to Early Access signup
          </a>
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-maa-bg" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
