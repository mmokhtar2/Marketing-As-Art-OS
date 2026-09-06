'use client';

import { useCallback, useEffect, useState } from 'react';
import { MaaButton, MaaCard, ScreenHeader, FigureNote, NotComputed } from '@/components/maa';
import { backendGet, backendPost, describeBackendError } from '@/lib/api/backend';

/**
 * /voice-of-customer — verbatims, themes, sentiment (design handoff §03 `voc`).
 *
 * WIRED 2026-09-06.
 *
 *  LIVE   Customer verbatims, from GET /api/whatsapp/conversations. These are
 *         real messages real customers sent. The previous build rendered an
 *         explicitly-labelled EXAMPLE FORMAT block in place of a quote,
 *         because inventing a verbatim fabricates primary-source evidence —
 *         that placeholder is now gone, replaced by the genuine article.
 *  LIVE   Sentiment and themes, computed on demand by fanning out
 *         POST /api/google/nlp/sentiment over the loaded verbatims.
 *
 * WHY THEMES ARE ON-DEMAND RATHER THAN ALWAYS-ON: there is no corpus-level
 * theme-extraction service. The only theme signal is `key_themes`, returned
 * per single text. Aggregating it therefore costs one model call per message,
 * which is not something to spend on every page view without the user asking.
 *
 * TWO DEGRADED PATHS ARE HANDLED EXPLICITLY, because both would otherwise
 * produce confident-looking output from nothing:
 *   1. /api/google/nlp/sentiment returns status:"SUCCESS" even when it failed
 *      to parse the model output — in that case it emits a neutral score of 0
 *      and omits key_themes. A score of 0 from a parse failure is not a
 *      measured neutral, so responses lacking `key_themes` are counted as
 *      unanalysed rather than folded into the sentiment mix.
 *   2. GET /api/whatsapp/conversations returns {"conversations": []} on
 *      exception, making a failure indistinguishable from an empty inbox. The
 *      empty state below therefore says which of the two it cannot tell apart
 *      instead of asserting "no messages".
 *
 * NOT RENDERED: `unread`, `status` from the conversation list and `resolved` /
 * `avg_response_time_min` from /api/whatsapp/stats are hardcoded literals in
 * the backend, not measurements.
 */

interface Conversation {
  id: string;
  phone: string;
  name: string;
  last_message: string;
  last_message_at: string;
}

interface ConversationsResponse {
  conversations: Conversation[];
}

interface SentimentResponse {
  score: number;
  magnitude: number;
  label: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'MIXED' | string;
  language_detected?: string;
  key_themes?: string[];
  status: string;
}

interface ThemeTally {
  label: string;
  frequency: number;
  scores: number[];
}

/** Messages analysed per run — each costs one model call. */
const ANALYSIS_LIMIT = 20;

const ARABIC = /[؀-ۿ]/;

function isArabic(text: string): boolean {
  return ARABIC.test(text);
}

function sentimentLabel(mean: number): string {
  if (mean > 0.25) return 'Positive';
  if (mean < -0.25) return 'Negative';
  return 'Mixed / neutral';
}

function sentimentTone(mean: number): string {
  if (mean > 0.25) return 'text-maa-success';
  if (mean < -0.25) return 'text-maa-warning';
  return 'text-maa-accent-label';
}

