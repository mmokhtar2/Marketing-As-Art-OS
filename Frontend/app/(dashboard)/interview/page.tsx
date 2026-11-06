'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MaaButton, MaaCard, ScreenHeader } from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';
import { MAA_CONSTANTS } from '@/lib/supabase';

/**
 * /interview — guided profile interview.
 *
 * After sign-up the dashboards are empty because the sign-up flow cannot
 * collect KPI targets, budget, goals or baselines. This screen asks for them
 * one question at a time. Each question is defined on the server
 * (Backend/app/services/interview.py) and tied to a field, so an answer here
 * fills real screens; it is never stored as free chat.
 *
 * TRUTHFULNESS: every value saved here is labelled "stated by you". The
 * screen never estimates a figure for the user and a skipped question is
 * shown as skipped, not as answered.
 */

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

type Kind = 'number' | 'percent' | 'money' | 'select' | 'multi' | 'text' | 'list' | 'urls';

interface Question {
  key: string;
  group: string;
  prompt: string;
  kind: Kind;
  why: string;
  required: boolean;
  options: string[];
  unit: string;
  placeholder: string;
  answer: unknown;
  skipped: boolean;
  source: string | null;
}

interface Progress {
  percent: number;
  answered: number;
  skipped: number;
  required_total: number;
  required_answered: number;
  next_key: string | null;
  missing_required: string[];
}

interface InterviewState {
  questions: Question[];
  progress: Progress;
  complete: boolean;
}

const OPTION_LABELS: Record<string, string> = {
  b2b: 'Businesses (B2B)',
  b2c: 'Consumers (B2C)',
  both: 'Both',
  marketplace: 'Marketplace',
  agency: 'Agency (for clients)',
  leads: 'More leads',
  online_sales: 'More online sales',
  brand_awareness: 'Brand awareness',
  retention: 'Keep customers longer',
  app_installs: 'App installs',
  same_day: 'Same day',
  under_1_week: 'Under 1 week',
  '1_4_weeks': '1 to 4 weeks',
  '1_3_months': '1 to 3 months',
  over_3_months: 'Over 3 months',
  solo: 'Just me',
  '2_5': '2 to 5',
  '6_20': '6 to 20',
  '21_100': '21 to 100',
  over_100: 'Over 100',
  me: 'Me',
  marketing_lead: 'Marketing lead',
  finance: 'Finance',
  founder_ceo: 'Founder / CEO',
  x: 'X (Twitter)',
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
  linkedin: 'LinkedIn',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  whatsapp: 'WhatsApp',
};

const label = (o: string) =>
  OPTION_LABELS[o] ?? o.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function show(q: Question): string {
  const a = q.answer;
  if (a === null || a === undefined) return '';
  if (Array.isArray(a)) {
    return a.map((x) => (q.kind === 'multi' ? label(String(x)) : String(x))).join(', ');
  }
  if (q.kind === 'select') return label(String(a));
  const unit = q.unit ? ` ${q.unit}` : '';
  return typeof a === 'number' ? `${a.toLocaleString()}${unit}` : String(a);
}

