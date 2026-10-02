'use client';

/**
 * MfaGate — asks for the authenticator code when the account has two-factor
 * enabled and this session has not passed it yet.
 *
 * The server enforces the same rule (Backend/app/core/auth.py refuses a
 * password-only session for a 2FA account with `mfa_required`), so this is the
 * prompt, not the protection: hiding the UI would not be enough on its own.
 */
import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { MaaButton, MaaCard, MaaField } from '@/components/maa';

export default function MfaGate({ children }: { children: React.ReactNode }) {
  const [needsCode, setNeedsCode] = useState(false);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (cancelled || !data) return;
      if (data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') {
        const factors = await supabase.auth.mfa.listFactors();
        const totp = factors.data?.totp?.find((f) => f.status === 'verified');
        if (!cancelled && totp) {
          setFactorId(totp.id);
          setNeedsCode(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const challenge = await supabase.auth.mfa.challenge({ factorId });
    if (challenge.error) {
      setError(challenge.error.message);
      setBusy(false);
      return;
    }
    const result = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.data.id,
      code: code.trim(),
    });
    if (result.error) {
      setError('That code is not valid. Check your authenticator app and try again.');
      setBusy(false);
      return;
    }
    // The session token changed (it is now aal2); reload so every screen
    // re-requests its data with the new token.
    window.location.reload();
  };

  if (!needsCode) return <>{children}</>;

  return (
    <div className="flex h-screen w-full items-center justify-center bg-maa-bg px-5 text-white">
      <MaaCard as="section" className="w-full max-w-sm">
        <form onSubmit={verify} className="flex flex-col gap-5">
          <h1 className="text-center font-sora text-lg tracking-wide">Two-factor verification</h1>
          <p className="text-center text-[13px] leading-relaxed text-maa-55">
            Enter the 6-digit code from your authenticator app.
          </p>
          <MaaField
            label="Authentication code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            error={error ?? undefined}
          />
          <MaaButton type="submit" disabled={busy || code.length !== 6} className="w-full">
            {busy ? 'Verifying…' : 'Verify'}
          </MaaButton>
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut();
              window.location.assign('/login');
            }}
            className="text-center font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45 hover:text-maa-accent"
          >
            Sign out
          </button>
        </form>
      </MaaCard>
    </div>
  );
}
