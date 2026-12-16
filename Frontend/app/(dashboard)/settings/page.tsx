'use client';

import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
import React, { useState, useEffect } from 'react';
import { Shield, Globe, Fingerprint, Share2, Download, Trash2, LogOut } from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import { useRouter } from 'next/navigation';
import { useBrandContext } from '@/components/brand/BrandContextProvider';
import { ScreenHeader, MaaCard, MaaButton, FigureNote } from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

export default function SettingsOverviewPage() {
  const router = useRouter();
  const { brand } = useBrandContext();
  const [pdplStatus, setPdplStatus] = useState<'idle'|'exporting'|'exported'|'deleting'|'deleted'|'error'>('idle');
  const [pdplMsg, setPdplMsg]       = useState<string | null>(null);
  const [userEmail, setUserEmail]   = useState<string>('');
  const [userId, setUserId]         = useState<string>('');
  const [userDisplay, setUserDisplay] = useState<string>('');
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        setUserId(data.user.id);
        setUserEmail(data.user.email || '');
        const meta = data.user.user_metadata;
        setUserDisplay(meta?.full_name || meta?.name || data.user.email?.split('@')[0] || 'Commander');
      }
    });
  }, []);

  const handleExportData = async () => {
    setPdplStatus('exporting');
    setPdplMsg(null);
    // Identity must come only from the verified Supabase session (build audit,
    // 2026-08-17). Previously this fell back to a localStorage-derived id and
    // then to the literal string 'anonymous' if the session hadn't loaded
    // yet — a race that could export data under an unverified/anonymous
    // identity. Fail truthfully instead.
    if (!userId) {
      setPdplStatus('error');
      setPdplMsg('Your session has not finished loading. Please wait a moment and try again.');
      return;
    }
    try {
      const res = await authedFetch(`${BACKEND_URL}/api/user/export-data?user_id=${userId}`);
      if (!res.ok) throw new Error(`Export failed: ${res.status}`);
      const data = await res.json();
      // Trigger download in browser
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `maa-data-export-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setPdplStatus('exported');
      setPdplMsg('Data exported. Check your downloads folder.');
    } catch (e: unknown) {
      setPdplStatus('error');
      setPdplMsg(friendlyMessage(e));
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const handleDeleteAccount = async () => {
    const confirmed = typeof window !== 'undefined'
      && window.confirm(
          'Are you sure you want to delete your account?\n\n' +
          'This will anonymize all your personal data (soft-delete).\n' +
          'Aggregate data is retained. This cannot be undone.'
        );
    if (!confirmed) return;
    setPdplStatus('deleting');
    setPdplMsg(null);
    // Identity must come only from the verified Supabase session (build audit,
    // 2026-08-17) — see handleExportData above for why the previous
    // localStorage/'anonymous' fallback was unsafe here too.
    if (!userId) {
      setPdplStatus('error');
      setPdplMsg('Your session has not finished loading. Please wait a moment and try again.');
      return;
    }
    try {
      const res = await authedFetch(`${BACKEND_URL}/api/user/delete-account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, confirm: true, soft_delete: true }),
      });
      if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
      setPdplStatus('deleted');
      setPdplMsg('Account deleted. You will be signed out shortly.');
      // Sign out after 3 seconds
      setTimeout(() => {
        if (typeof window !== 'undefined') window.location.href = '/';
      }, 3000);
    } catch (e: unknown) {
      setPdplStatus('error');
      setPdplMsg(friendlyMessage(e));
    }
  };

  const workspaceName = brand?.brandName || 'Marketing As Art';

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="CONTROL LAYER"
          route="/settings"
          title="System Settings"
          status={
            userId
              ? { text: 'ACCOUNT VERIFIED', tone: 'success' }
              : { text: 'SESSION LOADING', tone: 'warning' }
          }
        />

        {/* ── Workspace switcher ──
            Multi-tenant switching is explicitly not implemented (see
            BrandContextProvider) — the control is disabled and chipped rather
            than implying a workspace list exists. The name shown is real. */}
        <MaaCard className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-[260px] flex-1 flex-col gap-2">
            <label
              htmlFor="settings-workspace"
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
            >
              Workspace
            </label>
            <select
              id="settings-workspace"
              className="maa-field px-3.5 py-3 text-sm outline-none disabled:opacity-60"
              value={workspaceName}
              disabled
              onChange={() => {}}
            >
              <option value={workspaceName}>{workspaceName}</option>
            </select>
          </div>
          <div className="flex flex-col items-start gap-2">
            <FigureNote kind="not-connected" />
            <p className="max-w-[380px] text-[11px] leading-relaxed text-maa-55">
              Only one workspace is resolvable from the brand context; there is no
              workspace-switching endpoint, so the selector is read-only.
            </p>
          </div>
        </MaaCard>

        <div className="grid grid-cols-12 gap-3.5">

          {/* ── LEFT COLUMN ── */}
          <div className="col-span-12 flex flex-col gap-3.5 lg:col-span-8">

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {/* Identity core */}
              <MaaCard className="flex flex-col gap-4">
                <div className="flex items-start justify-between">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    Identity core
                  </p>
                  <Fingerprint className="h-4 w-4 text-maa-45" aria-hidden="true" />
                </div>
                <div className="flex items-center gap-4">
                  <span className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-maa-accent p-1">
                    <img
                      src="https://i.pravatar.cc/150?u=maa_admin"
                      className="h-full w-full rounded-full object-cover"
                      alt=""
                    />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-sora text-[15px] text-white">{userDisplay || 'Commander'}</p>
                    <p className="truncate font-mono text-[10px] text-maa-45">{userEmail || 'Loading…'}</p>
                  </div>
                </div>
                <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-accent-label">
                  <Shield className="h-3 w-3" aria-hidden="true" />
                  {userId ? 'Account verified' : 'Sign in to verify'}
                </p>
                <div className="flex flex-col gap-2">
                  <MaaButton href="/brand-dna" variant="ghost" size="sm">
                    Edit brand DNA
                  </MaaButton>
                  <MaaButton
                    variant="ghost"
                    size="sm"
                    onClick={handleLogout}
                    disabled={loggingOut}
                  >
                    <LogOut className="h-3 w-3" aria-hidden="true" />
                    {loggingOut ? 'Logging out…' : 'Log out'}
                  </MaaButton>
                </div>
              </MaaCard>

              {/* Language + Region */}
              <MaaCard className="flex flex-col gap-4">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  Language &amp; region
                </p>
                {/* NOTE (decision D-006): this card and the per-screen EN/AR
                    header toggle are deliberately independent. This sets the
                    account default and the generated-content dialect; the
                    header pill switches the current screen only. */}
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="settings-language"
                    className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
                  >
                    Interface language
                  </label>
                  <select
                    id="settings-language"
                    className="maa-field px-3.5 py-3 text-sm outline-none disabled:opacity-60"
                    defaultValue="en"
                    disabled
                  >
                    <option value="en">English (default)</option>
                    <option value="ar">العربية — Arabic (RTL)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="settings-dialect"
                    className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
                  >
                    Generated Arabic dialect
                  </label>
                  <select
                    id="settings-dialect"
                    className="maa-field px-3.5 py-3 text-sm outline-none disabled:opacity-60"
                    defaultValue="msa"
                    disabled
                  >
                    <option value="msa">Modern Standard Arabic</option>
                    <option value="gulf">Gulf</option>
                    <option value="egyptian">Egyptian</option>
                    <option value="levantine">Levantine</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3 maa-sm:grid-cols-1">
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor="settings-currency"
                      className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
                    >
                      Currency
                    </label>
                    <select
                      id="settings-currency"
                      className="maa-field px-3.5 py-3 text-sm outline-none disabled:opacity-60"
                      defaultValue="AED"
                      disabled
                    >
                      <option value="AED">AED</option>
                      <option value="SAR">SAR</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-2">
                    <label
                      htmlFor="settings-timezone"
                      className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
                    >
                      Timezone
                    </label>
                    <select
                      id="settings-timezone"
                      className="maa-field px-3.5 py-3 text-sm outline-none disabled:opacity-60"
                      defaultValue="Asia/Dubai"
                      disabled
                    >
                      <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                      <option value="Asia/Riyadh">Asia/Riyadh (AST)</option>
                      <option value="UTC">UTC</option>
                    </select>
                  </div>
                </div>

                <FigureNote kind="not-connected" className="self-start" />
                <p className="text-[11px] leading-relaxed text-maa-55">
                  No endpoint persists locale, currency, timezone or dialect preferences,
                  so these controls are shown read-only rather than pretending to save.
                </p>
              </MaaCard>
            </div>

            {/* Brand OS configuration + Brand Brain re-versioning */}
            <MaaCard className="flex flex-col gap-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    Brand OS configuration
                  </p>
                  <p className="font-sora text-[24px] font-light text-white">{workspaceName}</p>
                </div>
                <MaaButton href="/ecosystem-connect" variant="ghost" size="sm">
                  Manage integrations
                </MaaButton>
              </div>

              <div className="flex flex-col gap-2 border-t border-maa pt-5">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  Brand Brain re-versioning
                </p>
                <p className="text-[12px] leading-relaxed text-maa-72">
                  Editing brand DNA creates a new Brand Brain version. Previously generated
                  work stays attached to the version it was produced under, so history stays
                  auditable rather than being rewritten in place.
                </p>
                <p className="text-[11px] leading-relaxed text-maa-55">
                  Version numbers and re-versioning timestamps are not exposed to this screen.
                </p>
                <FigureNote kind="not-computed" className="self-start" />
              </div>
            </MaaCard>

            {/* Integrations summary */}
            <MaaCard className="flex flex-col gap-5">
              <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                <Share2 className="h-3 w-3" aria-hidden="true" /> Neural bridge integrations
              </p>
              <ul className="grid grid-cols-1 gap-x-12 gap-y-4 sm:grid-cols-2">
                {[
                  { name: 'Meta Intelligence', status: 'Syncing' },
                  { name: 'Google Neural Ads', status: 'Active' },
                  { name: 'TikTok Creative Engine', status: 'Active' },
                  { name: 'Vector DB Memory', status: 'Optimizing' },
                ].map((api) => (
                  <li key={api.name} className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-maa-62">{api.name}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">
                      {api.status}
                    </span>
                  </li>
                ))}
              </ul>
              <FigureNote kind="not-connected" className="self-start" />
              <p className="text-[11px] leading-relaxed text-maa-55">
                These connection states are static demonstration content — this screen does
                not read live integration status. Manage real connections from the ecosystem
                screen.
              </p>
            </MaaCard>
          </div>

          {/* ── RIGHT COLUMN: Team & governance ── */}
          <div className="col-span-12 lg:col-span-4">
            <MaaCard className="flex h-full flex-col gap-6">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Team &amp; governance
              </p>

              <ul className="flex flex-col gap-4">
                <li className="flex items-center justify-between gap-3 border-b border-maa pb-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Shield className="h-4 w-4 shrink-0 text-maa-45" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-[12px] text-white">{userDisplay || 'Commander'}</p>
                      <p className="truncate font-mono text-[10px] text-maa-45">
                        {userEmail || 'Loading…'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                    You
                  </span>
                </li>
                <li className="flex flex-col gap-2">
                  <div className="flex items-center gap-3">
                    <Globe className="h-4 w-4 shrink-0 text-maa-45" aria-hidden="true" />
                    <p className="text-[12px] text-maa-62">Additional seats &amp; roles</p>
                  </div>
                  <FigureNote kind="not-connected" className="self-start" />
                  <p className="text-[11px] leading-relaxed text-maa-55">
                    No team-membership endpoint is available, so only the signed-in account
                    is listed. No other members are invented.
                  </p>
                </li>
              </ul>

              {/* PDPL data rights — real, implemented endpoints. */}
              <div className="mt-auto flex flex-col gap-3 border-t border-maa pt-5">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  Your data (PDPL)
                </p>
                <MaaButton
                  variant="ghost"
                  size="sm"
                  onClick={handleExportData}
                  disabled={pdplStatus === 'exporting' || pdplStatus === 'deleted'}
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  {pdplStatus === 'exporting' ? 'Exporting…' : 'Export my data'}
                </MaaButton>
                <MaaButton
                  variant="ghost"
                  size="sm"
                  onClick={handleDeleteAccount}
                  disabled={pdplStatus === 'deleting' || pdplStatus === 'deleted'}
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  {pdplStatus === 'deleting' ? 'Deleting…' : 'Delete my account'}
                </MaaButton>
                {pdplMsg ? (
                  <p
                    role="status"
                    className={`text-[11px] leading-relaxed ${
                      pdplStatus === 'error' ? 'text-maa-warning' : 'text-maa-success'
                    }`}
                  >
                    {pdplMsg}
                  </p>
                ) : null}
                {pdplMsg && pdplStatus === 'error' ? (
                  <RetryButton onRetry={() => void handleExportData()} />
                ) : null}
              </div>
            </MaaCard>
          </div>
        </div>

      </div>
    </div>
  );
}