async function call(path: string, init?: RequestInit) {
  const res = await authedFetch(`${BACKEND}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = (body as { detail?: unknown }).detail;
    const msg =
      typeof d === 'object' && d && 'message' in d
        ? String((d as { message: unknown }).message)
        : typeof d === 'string'
          ? d
          : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return body;
}

export default function InterviewPage() {
  const [state, setState] = useState<InterviewState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setState((await call('/api/onboarding/interview')) as InterviewState);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load the interview.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // The question being asked: one the user chose to edit, else the next unanswered.
  const current = useMemo(() => {
    if (!state) return null;
    const key = editing ?? state.progress.next_key;
    return state.questions.find((q) => q.key === key) ?? null;
  }, [state, editing]);

  // Reset the input whenever the active question changes.
  useEffect(() => {
    if (!current) return;
    setError(null);
    if (current.kind === 'multi') setPicked(Array.isArray(current.answer) ? (current.answer as string[]) : []);
    else if (Array.isArray(current.answer)) setText((current.answer as string[]).join('\n'));
    else setText(current.answer === null || current.answer === undefined ? '' : String(current.answer));
  }, [current?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [current?.key, state?.progress.answered]);

  const submit = async (value: unknown) => {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const out = (await call('/api/onboarding/interview/answer', {
        method: 'POST',
        body: JSON.stringify({ key: current.key, value }),
      })) as InterviewState & { synced?: boolean };
      setState(out);
      setEditing(null);
      setNote(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that answer.');
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const out = (await call('/api/onboarding/interview/skip', {
        method: 'POST',
        body: JSON.stringify({ key: current.key }),
      })) as InterviewState;
      setState(out);
      setEditing(null);
      setNote('Skipped. You can come back to it any time from the list below.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not skip that question.');
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <ScreenHeader system="COMMAND HUB" route="/interview" title="Profile interview" showLanguageToggle={false} />
        <MaaCard className="mt-6">
          <p role="alert">{loadError}</p>
          <MaaButton className="mt-4" onClick={() => void load()}>Try again</MaaButton>
        </MaaCard>
      </main>
    );
  }
  if (!state) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <ScreenHeader system="COMMAND HUB" route="/interview" title="Profile interview" showLanguageToggle={false} />
        <p className="mt-6" aria-live="polite">Loading your profile…</p>
      </main>
    );
  }

  const { progress } = state;
  const answered = state.questions.filter((q) => !q.skipped && q.answer !== null && q.answer !== undefined);
  const skipped = state.questions.filter((q) => q.skipped);
  const finished = !current;

  return (
    <main className="mx-auto max-w-3xl p-6">
      <ScreenHeader system="COMMAND HUB" route="/interview" title="Profile interview" showLanguageToggle={false} />

      <div className="mt-5" role="group" aria-label="Profile completeness">
        <div className="flex items-center justify-between text-xs font-mono uppercase tracking-[0.14em]">
          <span>Profile completeness</span>
          <span>{progress.percent}%</span>
        </div>
        <div
          className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.percent}
        >
          <div className="h-full bg-[#FFB800] transition-all" style={{ width: `${progress.percent}%` }} />
        </div>
        <p className="mt-2 text-xs opacity-70">
          {progress.required_answered} of {progress.required_total} required questions answered.
          Your answers fill the War Room, KPI Matrix, Campaigns and Forecast.
        </p>
      </div>

      <section className="mt-6 space-y-3" aria-label="Your answers so far">
        {answered.map((q) => (
          <div key={q.key} className="space-y-1">
            <p className="text-sm opacity-70">{q.prompt}</p>
            <div className="flex items-start justify-between gap-3 rounded-lg bg-white/5 px-3 py-2">
              <span className="whitespace-pre-wrap text-sm">{show(q)}</span>
              <button
                type="button"
                className="shrink-0 text-xs underline opacity-80 hover:opacity-100"
                onClick={() => setEditing(q.key)}
                aria-label={`Change answer: ${q.prompt}`}
              >
                Change
              </button>
            </div>
          </div>
        ))}
      </section>

      {current && (
        <MaaCard className="mt-6" highlighted>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] opacity-70">
            {current.group}{current.required ? '' : ' · optional'}
          </p>
          <h2 className="mt-2 text-lg font-semibold" id="current-question">{current.prompt}</h2>
          <p className="mt-1 text-xs opacity-70">Feeds: {current.why}</p>

          <form
            className="mt-4"
            aria-labelledby="current-question"
            onSubmit={(e) => {
              e.preventDefault();
              if (current.kind === 'multi') void submit(picked);
              else if (current.kind !== 'select') void submit(text);
            }}
          >
            {current.kind === 'select' && (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="current-question">
                {current.options.map((o) => (
                  <button
                    key={o}
                    type="button"
                    role="radio"
                    aria-checked={current.answer === o}
                    disabled={busy}
                    onClick={() => void submit(o)}
                    className="rounded-full border border-white/20 px-4 py-2 text-sm hover:border-[#FFB800] disabled:opacity-50"
                  >
                    {label(o)}
                  </button>
                ))}
              </div>
            )}

            {current.kind === 'multi' && (
              <>
                <div className="flex flex-wrap gap-2">
                  {current.options.map((o) => {
                    const on = picked.includes(o);
                    return (
                      <button
                        key={o}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPicked(on ? picked.filter((p) => p !== o) : [...picked, o])}
                        className={`rounded-full border px-4 py-2 text-sm ${on ? 'border-[#FFB800] bg-[#FFB800]/15' : 'border-white/20'}`}
                      >
                        {label(o)}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4 flex gap-3">
                  <MaaButton type="submit" disabled={busy || picked.length === 0}>Save</MaaButton>
                </div>
              </>
            )}

            {(current.kind === 'number' || current.kind === 'money' || current.kind === 'percent') && (
              <div className="flex flex-wrap items-center gap-3">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  inputMode="decimal"
                  placeholder={current.placeholder}
                  aria-label={current.prompt}
                  className="w-48 rounded-lg border border-white/20 bg-transparent px-3 py-2"
                />
                {current.unit && <span className="text-sm opacity-70">{current.unit}</span>}
                <MaaButton type="submit" disabled={busy || !text.trim()}>Save</MaaButton>
              </div>
            )}

            {(current.kind === 'list' || current.kind === 'urls' || current.kind === 'text') && (
              <>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={4}
                  placeholder={current.placeholder}
                  aria-label={current.prompt}
                  className="w-full rounded-lg border border-white/20 bg-transparent px-3 py-2"
                />
                <div className="mt-3">
                  <MaaButton type="submit" disabled={busy || !text.trim()}>Save</MaaButton>
                </div>
              </>
            )}
          </form>

          {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}

          <div className="mt-4 flex items-center gap-4 text-xs">
            <button type="button" className="underline opacity-80 hover:opacity-100" onClick={() => void skip()} disabled={busy}>
              Skip for now
            </button>
            {editing && (
              <button type="button" className="underline opacity-80 hover:opacity-100" onClick={() => setEditing(null)}>
                Cancel
              </button>
            )}
          </div>
        </MaaCard>
      )}

      {note && <p className="mt-3 text-xs opacity-70" aria-live="polite">{note}</p>}

      {finished && (
        <MaaCard className="mt-6" highlighted>
          <h2 className="text-lg font-semibold">
            {state.complete ? 'Your profile is complete' : 'You have answered what you can for now'}
          </h2>
          <p className="mt-2 text-sm opacity-80">
            {state.complete
              ? 'Your dashboards now use the targets, budget and baselines you gave us.'
              : `${progress.missing_required.length} required question(s) are still open. Answer them below to complete your profile.`}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <MaaButton href="/war-room">Open War Room</MaaButton>
            <MaaButton href="/kpi-matrix" variant="ghost">View KPI Matrix</MaaButton>
          </div>
        </MaaCard>
      )}

      {skipped.length > 0 && (
        <section className="mt-6" aria-label="Skipped questions">
          <h3 className="text-sm font-semibold">Skipped ({skipped.length})</h3>
          <ul className="mt-2 space-y-2">
            {skipped.map((q) => (
              <li key={q.key} className="flex items-start justify-between gap-3 text-sm">
                <span className="opacity-80">{q.prompt}</span>
                <button type="button" className="shrink-0 underline" onClick={() => setEditing(q.key)}>
                  Answer
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6">
        <p className="text-xs opacity-70">
          Everything on this page is stated by you. BIAA AI OS does not estimate these figures. Where a source
          can be connected (ad accounts, analytics, CRM), connect it in Settings and measured data will replace
          what you stated.
        </p>
      </div>
      <div ref={bottom} />
    </main>
  );
}
