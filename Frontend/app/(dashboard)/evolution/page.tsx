'use client';

import React, { useState, useEffect } from 'react';
import { ShieldCheck, Zap, History, ChevronRight, Sparkles, TrendingUp, AlertCircle, RefreshCw, Database, Gauge } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import {
  ScreenHeader,
  MaaCard,
  MaaButton,
  MetricWall,
  FigureNote,
  NotComputed,
  type MetricCellData,
} from '@/components/maa';
import { getAuthHeaders } from '@/lib/api/authedFetch';

const BACKEND       = MAA_CONSTANTS.BACKEND_URL;
const SUPABASE_URL  = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

type Strategy = { id: string; brand_name: string; strategy_data: Record<string, unknown>; created_at: string };
type ScoreResult = { reward_score: string; comparison: string } | null;
// SHAPE CORRECTED 2026-09-23 against the live /api/evolution/corpus-stats
// response. This type claimed `quality_trend: string` and a REQUIRED
// `lora_progress` object. The endpoint returns neither: quality_trend is null
// until outcomes land, and lora_progress does not exist at all. The page read
// `corpus.lora_progress.percent` unguarded and threw
// "Cannot read properties of undefined (reading 'percent')", blanking the
// whole screen with "This page couldn't load".
//
// It had never surfaced because corpus-stats was answering 401 on every load,
// so `corpus` was always null and this branch never rendered. Fixing the auth
// bug is what exposed it -- the crash was always latent.
type CorpusStats = {
  corpus_size: number;
  avg_quality_score: number | null;
  quality_trend: string | null;
  injected_examples_eligible: number;
  scored_rows?: number;
  unscored_rows?: number;
  note?: string | null;
  lora_progress?: { current: number; target: number; percent: number } | null;
} | null;

async function fetchWithRetry(url: string, options: RequestInit, retries = 3, delay = 1000): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, options);
      // A 4xx is a verdict, not a blip. Retrying it cannot change the answer
      // and only multiplies the failure -- corpus-stats was firing three
      // identical 401s per page load. Only 5xx/network faults are retried.
      if (res.status >= 400 && res.status < 500) return res;
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      return res;
    } catch (e) {
      if (i === retries - 1) throw e;
      await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
    }
  }
  throw new Error('Max retries reached');
}

function ScoreBadge({ score }: { score: string }) {
  const val = parseFloat(score);
  const tone = val > 0
    ? 'text-maa-success border-maa-accent bg-[rgba(74,222,128,0.10)]'
    : val < 0
      ? 'text-maa-warning border-maa-accent bg-[rgba(248,113,113,0.10)]'
      : 'text-maa-accent-label border-maa-accent bg-[rgba(232,176,75,0.10)]';
  return (
    <span className={`inline-flex rounded-maa-chip border px-3 py-1 font-mono text-[11px] ${tone}`}>
      {val > 0 ? '+' : ''}{score}
    </span>
  );
}

