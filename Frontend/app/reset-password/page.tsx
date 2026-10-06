'use client';

/**
 * /reset-password — set a new password.
 *
 * Reached from the emailed link via /auth/confirm (T01), which verifies the
 * OTP token hash and creates a session. The page therefore requires a
 * session; opened directly without one, it explains that the link is needed
 * rather than showing a form that cannot work.
 */
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { MaaButton, MaaCard, MaaField } from '@/components/maa';

const MIN_LENGTH = 8;

export default function ResetPasswordPage() {
  const router = useRouter();
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'done'>('idle');

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) setHasSession(Boolean(data.user));
    });
    return () => { cancelled = true; };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_LENGTH) {
      setError(`Use at least ${MIN_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    setState('saving');
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message);
      setState('idle');
      return;
    }
    setState('done');
    setTimeout(() => router.push('/dashboard'), 1500);
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-maa-bg px-5 py-12 text-white">
      <MaaCard as="section" className="w-full max-w-md">
        <h1 className="mb-4 text-center font-sora text-xl tracking-wide text-white">Choose a new password</h1>
        {hasSession === null ? (
          <p className="text-center text-[13px] text-maa-55">Checking your reset link…</p>
        ) : !hasSession ? (
          <div className="flex flex-col gap-5 text-center">
            <p role="alert" className="text-[13px] leading-relaxed text-maa-62">
              This page opens from the link in your reset email. The link may have expired or already
              been used.
            </p>
            <MaaButton href="/forgot-password">Send a new link</MaaButton>
          </div>
        ) : state === 'done' ? (
          <p role="status" className="text-center text-[13px] text-maa-62">
            Password updated. Taking you to your dashboard…
          </p>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-5">
            <MaaField
              label="New password"
              name="password"
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint={`At least ${MIN_LENGTH} characters.`}
            />
            <MaaField
              label="Confirm new password"
              name="confirm"
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={error ?? undefined}
            />
            <MaaButton type="submit" disabled={state === 'saving'} className="w-full">
              {state === 'saving' ? 'Saving…' : 'Save new password'}
            </MaaButton>
          </form>
        )}
      </MaaCard>
    </div>
  );
}
