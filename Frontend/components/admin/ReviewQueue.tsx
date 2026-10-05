'use client';

/**
 * The admin waiting list (T03): accounts that finished onboarding and wait for
 * the founder. Each row shows the customer, how long they have waited, their
 * onboarding answers and connected platforms, the questions asked so far, an
 * Approve button and an "Ask for more information" form.
 *
 * Data: GET /api/admin/review-queue. Actions: POST
 * /api/admin/accounts/{id}/approve and /api/admin/accounts/{id}/ask. Anything
 * the backend returns as null is shown as not available, never as zero.
 *
 * `?account=<user_id>` (the link in the founder's notification) highlights and
 * scrolls to that account.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { MaaButton, MaaCard, NotComputed } from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';
import type { ReviewQuestion } from '@/lib/review';
import BuildWorkspace from '@/components/admin/BuildWorkspace';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

export interface WaitingAccount {
  user_id: string;
  email: string | null;
  plan: string | null;
  signed_up_at: string | null;
  review_requested_at: string | null;
  hours_waited: number | null;
  answers: Record<string, unknown>;
  connected: string[] | null;
  questions: ReviewQuestion[] | null;
}

const LABELS: Record<string, string> = {
  brand_name: 'Brand',
  industry: 'Industry',
  target_market: 'Target market',
  product_service: 'Product or service',
  tone: 'Tone',
  slogan: 'Slogan',
  website: 'Website',
  social_media_links: 'Social profiles',
};

function show(value: unknown): string {
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(' · ');
  }
  return String(value);
}

export function waitedLabel(hours: number | null): string {
  if (hours === null || hours === undefined) return 'not available';
  if (hours < 1) return 'under 1 hour';
  if (hours < 48) return `${Math.floor(hours)} h`;
  return `${Math.floor(hours / 24)} d ${Math.floor(hours % 24)} h`;
}

function AccountRow({ acct, highlighted, onChanged }: { acct: WaitingAccount; highlighted: boolean; onChanged: () => void }) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState<'approve' | 'ask' | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const call = async (path: string, body?: unknown) => {
    const res = await authedFetch(`${BACKEND}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    const detail = (data as { detail?: { message?: string } | string }).detail;
    return { ok: res.ok, data, message: typeof detail === 'string' ? detail : detail?.message };
  };

  const approve = async () => {
    setBusy('approve');
    const r = await call(`/api/admin/accounts/${encodeURIComponent(acct.user_id)}/approve`);
    setBusy(null);
    if (!r.ok) return setNote(r.message ?? 'Approval failed.');
    const email = (r.data as { email?: string }).email;
    setNote(email === 'sent' ? 'Approved. The customer has been emailed.' : `Approved. Customer email: ${email ?? 'not sent'}.`);
    onChanged();
  };

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy('ask');
    const r = await call(`/api/admin/accounts/${encodeURIComponent(acct.user_id)}/ask`, { question: question.trim() });
    setBusy(null);
    if (!r.ok) return setNote(r.message ?? 'The question could not be sent.');
    setQuestion('');
    const email = (r.data as { email?: string }).email;
    setNote(email === 'sent' ? 'Question sent by email and shown on the waiting screen.' : `Question saved. Customer email: ${email ?? 'not sent'}.`);
    onChanged();
  };

  const answers = Object.entries(acct.answers ?? {});
  return (
    <li
      id={`account-${acct.user_id}`}
      className={`flex flex-col gap-3 rounded-maa-control border px-4 py-4 ${highlighted ? 'border-[var(--maa-accent)] bg-[rgba(232,176,75,0.06)]' : 'border-maa'}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <span className="text-[13px] text-white">{acct.email ?? 'email not available'}</span>
        <span className="font-mono text-[11px] text-maa-55">
          waiting {waitedLabel(acct.hours_waited)} · plan {acct.plan ?? 'not available'}
        </span>
      </div>
      <dl className="grid grid-cols-[160px_1fr] gap-x-3 gap-y-1.5 text-[12px] maa-md:grid-cols-1">
        {answers.length ? (
          answers.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-maa-45">{LABELS[k] ?? k}</dt>
              <dd className="text-maa-72">{show(v)}</dd>
            </React.Fragment>
          ))
        ) : (
          <>
            <dt className="text-maa-45">Onboarding answers</dt>
            <dd className="text-maa-55">none saved</dd>
          </>
        )}
        <dt className="text-maa-45">Connected platforms</dt>
        <dd className="text-maa-72">
          {acct.connected === null ? <NotComputed /> : acct.connected.length ? acct.connected.join(', ') : 'none'}
        </dd>
      </dl>
      {acct.questions?.length ? (
        <ul className="flex flex-col gap-1.5 text-[12px]">
          {acct.questions.map((q) => (
            <li key={q.id} className="text-maa-72">
              <span className="text-maa-45">Q:</span> {q.question}{' '}
              <span className="text-maa-45">A:</span> {q.answer ?? <span className="text-maa-accent-label">no answer yet</span>}
            </li>
          ))}
        </ul>
      ) : null}
      {/* T04: build the workspace before approving it. */}
      <BuildWorkspace userId={acct.user_id} />
      <form onSubmit={ask} className="flex flex-col gap-2">
        <label htmlFor={`ask-${acct.user_id}`} className="text-[11px] text-maa-45">
          Ask for more information
        </label>
        <textarea
          id={`ask-${acct.user_id}`}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={2}
          maxLength={2000}
          className="w-full rounded-maa-control border border-maa bg-white/[0.03] px-3 py-2 text-[12px] text-white outline-none focus:border-[var(--maa-accent)]"
        />
        <div className="flex flex-wrap items-center gap-3">
          <MaaButton type="submit" variant="ghost" size="sm" disabled={busy !== null || !question.trim()}>
            {busy === 'ask' ? 'Sending…' : 'Send question'}
          </MaaButton>
          <MaaButton type="button" variant="cta" size="sm" disabled={busy !== null} onClick={() => void approve()}>
            {busy === 'approve' ? 'Approving…' : 'Approve'}
          </MaaButton>
          {note ? <span role="status" className="text-[12px] text-maa-72">{note}</span> : null}
        </div>
      </form>
    </li>
  );
}

