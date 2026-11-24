'use client';

import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
/**
 * /settings/account — plan, usage, brand workspaces, personal data.
 *
 * REBUILT 2026-10-02. This route was a title over a background image: it said
 * "Manage your profile, subscription, and neural preferences" and offered no
 * way to do any of it. Every figure below is read from the server; none is a
 * placeholder.
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ScreenHeader, MaaCard, MaaButton, MaaField } from '@/components/maa';
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';
import { useEntitlements } from '@/components/entitlements/EntitlementsProvider';
import { useOwnedBrand } from '@/hooks/useOwnedBrand';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

function daysLeft(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined) return null;
  if (seconds <= 0) return 'ended';
  const days = Math.floor(seconds / 86400);
  return days >= 1 ? `${days} day${days === 1 ? '' : 's'} left` : `${Math.max(1, Math.floor(seconds / 3600))} h left`;
}

export default function AccountPage() {
  const { entitlements, loading } = useEntitlements();
  const { brands, brandId, selectBrand, refresh, error: brandError } = useOwnedBrand();
  const [email, setEmail] = useState<string | null>(null);
  const [brandName, setBrandName] = useState('');
  const [brandMsg, setBrandMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  const access = entitlements?.access;
  const metered = Object.entries(entitlements?.features ?? {}).filter(
    ([, f]) => f.enabled && typeof f.limit === 'number' && typeof f.used === 'number',
  );

  const addBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBrandMsg(null);
    const res = await authedFetch(`${BACKEND}/api/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: brandName.trim() }),
    });
    const body = (await res.json().catch(() => ({}))) as { detail?: { message?: string } | string };
    setBusy(false);
    if (!res.ok) {
      const detail = body.detail;
      setBrandMsg(friendlyMessage(null));
      return;
    }
    setBrandName('');
    await refresh();
  };

  const exportData = async () => {
    setExportMsg(null);
    const res = await authedFetch(`${BACKEND}/api/user/export-data`);
    if (!res.ok) {
      setExportMsg(friendlyMessage(null));
      return;
    }
    const blob = new Blob([JSON.stringify(await res.json(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'marketing-as-art-data.json';
    a.click();
    URL.revokeObjectURL(url);
    setExportMsg('Your data export has been downloaded.');
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[900px] flex-col gap-6">
        <ScreenHeader system="CONTROL LAYER" route="/settings/account" title="Account" />

        <MaaCard as="section" className="flex flex-col gap-4">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Plan</h2>
          {loading ? (
            <p className="text-[13px] text-maa-55">Loading your plan…</p>
          ) : !entitlements ? (
            <p role="alert" className="text-[13px] text-maa-warning">Your plan could not be loaded.</p>
          ) : (
            <>
              <p className="text-[13px] text-maa-72">
                <span className="text-white">{access?.plan_label ?? entitlements.tier}</span>
                {email ? <span className="text-maa-45"> · {email}</span> : null}
                {access && daysLeft(access.seconds_left) ? (
                  <span className="text-maa-accent-label"> · {daysLeft(access.seconds_left)}</span>
                ) : null}
              </p>
              {metered.length ? (
                <ul className="grid grid-cols-2 gap-x-6 gap-y-2 maa-md:grid-cols-1">
                  {metered.map(([key, f]) => (
                    <li key={key} className="flex items-baseline justify-between gap-3 border-b border-[rgba(255,255,255,0.06)] py-1.5">
                      <span className="text-[12px] text-maa-62">{key.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-[11px] text-white">{f.used} / {f.limit}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div>
                <Link href="/upgrade" className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label underline-offset-4 hover:underline">
                  Change plan
                </Link>
              </div>
            </>
          )}
        </MaaCard>

        <MaaCard as="section" className="flex flex-col gap-4">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Brand workspaces</h2>
          {brandError ? <p role="alert" className="text-[13px] text-maa-warning">{brandError}</p> : null}
          {brands.length ? (
            <ul className="flex flex-col divide-y divide-[rgba(255,255,255,0.08)]">
              {brands.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[13px] text-maa-72">{b.name || 'Untitled brand'}</span>
                  {b.id === brandId ? (
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">Active</span>
                  ) : (
                    <MaaButton variant="ghost" size="sm" onClick={() => selectBrand(b.id)}>Make active</MaaButton>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-maa-55">No brand yet. Complete Brand DNA to create your first one.</p>
          )}
          <form onSubmit={addBrand} className="flex flex-wrap items-end gap-3">
            <MaaField
              label="New brand name"
              value={brandName}
              maxLength={80}
              required
              onChange={(e) => setBrandName(e.target.value)}
              className="min-w-[240px] flex-1"
            />
            <MaaButton type="submit" size="sm" disabled={busy || !brandName.trim()}>Add brand</MaaButton>
          </form>
          {brandMsg ? <div><p role="alert" className="text-[12px] text-maa-warning">{brandMsg}</p><RetryButton onRetry={() => void addBrand({ preventDefault() {} } as React.FormEvent)} /></div> : null}
        </MaaCard>

        <MaaCard as="section" className="flex flex-col gap-4">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Your data</h2>
          <p className="text-[13px] leading-relaxed text-maa-72">
            Download everything stored for your account as a JSON file. Security settings, including
            two-factor authentication, are under{' '}
            <Link href="/settings/security" className="text-maa-accent-label underline-offset-2 hover:underline">Security &amp; access</Link>.
          </p>
          <div>
            <MaaButton variant="ghost" size="sm" onClick={exportData}>Export my data</MaaButton>
          </div>
          {exportMsg ? <div><p role="status" className="text-[12px] text-maa-55">{exportMsg}</p><RetryButton onRetry={() => void exportData()} /></div> : null}
        </MaaCard>
      </div>
    </div>
  );
}
