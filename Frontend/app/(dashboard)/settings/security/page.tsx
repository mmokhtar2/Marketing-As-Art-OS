'use client';
import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';

/**
 * /settings/security — two-factor authentication, sessions, API keys.
 *
 * REBUILT 2026-10-02. The previous version displayed "Two-Factor
 * Authentication: ENABLED" and a "SECURE" badge for every account — hardcoded,
 * with no enrolment behind it. On a security screen that is the worst kind of
 * false statement: it tells people they are protected when they are not.
 *
 * Everything here now reflects real state:
 *  - 2FA uses Supabase Auth MFA (TOTP). Once a factor is verified the backend
 *    refuses password-only sessions for the account.
 *  - "Sign out other sessions" calls Supabase; there is still no per-device
 *    session list, and the screen says so instead of inventing one.
 *  - API keys come from /api/api-keys (Pro and Enterprise). A key is shown
 *    once, at creation.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScreenHeader, MaaCard, MaaButton, MaaField } from '@/components/maa';
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  created_at: string;
  last_used_at: string | null;
}
interface Enrolment {
  factorId: string;
  qr: string;
  secret: string;
}

export default function SecurityPage() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [mfaLoaded, setMfaLoaded] = useState(false);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [code, setCode] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [keyLimit, setKeyLimit] = useState<number | null>(0);
  const [keysState, setKeysState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [keyName, setKeyName] = useState('');
  const [newKey, setNewKey] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [sessionMsg, setSessionMsg] = useState<string | null>(null);

  const loadMfa = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactorId(data?.totp?.find((f) => f.status === 'verified')?.id ?? null);
    setMfaLoaded(true);
  }, []);

  const loadKeys = useCallback(async () => {
    try {
      const res = await authedFetch(`${BACKEND}/api/api-keys`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { keys: ApiKey[]; limit: number | null };
      setKeys(body.keys ?? []);
      setKeyLimit(body.limit);
      setKeysState('ready');
    } catch {
      setKeysState('error');
    }
  }, []);

  useEffect(() => {
    void loadMfa();
    void loadKeys();
  }, [loadMfa, loadKeys]);

  const startEnrolment = async () => {
    setMfaError(null);
    setBusy(true);
    // Clear any half-finished enrolment first; Supabase rejects a second
    // unverified factor with the same name.
    const existing = await supabase.auth.mfa.listFactors();
    for (const f of existing.data?.all ?? []) {
      if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator app' });
    setBusy(false);
    if (error || !data) {
      setMfaError(friendlyMessage(error));
      return;
    }
    setEnrolment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };

  const confirmEnrolment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrolment) return;
    setBusy(true);
    setMfaError(null);
    const challenge = await supabase.auth.mfa.challenge({ factorId: enrolment.factorId });
    if (challenge.error) {
      setMfaError(friendlyMessage(challenge.error));
      setBusy(false);
      return;
    }
    const result = await supabase.auth.mfa.verify({
      factorId: enrolment.factorId,
      challengeId: challenge.data.id,
      code: code.trim(),
    });
    setBusy(false);
    if (result.error) {
      setMfaError('That code is not valid. Check your authenticator app and try again.');
      return;
    }
    setEnrolment(null);
    setCode('');
    await loadMfa();
  };

  const disable = async () => {
    if (!factorId) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (error) {
      setMfaError(friendlyMessage(error));
      return;
    }
    await loadMfa();
  };

  const signOutOthers = async () => {
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    setSessionMsg(error ? 'Other sessions could not be signed out.' : 'Every other session has been signed out.');
  };

  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    setNewKey(null);
    const res = await authedFetch(`${BACKEND}/api/api-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: keyName.trim() }),
    });
    const body = (await res.json().catch(() => ({}))) as { key?: string; detail?: { message?: string } };
    if (!res.ok || !body.key) {
      setKeyError(friendlyMessage(null));
      return;
    }
    setNewKey(body.key);
    setKeyName('');
    await loadKeys();
  };

  const revokeKey = async (id: string) => {
    await authedFetch(`${BACKEND}/api/api-keys/${id}`, { method: 'DELETE' });
    await loadKeys();
  };

  const twoFactorOn = Boolean(factorId);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6">
        <ScreenHeader
          system="CONTROL LAYER"
          route="/settings/security"
          title="Security & access"
          status={
            !mfaLoaded
              ? { text: 'LOADING', tone: 'warning' }
              : twoFactorOn
                ? { text: 'TWO-FACTOR ON', tone: 'success' }
                : { text: 'TWO-FACTOR OFF', tone: 'warning' }
          }
        />

        <MaaCard as="section" className="flex flex-col gap-4">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Two-factor authentication</h2>
          {!mfaLoaded ? (
            <p className="text-[13px] text-maa-55">Reading your security settings…</p>
          ) : twoFactorOn ? (
            <>
              <p className="text-[13px] leading-relaxed text-maa-72">
                Two-factor authentication is on. Signing in needs your password and a code from your
                authenticator app.
              </p>
              <div>
                <MaaButton variant="ghost" size="sm" disabled={busy} onClick={disable}>Turn off two-factor</MaaButton>
              </div>
            </>
          ) : enrolment ? (
            <form onSubmit={confirmEnrolment} className="flex flex-col gap-4">
              <p className="text-[13px] leading-relaxed text-maa-72">
                Scan this code with an authenticator app (Google Authenticator, 1Password, Authy), then
                enter the 6-digit code it shows.
              </p>
              {/* Supabase returns the QR as an SVG data URI. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={enrolment.qr} alt="Two-factor QR code" className="h-44 w-44 rounded-md bg-white p-2" />
              <p className="font-mono text-[11px] text-maa-55">
                Cannot scan? Enter this key by hand: <span className="select-all text-white">{enrolment.secret}</span>
              </p>
              <MaaField
                label="Authentication code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              />
              <div className="flex gap-2">
                <MaaButton type="submit" size="sm" disabled={busy || code.length !== 6}>Turn on two-factor</MaaButton>
                <MaaButton type="button" variant="ghost" size="sm" onClick={() => setEnrolment(null)}>Cancel</MaaButton>
              </div>
            </form>
          ) : (
            <>
              <p className="text-[13px] leading-relaxed text-maa-72">
                Two-factor authentication is off. Your account is protected by your password only.
              </p>
              <div>
                <MaaButton size="sm" disabled={busy} onClick={startEnrolment}>Set up two-factor</MaaButton>
              </div>
            </>
          )}
          {mfaError ? <div><p role="alert" className="text-[12px] text-maa-warning">{mfaError}</p><RetryButton onRetry={() => void loadMfa()} /></div> : null}
        </MaaCard>

        <MaaCard as="section" className="flex flex-col gap-4">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Sessions</h2>
          <p className="text-[13px] leading-relaxed text-maa-72">
            A per-device session list is not available. You can sign out every session other than this one.
          </p>
          <div>
            <MaaButton variant="ghost" size="sm" onClick={signOutOthers}>Sign out other sessions</MaaButton>
          </div>
          {sessionMsg ? <p role="status" className="text-[12px] text-maa-55">{sessionMsg}</p> : null}
        </MaaCard>

        <MaaCard as="section" className="flex flex-col gap-4">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">API keys · Neural OS API</h2>
          {keysState === 'loading' ? (
            <p className="text-[13px] text-maa-55">Loading keys…</p>
          ) : keysState === 'error' ? (
            <p role="alert" className="text-[13px] text-maa-warning">API keys could not be loaded.</p>
          ) : keyLimit === 0 ? (
            <p className="text-[13px] leading-relaxed text-maa-72">
              API access is part of the Pro and Enterprise plans.{' '}
              <a href="/upgrade" className="text-maa-accent-label underline-offset-2 hover:underline">View plans</a>
            </p>
          ) : (
            <>
              {newKey ? (
                <div role="status" className="rounded-maa-control border border-maa-accent bg-[rgba(232,176,75,0.08)] px-4 py-3">
                  <p className="text-[12px] text-maa-accent-label">Copy this key now. It will not be shown again.</p>
                  <p className="mt-2 select-all break-all font-mono text-[12px] text-white">{newKey}</p>
                </div>
              ) : null}
              {keys.length ? (
                <ul className="flex flex-col divide-y divide-[rgba(255,255,255,0.08)]">
                  {keys.map((k) => (
                    <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <span className="text-[13px] text-maa-72">
                        {k.name} <span className="font-mono text-[11px] text-maa-45">{k.key_prefix}…</span>
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">
                          {k.last_used_at ? `last used ${k.last_used_at.slice(0, 10)}` : 'never used'}
                        </span>
                        <MaaButton variant="ghost" size="sm" onClick={() => revokeKey(k.id)}>Revoke</MaaButton>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-maa-55">No API keys yet.</p>
              )}
              <form onSubmit={createKey} className="flex flex-wrap items-end gap-3">
                <MaaField
                  label={`New key name${keyLimit !== null ? ` (${keys.length} of ${keyLimit} used)` : ''}`}
                  value={keyName}
                  maxLength={60}
                  required
                  onChange={(e) => setKeyName(e.target.value)}
                  className="min-w-[240px] flex-1"
                />
                <MaaButton type="submit" size="sm" disabled={!keyName.trim()}>Create key</MaaButton>
              </form>
              {keyError ? <div><p role="alert" className="text-[12px] text-maa-warning">{keyError}</p><RetryButton onRetry={() => void loadKeys()} /></div> : null}
            </>
          )}
        </MaaCard>
      </div>
    </div>
  );
}
