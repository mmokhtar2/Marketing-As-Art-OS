/**
 * /auth/confirm — the one page every "Confirm signup" and "Reset password"
 * email in this product links to.
 *
 * WHY THIS PAGE EXISTS (the bug it replaces)
 * -------------------------------------------
 * Every confirmation link used to run through app/auth/callback/route.ts,
 * which calls `supabase.auth.exchangeCodeForSession(code)` — the PKCE code
 * exchange. PKCE requires the "code verifier" that was generated and stored
 * (in this browser's storage) at the moment the sign-up/reset was started.
 * That works only when the link is opened in the SAME browser that started
 * the flow. Opened on a different device, in a different browser, or
 * pre-fetched by a mail scanner before the real user ever clicks it, the
 * verifier is missing and `exchangeCodeForSession` fails with the generic
 * "Authentication failed. Please try again." — which is what customers were
 * actually hitting (launch blocker T01).
 *
 * This page instead uses Supabase's OTP token-hash verification
 * (`supabase.auth.verifyOtp({ token_hash, type })`), a grant type that does
 * NOT depend on any state stored in the browser that started the flow. The
 * email template must therefore link here with `{{ .TokenHash }}`, not
 * `{{ .ConfirmationURL }}` — see docs/proof/T01.md for the exact template
 * text to paste into Supabase.
 *
 * WHY THE BUTTON, NOT AN EFFECT
 * -------------------------------------------
 * `verifyOtp` CONSUMES the token: calling it a second time fails with
 * "already used". Some corporate mail scanners (Microsoft Safe Links,
 * Proofpoint, etc.) pre-fetch every link in an email before the recipient
 * ever opens it. If this page consumed the token in a `useEffect` on mount,
 * the scanner's prefetch would burn it and the real customer's click would
 * always fail. Verification only happens inside the click handler below —
 * a page load alone never calls `verifyOtp`.
 */
'use client';

import React, { Suspense, useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Mail, ShieldAlert } from 'lucide-react';
import type { EmailOtpType } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { MaaButton, MaaCard, MaaField } from '@/components/maa';
import { afterConfirm, sanitizeNextPath } from '@/lib/auth/safeRedirect';
import { friendlyDetail } from '@/lib/friendlyError';
import { classifyConfirmError, FAILURE_MESSAGES, type ConfirmFailureReason } from '@/lib/auth/confirmReason';

type Status = 'missing' | 'ready' | 'verifying' | 'success' | 'failure';

// Only these two EmailOtpType values can be resent through
// `supabase.auth.resend` (its type signature does not accept 'recovery' —
// a recovery link is re-requested through /forgot-password instead).
const RESENDABLE_TYPES: ReadonlySet<string> = new Set(['signup', 'email', 'email_change']);