export default function ReviewQueue() {
  const [accounts, setAccounts] = useState<WaitingAccount[] | null>(null);
  const [available, setAvailable] = useState(true);
  // Rendered only in the browser (after the admin metrics load), so the
  // query string can be read once, when the component first renders.
  const [focus] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('account'));

  const fetchQueue = useCallback(async () => {
    try {
      const res = await authedFetch(`${BACKEND}/api/admin/review-queue`, { cache: 'no-store' });
      const body = res.ok ? ((await res.json()) as { available: boolean; accounts: WaitingAccount[] }) : null;
      return { available: Boolean(body?.available), accounts: body?.accounts ?? [] };
    } catch {
      return { available: false, accounts: [] as WaitingAccount[] };
    }
  }, []);

  const load = useCallback(() => {
    void fetchQueue().then((r) => {
      setAvailable(r.available);
      setAccounts(r.accounts);
    });
  }, [fetchQueue]);

  useEffect(() => {
    let cancelled = false;
    void fetchQueue().then((r) => {
      if (cancelled) return;
      setAvailable(r.available);
      setAccounts(r.accounts);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchQueue]);

  useEffect(() => {
    if (focus && accounts?.some((a) => a.user_id === focus)) {
      document.getElementById(`account-${focus}`)?.scrollIntoView({ block: 'center' });
    }
  }, [focus, accounts]);

  return (
    <MaaCard as="section" className="flex flex-col gap-3">
      <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
        Waiting for approval{accounts ? ` · ${accounts.length}` : ''}
      </h2>
      {accounts === null ? (
        <p className="text-[12px] text-maa-55">Loading…</p>
      ) : !available ? (
        <p className="text-[12px] leading-relaxed text-maa-55">
          <NotComputed /> — the waiting list could not be read.
        </p>
      ) : accounts.length ? (
        <ul className="flex flex-col gap-3">
          {accounts.map((a) => (
            <AccountRow key={a.user_id} acct={a} highlighted={a.user_id === focus} onChanged={load} />
          ))}
        </ul>
      ) : (
        <p className="text-[12px] leading-relaxed text-maa-55">No account is waiting for approval.</p>
      )}
    </MaaCard>
  );
}