export default function VoiceOfCustomerPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [themes, setThemes] = useState<ThemeTally[] | null>(null);
  const [analysedCount, setAnalysedCount] = useState(0);
  const [attemptedCount, setAttemptedCount] = useState(0);
  const [meanScore, setMeanScore] = useState<number | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  // The request lives inside the effect rather than in a callback the effect
  // invokes, so no setState runs synchronously in the effect body — that shape
  // triggers cascading renders (react-hooks/set-state-in-effect). `cancelled`
  // guards against a late response landing after unmount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await backendGet<ConversationsResponse>('/api/whatsapp/conversations');
        if (cancelled) return;
        setConversations(res.conversations ?? []);
        setLoadError(null);
      } catch (err) {
        if (cancelled) return;
        setLoadError(describeBackendError(err));
        setConversations([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  /** Re-runs the effect above. Safe to call from event handlers. */
  const reload = useCallback(() => {
    setLoading(true);
    setReloadToken((t) => t + 1);
  }, []);

  const analyse = useCallback(async () => {
    const sample = conversations
      .filter((c) => c.last_message && c.last_message.trim().length > 0)
      .slice(0, ANALYSIS_LIMIT);

    if (sample.length === 0) return;

    setAnalysing(true);
    setAnalysisError(null);
    setAttemptedCount(sample.length);

    const results = await Promise.allSettled(
      sample.map((c) =>
        backendPost<SentimentResponse>('/api/google/nlp/sentiment', {
          text: c.last_message,
          language: 'auto',
        }),
      ),
    );

    const tally = new Map<string, ThemeTally>();
    const scores: number[] = [];
    let analysed = 0;
    let firstError: string | null = null;

    for (const r of results) {
      if (r.status === 'rejected') {
        if (!firstError) firstError = describeBackendError(r.reason);
        continue;
      }
      const value = r.value;
      // No key_themes means the model output could not be parsed — the
      // accompanying score of 0 is a fallback, not a measured neutral.
      if (!Array.isArray(value.key_themes) || value.key_themes.length === 0) continue;

      analysed += 1;
      if (typeof value.score === 'number') scores.push(value.score);

      for (const raw of value.key_themes) {
        const label = String(raw).trim();
        if (!label) continue;
        const key = label.toLowerCase();
        const existing = tally.get(key);
        if (existing) {
          existing.frequency += 1;
          if (typeof value.score === 'number') existing.scores.push(value.score);
        } else {
          tally.set(key, {
            label,
            frequency: 1,
            scores: typeof value.score === 'number' ? [value.score] : [],
          });
        }
      }
    }

    setAnalysedCount(analysed);
    setThemes(
      [...tally.values()].sort((a, b) => b.frequency - a.frequency).slice(0, 12),
    );
    setMeanScore(
      scores.length > 0 ? scores.reduce((s, v) => s + v, 0) / scores.length : null,
    );
    if (analysed === 0 && firstError) setAnalysisError(firstError);
    setAnalysing(false);
  }, [conversations]);

  const maxFrequency = Math.max(1, ...(themes ?? []).map((t) => t.frequency));

  return (
    <div className="maa-on flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-7">
        <ScreenHeader
          system="VOICE OF CUSTOMER"
          route="/voice-of-customer"
          title="Voice of customer"
          showLanguageToggle={false}
        />

        <MaaCard as="section" className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
            {loading
              ? 'Loading customer messages…'
              : conversations.length > 0
                ? `${conversations.length} ${conversations.length === 1 ? 'conversation' : 'conversations'} from WhatsApp. Themes and sentiment are computed on request — each analysed message costs one model call.`
                : 'No customer messages available.'}
          </p>
          <MaaButton variant="ghost" size="sm" onClick={reload}>
            Refresh
          </MaaButton>
          {conversations.length > 0 ? (
            <MaaButton variant="cta" size="sm" onClick={() => void analyse()} disabled={analysing}>
              {analysing ? 'Analysing…' : `Analyse ${Math.min(conversations.length, ANALYSIS_LIMIT)} messages`}
            </MaaButton>
          ) : null}
        </MaaCard>

        <div className="grid grid-cols-[2fr_1fr] gap-5 maa-lg:grid-cols-1">
          <div className="flex flex-col gap-4">
            {/* ── Themes ────────────────────────────────────────────────── */}
            <MaaCard as="section" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  Themes
                </h2>
                {themes !== null ? (
                  <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                    {analysedCount} of {attemptedCount} analysed
                  </span>
                ) : null}
              </div>

              {themes === null ? (
                <>
                  <p className="text-[13px] leading-relaxed text-maa-62">
                    Themes have not been extracted yet. There is no corpus-level theme
                    service, so themes are derived per message on request rather than
                    precomputed.
                  </p>
                  <FigureNote kind="not-computed" prefix="THEMES" className="w-fit" />
                </>
              ) : themes.length === 0 ? (
                <>
                  <p className="text-[13px] leading-relaxed text-maa-62">
                    No themes could be extracted.{' '}
                    {analysisError
                      ? `The theme service returned: ${analysisError}`
                      : 'The model returned no parseable themes for these messages.'}
                  </p>
                  <FigureNote kind="not-computed" prefix="THEMES" className="w-fit" />
                </>
              ) : (
                <>
                  <ul className="flex flex-col gap-3.5">
                    {themes.map((t) => {
                      const mean =
                        t.scores.length > 0
                          ? t.scores.reduce((s, v) => s + v, 0) / t.scores.length
                          : null;
                      return (
                        <li key={t.label} className="flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-sora text-[14px] text-white">{t.label}</span>
                            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                              sentiment{' '}
                              <span className={mean === null ? 'text-white' : sentimentTone(mean)}>
                                {mean === null ? <NotComputed /> : mean.toFixed(2)}
                              </span>
                              {'  ·  mentions '}
                              <span className="text-white">{t.frequency}</span>
                            </span>
                          </div>
                          <div
                            className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]"
                            role="img"
                            aria-label={`${t.label}: ${t.frequency} mentions`}
                          >
                            <div
                              className="h-full rounded-full bg-maa-accent"
                              style={{ width: `${(t.frequency / maxFrequency) * 100}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {analysedCount < attemptedCount ? (
                    <p className="text-[11px] leading-relaxed text-maa-55">
                      {attemptedCount - analysedCount} of {attemptedCount} messages returned
                      no parseable themes and are excluded from these counts — they are not
                      counted as neutral.
                    </p>
                  ) : null}
                </>
              )}
            </MaaCard>

            {/* ── Verbatims ─────────────────────────────────────────────── */}
            <MaaCard as="section" className="flex flex-col gap-3">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Verbatims
              </h2>

              {loading ? (
                <p className="text-[13px] text-maa-62">Loading…</p>
              ) : loadError ? (
                <div className="flex flex-wrap items-center gap-3">
                  <FigureNote kind="not-connected" prefix="WHATSAPP" />
                  <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
                    Messages could not be loaded: {loadError}
                  </p>
                </div>
              ) : conversations.length === 0 ? (
                <>
                  <p className="text-[13px] leading-relaxed text-maa-62">
                    No customer messages returned. The messages endpoint answers an internal
                    failure and a genuinely empty inbox identically, so this screen cannot
                    tell you which of the two this is.
                  </p>
                  <FigureNote kind="not-connected" prefix="EMPTY OR UNAVAILABLE" className="w-fit" />
                </>
              ) : (
                <ul className="flex flex-col gap-3.5">
                  {conversations.slice(0, 10).map((c) => {
                    const rtl = isArabic(c.last_message);
                    return (
                      <li key={c.id} className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-sora text-[14px] text-white">
                            {c.name || c.phone}
                          </span>
                          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                            {c.last_message_at
                              ? new Date(c.last_message_at).toLocaleDateString()
                              : ''}
                          </span>
                        </div>
                        <blockquote
                          {...(rtl ? { dir: 'rtl' as const, lang: 'ar' } : {})}
                          className={`rounded-maa-card border border-maa bg-maa-cell p-4 text-[14px] leading-loose text-maa-72 ${
                            rtl ? 'font-arabic text-[15px]' : ''
                          }`}
                        >
                          {c.last_message}
                        </blockquote>
                      </li>
                    );
                  })}
                </ul>
              )}
            </MaaCard>
          </div>

          <div className="flex flex-col gap-4">
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Overall sentiment
              </h2>
              {meanScore === null ? (
                <>
                  <p className="font-sora text-[22px] font-light text-white">
                    <NotComputed />
                  </p>
                  <p className="text-[12px] leading-relaxed text-maa-55">
                    Run an analysis to score the loaded messages.
                  </p>
                </>
              ) : (
                <>
                  <p className={`font-sora text-[22px] font-light ${sentimentTone(meanScore)}`}>
                    {meanScore.toFixed(2)}
                  </p>
                  <p className="text-[13px] text-maa-72">{sentimentLabel(meanScore)}</p>
                  <p className="text-[11px] leading-relaxed text-maa-55">
                    Mean score across {analysedCount} analysed{' '}
                    {analysedCount === 1 ? 'message' : 'messages'}, on a −1 to +1 scale.
                    This is the most recent message per conversation, not the full thread.
                  </p>
                </>
              )}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recommendation
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                <NotComputed />
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Recommendations here would be derived from theme sentiment weighted against
                revenue impact. Themes are available; the revenue link is not, so any
                recommendation would be invented.
              </p>
              <FigureNote kind="not-connected" className="w-fit" />
            </MaaCard>
          </div>
        </div>
      </div>
    </div>
  );
}