export default function BrandEvolution() {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [loading, setLoading]       = useState(true);
  const [scoring, setScoring]       = useState(false);
  const [score, setScore]           = useState<ScoreResult>(null);
  const [error, setError]           = useState<string | null>(null);
  const [expanded, setExpanded]     = useState<string | null>(null);
  const [corpus, setCorpus]         = useState<CorpusStats>(null);

  useEffect(() => {
    // AUTH FIX (2026-09-21). This called corpus-stats with an empty options
    // object, so no bearer token was sent and the backend answered 401 on
    // every page load (observed live: three 401s, one per retry). The module
    // already imported getAuthHeaders -- it just was not used here.
    (async () => {
      try {
        const res = await fetchWithRetry(`${BACKEND}/api/evolution/corpus-stats`, {
          headers: await getAuthHeaders(),
        });
        setCorpus(res.ok ? await res.json() : null);
      } catch { setCorpus(null); }
    })();
  }, []);

  const fetchStrategies = async () => {
    setLoading(true);
    try {
      // RLS FIX (2026-09-21). This sent the ANON key as the bearer, so
      // PostgREST evaluated `strategies` RLS with no authenticated user and
      // returned an empty array -- which the page rendered as
      // "0 STRATEGIES LOGGED". That is a false empty: it is indistinguishable
      // from "this brand has genuinely never generated a strategy", which is
      // exactly the class of thing that must never be silently reported.
      // apikey stays the anon key (that is what it is for); the bearer must
      // be the caller's own session token.
      const auth = await getAuthHeaders();
      if (!auth.Authorization) {
        setError('Not signed in — strategy history cannot be read.');
        setStrategies([]);
        return;
      }
      const res = await fetchWithRetry(
        `${SUPABASE_URL}/rest/v1/strategies?select=*&order=created_at.desc&limit=10`,
        { headers: { apikey: SUPABASE_ANON, ...auth } }
      );
      if (!res.ok) {
        setError(`Strategy history unavailable (HTTP ${res.status}).`);
        setStrategies([]);
        return;
      }
      const data = await res.json();
      setStrategies(Array.isArray(data) ? data : []);
    } catch { setError('Failed to load strategy history'); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchStrategies(); }, []);

  const scoreLatest = async () => {
    if (strategies.length < 2) { setError('Need at least 2 strategies to compare.'); return; }
    setScoring(true); setError(null); setScore(null);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/optimize/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          strategy_a: JSON.stringify(strategies[1].strategy_data),
          strategy_b: JSON.stringify(strategies[0].strategy_data),
        }),
      });
      const data = await res.json();
      setScore({ reward_score: data.reward_score || '0', comparison: `${strategies[1].brand_name} vs ${strategies[0].brand_name}` });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Scoring failed');
    } finally { setScoring(false); }
  };

  const equityScore = strategies.length > 0 ? Math.min(99, 60 + strategies.length * 8) : 0;
  const circumference = 2 * Math.PI * 70;
  const offset = circumference - (equityScore / 100) * circumference;

  // Learning-corpus cells. Real values from /api/evolution/corpus-stats;
  // null (→ NotComputed) where the backend itself returns null.
  const corpusCells: MetricCellData[] = corpus
    ? [
        { label: 'Corpus size', value: String(corpus.corpus_size) },
        {
          label: 'Avg quality',
          value: corpus.avg_quality_score === null ? null : String(corpus.avg_quality_score),
        },
        // quality_trend is null until at least one row has a measured
        // outcome. Passing null through renders NotComputed; the previous
        // code would have printed the literal string "null" under a
        // success-toned label.
        {
          label: 'Quality trend',
          value: corpus.quality_trend ?? null,
          ...(corpus.quality_trend ? { valueTone: 'success' as const } : {}),
        },
        { label: 'Few-shot eligible', value: String(corpus.injected_examples_eligible) },
      ]
    : [];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="EVOLUTION SYSTEM"
          route="/evolution"
          title="Brand Evolution"
          status={
            loading
              ? { text: 'LOADING HISTORY', tone: 'warning' }
              : { text: `${strategies.length} STRATEGIES LOGGED`, tone: strategies.length ? 'success' : 'neutral' }
          }
        />

        <div className="flex flex-wrap items-center gap-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
            {/* MODEL LABEL REMOVED (2026-09-20). This named
                nemotron-70b-reward. MODEL_REWARD is empty by default in
                main.py (reward scoring is off unless explicitly enabled) and
                nvidia/llama-3.1-nemotron-70b-instruct returns 404 when probed.
                The page was advertising a scorer that is not running. */}
            AI learning &amp; strategy progression
          </p>
          <button
            type="button"
            onClick={fetchStrategies}
            aria-label="Refresh strategy history"
            className="maa-focus rounded-maa-chip border border-maa p-2 text-maa-45 transition-colors hover:text-maa-accent-label"
          >
            <RefreshCw size={12} aria-hidden="true" />
          </button>
        </div>

        {error && (
          <MaaCard className="flex items-center gap-3">
            <AlertCircle size={14} className="shrink-0 text-maa-warning" aria-hidden="true" />
            <p role="alert" className="text-[12px] text-maa-warning">{error}</p>
          </MaaCard>
        )}

        <div className="grid grid-cols-12 gap-3.5">

          {/* ── Equity growth index ── */}
          <div className="col-span-12 lg:col-span-4">
            <MaaCard className="flex h-full flex-col items-center gap-5">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Equity growth index
              </p>
              <div className="relative flex h-44 w-44 items-center justify-center">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
                  <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                  <circle cx="80" cy="80" r="70" fill="none" stroke="var(--maa-accent)" strokeWidth="6"
                    strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
                    style={{ transition: 'stroke-dashoffset 1.5s ease' }} />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-sora text-[42px] font-light leading-none text-white">{equityScore}</span>
                  <span className="mt-1 font-mono text-[10px] text-maa-accent-label">
                    +{strategies.length * 8}% growth
                  </span>
                </div>
              </div>
              {/* This index is a local heuristic over the strategy count, not a
                  modelled equity figure — disclose rather than imply it is. */}
              <FigureNote kind="local-simulation" />

              <MaaButton
                onClick={scoreLatest}
                disabled={scoring || strategies.length < 2}
                className="w-full"
              >
                {scoring ? (
                  <><Sparkles size={13} className="animate-spin" aria-hidden="true" /> Scoring…</>
                ) : (
                  <><TrendingUp size={13} aria-hidden="true" /> Score latest vs previous</>
                )}
              </MaaButton>

              {score && (
                <div className="w-full rounded-maa-control border border-maa bg-maa-cell p-4 text-center">
                  <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Reward score</p>
                  <ScoreBadge score={score.reward_score} />
                  <p className="mt-2 font-mono text-[9px] text-maa-38">{score.comparison}</p>
                </div>
              )}

              <p className="text-center text-[11px] leading-relaxed text-maa-55">
                {loading
                  ? 'Loading strategy history…'
                  : strategies.length === 0
                    ? 'No strategies generated yet. Run Strategy Engine first.'
                    : 'Brand authority evolving with each AI iteration.'}
              </p>
            </MaaCard>
          </div>

          {/* ── Strategy progression timeline ── */}
          <div className="col-span-12 lg:col-span-8">
            <MaaCard className="flex h-full flex-col gap-5">
              <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                <History size={13} aria-hidden="true" /> Strategy progression timeline
              </p>

              {loading ? (
                <div className="flex h-48 items-center justify-center">
                  <Sparkles size={22} className="animate-spin text-maa-accent-label" aria-hidden="true" />
                  <span className="sr-only">Loading</span>
                </div>
              ) : strategies.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center gap-3">
                  <Zap size={28} className="text-maa-38" aria-hidden="true" />
                  <p className="text-[13px] text-maa-45">
                    No strategies yet — go to Strategy Engine and generate your first one.
                  </p>
                </div>
              ) : (
                <ul className="flex max-h-[400px] flex-col gap-3.5 overflow-y-auto pr-2">
                  {strategies.map((s, i) => {
                    const data = s.strategy_data as Record<string, unknown>;
                    const isExpanded = expanded === s.id;
                    return (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => setExpanded(isExpanded ? null : s.id)}
                          aria-expanded={isExpanded}
                          className={`maa-focus flex w-full items-start gap-5 rounded-maa-control border p-5 text-left transition-colors ${
                            i === 0
                              ? 'border-maa-accent bg-[rgba(232,176,75,0.06)]'
                              : 'border-maa bg-maa-cell hover:border-maa-strong'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                              i === 0 ? 'bg-[rgba(232,176,75,0.16)] text-maa-accent-label' : 'bg-[rgba(255,255,255,0.06)] text-maa-45'
                            }`}
                          >
                            {i === 0 ? <Zap size={17} /> : <ShieldCheck size={17} />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="mb-1 flex items-center justify-between gap-2">
                              <span className="truncate font-sora text-[14px] text-white">{s.brand_name}</span>
                              <span className="shrink-0 font-mono text-[9px] text-maa-38">
                                {new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </span>
                            <span className="block text-[12px] leading-relaxed text-maa-62">
                              {String(data.executive_summary || data.strategy_title || 'Strategy generated')}
                            </span>
                            {isExpanded && Boolean(data.kpi_targets) && (
                              <span className="mt-3 grid grid-cols-3 gap-2 maa-sm:grid-cols-1">
                                {Object.entries(data.kpi_targets as Record<string, string>).slice(0, 3).map(([k, v]) => (
                                  <span key={k} className="block rounded-maa-control border border-maa bg-maa-cell p-2 text-center">
                                    <span className="block font-mono text-[8px] uppercase tracking-[0.16em] text-maa-38">
                                      {k.replace(/_/g, ' ')}
                                    </span>
                                    <span className="mt-0.5 block font-mono text-[11px] text-maa-accent-label">{String(v)}</span>
                                  </span>
                                ))}
                              </span>
                            )}
                          </span>
                          <ChevronRight
                            size={16}
                            aria-hidden="true"
                            className={`shrink-0 self-center text-maa-38 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </MaaCard>
          </div>
        </div>

        {/* ── Forecast error over time ── */}
        <MaaCard className="flex flex-col gap-3">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            Forecast error over time
          </p>
          <p className="font-sora text-[26px] font-light leading-none text-white">
            <NotComputed />
          </p>
          <p className="text-[12px] leading-relaxed text-maa-55">
            No forecast-error history is exposed to this screen — nothing in the evolution
            system returns per-period error against actuals, so no series is drawn.
          </p>
          <FigureNote kind="not-computed" className="self-start" />
        </MaaCard>

        {/* ── What the system learned ── */}
        <MaaCard className="flex flex-col gap-4">
          <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            <Database size={13} aria-hidden="true" /> What the system learned
          </p>
          {corpus ? (
            <>
              <MetricWall cells={corpusCells} columns={4} />
              <ul className="flex flex-col gap-2 text-[12px] leading-relaxed text-maa-72">
                {/*
                  TRUTHFULNESS FIX (2026-09-23). This read
                  "{corpus_size} scored examples are in the learning corpus".
                  Live, corpus_size is 6 while scored_rows is 0 -- none of them
                  are scored. The number was right and the label was wrong,
                  which is still a violation. Now states the split the backend
                  actually reports.
                */}
                <li>
                  {corpus.corpus_size} examples are in the learning corpus
                  {typeof corpus.scored_rows === 'number' && typeof corpus.unscored_rows === 'number'
                    ? ` (${corpus.scored_rows} scored, ${corpus.unscored_rows} awaiting a measured outcome)`
                    : ''}
                  ; {corpus.injected_examples_eligible} of them are eligible for few-shot injection.
                </li>
                {corpus.quality_trend
                  ? <li>Corpus quality trend is currently reported as “{corpus.quality_trend}”.</li>
                  : <li>Corpus quality trend is not available yet{corpus.note ? ` — ${corpus.note}` : '.'}</li>}
                {strategies.length > 0 ? (
                  <li>{strategies.length} strategy versions are logged against this workspace.</li>
                ) : null}
              </ul>
            </>
          ) : (
            <div className="flex flex-col items-start gap-2.5">
              <p className="text-[12px] text-maa-55">
                Corpus statistics are unavailable, so no learning summary can be produced.
              </p>
              <FigureNote kind="not-computed" />
            </div>
          )}
        </MaaCard>

        <div className="grid grid-cols-2 gap-3.5 maa-md:grid-cols-1">
          {/* ── Brand drift watch ── */}
          <MaaCard className="flex flex-col gap-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Brand drift watch
            </p>
            <p className="font-sora text-[26px] font-light leading-none text-white">
              <NotComputed />
            </p>
            <p className="text-[12px] leading-relaxed text-maa-55">
              Drift between the brand DNA of record and generated output is not measured
              by any endpoint this screen can reach.
            </p>
            <FigureNote kind="not-computed" className="self-start" />
          </MaaCard>

          {/* ── Next model update ── */}
          <MaaCard className="flex flex-col gap-3">
            <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              <Gauge size={12} aria-hidden="true" /> Next model update
            </p>
            {corpus?.lora_progress ? (
              <>
                <p className="font-sora text-[26px] font-light leading-none text-white">
                  {corpus.lora_progress.percent}%
                </p>
                <p className="font-mono text-[11px] text-maa-55">
                  NeMo LoRA fine-tuning · {corpus.lora_progress.current} / {corpus.lora_progress.target} examples
                </p>
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]"
                  role="progressbar"
                  aria-valuenow={corpus.lora_progress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="NeMo LoRA fine-tuning progress"
                >
                  <div
                    className="h-full bg-maa-accent transition-all duration-1000"
                    style={{ width: `${corpus.lora_progress.percent}%` }}
                  />
                </div>
              </>
            ) : (
              <>
                <p className="font-sora text-[26px] font-light leading-none text-white">
                  <NotComputed />
                </p>
                <p className="text-[12px] leading-relaxed text-maa-55">
                  {corpus
                    ? 'The corpus endpoint does not report fine-tuning progress, so none is shown.'
                    : 'Fine-tuning progress is unavailable while corpus statistics cannot be read.'}
                </p>
                <FigureNote kind="not-computed" className="self-start" />
              </>
            )}
          </MaaCard>
        </div>

      </div>
    </div>
  );
}
