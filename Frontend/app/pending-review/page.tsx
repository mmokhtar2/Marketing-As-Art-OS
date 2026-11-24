'use client';

/**
 * /pending-review — the waiting screen (T03 review-mode onboarding).
 *
 * After onboarding a customer's account waits for the founder's approval. The
 * server enforces it (product API calls are refused with `account_in_review`);
 * this screen tells the customer where they stand, shows any question the
 * founder asked, and lets them answer it.
 *
 * Every state shown comes from GET /api/account/review. Until 2026-10-06 this
 * route was a cosmetic "finalizing" animation with no approval behind it.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MaaButton, MaaCard, ScreenHeader } from '@/components/maa';
import { supabase } from '@/lib/supabase';
import { fetchResumePath } from '@/lib/onboarding';
import {
  CONTINUE_ONBOARDING_PATH,
  fetchReviewState,
  replyToQuestion,
  type ReviewQuestion,
  type ReviewState,
} from '@/lib/review';

type Load = 'loading' | 'ready' | 'signed-out' | 'error';

const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

function QuestionCard({ q, onAnswered }: { q: ReviewQuestion; onAnswered: () => void }) {
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim()) return;
    setBusy(true);
    setError(null);
    const result = await replyToQuestion(q.id, answer.trim());
    setBusy(false);
    if (result.ok) onAnswered();
    else setError(result.message ?? 'Your answer could not be saved.');
  };

  return (
    <MaaCard as="section" className="flex flex-col gap-3">
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
        Question from our team · {when(q.asked_at)}
      </p>
      <p className="text-[14px] leading-relaxed text-white">{q.question}</p>
      {q.answer ? (
        <div className="rounded-maa-control border border-maa bg-white/[0.03] px-3.5 py-3">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Your answer · {when(q.answered_at)}</p>
          <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-maa-72">{q.answer}</p>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label htmlFor={`answer-${q.id}`} className="text-[12px] text-maa-55">
            Your answer
          </label>
          <textarea
            id={`answer-${q.id}`}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={4}
            maxLength={4000}
            className="w-full rounded-maa-control border border-maa bg-white/[0.03] px-3.5 py-3 text-[13px] text-white outline-none focus:border-[var(--maa-accent)]"
          />
          {error ? (
            <p role="alert" className="text-[12px] text-maa-warning">
              {error}
            </p>
          ) : null}
          <div>
            <MaaButton type="submit" variant="cta" size="sm" disabled={busy || !answer.trim()}>
              {busy ? 'Sending…' : 'Send answer'}
            </MaaButton>
          </div>
        </form>
      )}
    </MaaCard>
  );
}

export default function PendingReviewPage() {
  const router = useRouter();
  const [load, setLoad] = useState<Load>('loading');
  const [state, setState] = useState<ReviewState | null>(null);
  // "Continue setup" resumes at the first incomplete step, never a finished one.
  const [resume, setResume] = useState<string>(CONTINUE_ONBOARDING_PATH);
  useEffect(() => {
    fetchResumePath().then(setResume).catch(() => undefined);
  }, []);

  const apply = useCallback(({ status, body }: { status: number; body: ReviewState | null }) => {
    if (status === 401) {
      setLoad('signed-out');
      return;
    }
    if (!body) {
      setLoad('error');
      return;
    }
    setState(body);
    setLoad('ready');
  }, []);

  const refresh = useCallback(() => {
    fetchReviewState().then(apply).catch(() => setLoad('error'));
  }, [apply]);

  useEffect(() => {
    let cancelled = false;
    fetchReviewState()
      .then((r) => { if (!cancelled) apply(r); })
      .catch(() => { if (!cancelled) setLoad('error'); });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const signOut = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  const status = state?.account_status;
  const open = state?.questions?.filter((q) => !q.answer) ?? [];

  return (
    <div className="min-h-screen bg-maa-bg px-8 py-12 font-sora text-white maa-md:px-5 maa-sm:px-4">
      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
        <ScreenHeader
          system="ONBOARDING"
          route="/pending-review"
          title={status === 'active' ? 'Your workspace is ready' : 'Your workspace'}
          status={
            load === 'loading'
              ? { text: 'LOADING', tone: 'warning' }
              : status === 'active'
                ? { text: 'APPROVED', tone: 'success' }
                : status === 'pending_review'
                  ? { text: open.length ? 'WE NEED YOUR ANSWER' : 'IN REVIEW', tone: 'warning' }
                  : { text: status === 'onboarding' ? 'SETUP NOT FINISHED' : 'STATUS UNKNOWN', tone: 'warning' }
          }
        />

        {load === 'signed-out' ? (
          <MaaCard as="section" className="flex flex-col gap-4">
            <p className="text-[14px] leading-relaxed text-maa-72">Sign in to see the status of your workspace.</p>
            <div>
              <MaaButton href="/login" variant="cta" size="sm">Sign in</MaaButton>
            </div>
          </MaaCard>
        ) : null}

        {load === 'error' ? (
          <MaaCard as="section" className="flex flex-col gap-4">
            <p role="alert" className="text-[14px] leading-relaxed text-maa-72">
              We could not load the status of your workspace. Nothing is wrong with your account; please try again.
            </p>
            <div>
              <MaaButton type="button" variant="ghost" size="sm" onClick={refresh}>Try again</MaaButton>
            </div>
          </MaaCard>
        ) : null}

        {load === 'ready' && status === 'pending_review' ? (
          <>
            <MaaCard as="section" className="flex flex-col gap-3">
              <h2 className="text-[20px] leading-snug text-white">We&rsquo;re preparing your dashboard.</h2>
              <p className="text-[14px] leading-relaxed text-maa-72">You will receive an email within 24 hours.</p>
              {state?.review_requested_at ? (
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">
                  Submitted {when(state.review_requested_at)}
                </p>
              ) : null}
            </MaaCard>
            {state?.questions === null ? (
              <p className="text-[12px] text-maa-55">Questions from our team could not be loaded right now.</p>
            ) : null}
            {(state?.questions ?? []).map((q) => (
              <QuestionCard key={q.id} q={q} onAnswered={refresh} />
            ))}
          </>
        ) : null}

        {load === 'ready' && status === 'onboarding' ? (
          <MaaCard as="section" className="flex flex-col gap-4">
            <h2 className="text-[20px] leading-snug text-white">Finish setting up your workspace.</h2>
            <p className="text-[14px] leading-relaxed text-maa-72">
              A few onboarding steps are still open. When you finish them, we build your workspace and email you within 24 hours.
            </p>
            <div>
              <MaaButton href={resume} variant="cta" size="sm">Continue setup</MaaButton>
            </div>
          </MaaCard>
        ) : null}

        {load === 'ready' && status === 'active' ? (
          <MaaCard as="section" className="flex flex-col gap-4">
            <p className="text-[14px] leading-relaxed text-maa-72">Your account is approved and your workspace is open.</p>
            <div>
              <MaaButton href="/dashboard" variant="cta" size="sm">Open my workspace</MaaButton>
            </div>
          </MaaCard>
        ) : null}

        {load !== 'signed-out' ? (
          <div>
            <MaaButton type="button" variant="ghost" size="sm" onClick={() => void signOut()}>Sign out</MaaButton>
          </div>
        ) : null}
      </main>
    </div>
  );
}