function ConfirmContent() {
  const router = useRouter();
  const params = useSearchParams();

  const tokenHash = params.get('token_hash');
  const rawType = params.get('type');
  const type = (rawType ?? '') as EmailOtpType;
  const next = params.get('next');

  const hasParams = Boolean(tokenHash && rawType);
  const isRecovery = rawType === 'recovery';

  const [status, setStatus] = useState<Status>(hasParams ? 'ready' : 'missing');
  const [reason, setReason] = useState<ConfirmFailureReason>('invalid');
  const [resendEmail, setResendEmail] = useState('');
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [resendError, setResendError] = useState<string | null>(null);

  // The only call site of verifyOtp in this page. It runs exclusively from
  // the button's onClick below — never from render, never from an effect.
  const handleConfirm = useCallback(async () => {
    if (!tokenHash || !rawType) {
      setStatus('missing');
      return;
    }
    setStatus('verifying');
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) {
      setReason(classifyConfirmError(error.code, error.message));
      setStatus('failure');
      return;
    }
    setStatus('success');
    const destination = isRecovery
      ? '/reset-password'
      : afterConfirm(next, window.location.origin);
    setTimeout(() => router.replace(destination), 1200);
  }, [tokenHash, rawType, type, next, isRecovery, router]);

  const handleResend = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const email = resendEmail.trim();
      if (!email) return;
      setResendState('sending');
      setResendError(null);
      const resendType = rawType === 'email_change' ? 'email_change' : 'signup';
      // Keep today's destination. Without emailRedirectTo Supabase fills the
      // template's {{ .RedirectTo }} with the Site URL, and the customer would
      // land on "/" instead of where the original link was taking them.
      const destination = sanitizeNextPath(next, window.location.origin);
      const { error } = await supabase.auth.resend({
        type: resendType,
        email,
        options: { emailRedirectTo: `${window.location.origin}${destination}` },
      });
      if (error) {
        setResendState('error');
        setResendError(friendlyDetail(error.message));
        return;
      }
      setResendState('sent');
    },
    [resendEmail, rawType, next]
  );

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-maa-bg px-5 py-12 text-white">
      <MaaCard as="section" className="w-full max-w-md text-center">
        {status === 'missing' ? (
          <div className="flex flex-col gap-5">
            <IconBadge tone="warn" />
            <h1 className="font-sora text-xl tracking-wide text-white">This link is incomplete</h1>
            <p role="alert" className="text-[13px] leading-relaxed text-maa-62">
              {FAILURE_MESSAGES.invalid}
            </p>
            <MaaButton href="/login" variant="ghost">Back to login</MaaButton>
          </div>
        ) : status === 'ready' || status === 'verifying' ? (
          <div className="flex flex-col gap-5">
            <IconBadge tone="neutral" />
            <h1 className="font-sora text-xl tracking-wide text-white">
              {isRecovery ? 'Confirm password reset' : 'Confirm your email'}
            </h1>
            <p className="text-[13px] leading-relaxed text-maa-55">
              {isRecovery
                ? 'Click below to verify this is you, then choose a new password.'
                : 'Click below to activate your account. This link only works once.'}
            </p>
            <MaaButton
              type="button"
              onClick={handleConfirm}
              disabled={status === 'verifying'}
              className="w-full"
            >
              {status === 'verifying'
                ? 'Confirming…'
                : isRecovery
                ? 'Confirm and continue'
                : 'Confirm my email'}
            </MaaButton>
          </div>
        ) : status === 'success' ? (
          <div className="flex flex-col gap-5">
            <IconBadge tone="success" />
            <h1 className="font-sora text-xl tracking-wide text-white">
              {isRecovery ? 'Verified' : 'Email confirmed'}
            </h1>
            <p role="status" className="text-[13px] leading-relaxed text-maa-62">
              {isRecovery
                ? 'Taking you to set a new password…'
                : 'Taking you to your account…'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <IconBadge tone="warn" />
            <h1 className="font-sora text-xl tracking-wide text-white">We could not confirm that link</h1>
            <p role="alert" className="text-[13px] leading-relaxed text-maa-62">
              {FAILURE_MESSAGES[reason]}
            </p>

            {isRecovery ? (
              <MaaButton href="/forgot-password" className="w-full">
                Request a new reset link
              </MaaButton>
            ) : resendState === 'sent' ? (
              <p role="status" className="text-[13px] text-maa-62">
                If that address has a pending confirmation, a new link is on its way.
              </p>
            ) : (
              <form onSubmit={handleResend} className="flex flex-col gap-4 text-left">
                <MaaField
                  label="Email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  error={resendState === 'error' ? (resendError ?? 'Could not send a new link.') : undefined}
                />
                <MaaButton type="submit" disabled={resendState === 'sending'} className="w-full">
                  {resendState === 'sending' ? 'Sending…' : 'Send a new link'}
                </MaaButton>
              </form>
            )}

            <MaaButton href="/login" variant="ghost">Back to login</MaaButton>
          </div>
        )}
      </MaaCard>
    </div>
  );
}

function IconBadge({ tone }: { tone: 'neutral' | 'success' | 'warn' }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'warn' ? ShieldAlert : Mail;
  const color =
    tone === 'success' ? 'text-[#4ADE80]' : tone === 'warn' ? 'text-[#F59E0B]' : 'text-[#C9A84C]';
  const border =
    tone === 'success'
      ? 'border-[#4ADE80]/30 bg-[#4ADE80]/10'
      : tone === 'warn'
      ? 'border-[#F59E0B]/30 bg-[#F59E0B]/10'
      : 'border-[#C9A84C]/30 bg-[#C9A84C]/10';

  return (
    <div className="flex items-center justify-center">
      <div className={`flex h-16 w-16 items-center justify-center rounded-full border ${border}`}>
        <Icon size={28} className={color} aria-hidden="true" />
      </div>
    </div>
  );
}

export default function ConfirmPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-maa-bg" />}>
      <ConfirmContent />
    </Suspense>
  );
}
