'use client';

/**
 * /forgot-password — request a password-reset email.
 *
 * Added 2026-10-02 (launch blocker P0-6): there was no way for a locked-out
 * user to get back into a paid account.
 *
 * The response is the same whether or not the address has an account, so this
 * page cannot be used to discover which emails are registered.
 */
import React, { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { MaaButton, MaaCard, MaaField } from '@/components/maa';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setState('sending');
    try {
      // T01: reset links go through /auth/confirm (OTP token-hash
      // verification), not /auth/callback (PKCE) — a reset link opened on a
      // different device than the one that requested it must still work.
      // See app/auth/confirm/page.tsx's header comment.
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      // A rate-limit error is the only one worth showing; anything else is
      // reported as "sent" so the page does not reveal whether the account exists.
      if (error && /rate|too many|seconds/i.test(error.message)) {
        setState('error');
        return;
      }
      setState('sent');
    } catch {
      setState('error');
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-maa-bg px-5 py-12 text-white">
      <MaaCard as="section" className="w-full max-w-md">
        <h1 className="mb-2 text-center font-sora text-xl tracking-wide text-white">Reset your password</h1>
        {state === 'sent' ? (
          <div role="status" className="flex flex-col gap-5 text-center">
            <p className="text-[13px] leading-relaxed text-maa-62">
              If an account exists for <span className="text-white">{email}</span>, a reset link is on its
              way. The link expires after one hour.
            </p>
            <MaaButton href="/login" variant="ghost">Back to login</MaaButton>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-5">
            <p className="text-center text-[13px] leading-relaxed text-maa-55">
              Enter the email you signed up with and we will send you a link to set a new password.
            </p>
            <MaaField
              label="Email"
              name="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={state === 'error' ? 'Too many requests. Please wait a minute and try again.' : undefined}
            />
            <MaaButton type="submit" disabled={state === 'sending'} className="w-full">
              {state === 'sending' ? 'Sending…' : 'Send reset link'}
            </MaaButton>
            <Link href="/login" className="text-center font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45 hover:text-maa-accent">
              Back to login
            </Link>
          </form>
        )}
      </MaaCard>
    </div>
  );
}
