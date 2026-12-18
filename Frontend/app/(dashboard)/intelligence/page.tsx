'use client';
import { engineFetch, resumeEngineRun } from '@/lib/engineJob';
import { errorFromResponse, friendlyMessage } from '@/lib/friendlyError';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  TrendingUp, Activity, Zap, Sparkles,
  AlertCircle, CheckCircle, RefreshCw, Target, ArrowRight,
  Globe, LineChart, Shield, Database, BarChart3, Eye,
} from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { useUserProfile } from '@/hooks/useUserProfile';
import {
  ScreenHeader, PipelineStrip, ReasoningCardSet, MaaCard, MaaButton,
  MaaField, FigureNote, NotComputed,
  type ReasoningCard,
} from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';
import { GenerationGuard, extractErrorMessage, isAbortError, isNotComputedBody } from '@/lib/api/generation';
import { AtuCost } from '@/components/AtuCost';

// ─── Constants ────────────────────────────────────────────────────────────────
const BACKEND = MAA_CONSTANTS.BACKEND_URL;

// ─── Type Definitions ─────────────────────────────────────────────────────────
interface TrendItem {
  name: string;
  score: number; // 0–100
  direction: 'up' | 'down' | 'stable';
  description: string;
  category?: string;
}

interface SentimentData {
  overall_score: number; // −1 to +1
  label: string; // 'Positive' | 'Neutral' | 'Negative'
  breakdown: Record<string, number>;
  key_themes?: string[];
}

interface PredictionItem {
  metric: string;
  current: string;
  predicted: string;
  confidence: number; // 0–100
  reasoning: string;
}

interface PredictionData {
  timeframe: string;
  predictions: PredictionItem[];
  opportunities: string[];
  threats: string[];
}

interface ScoringDimension {
  label: string;
  score: number; // 0–10
}

interface ScoringData {
  overall_score: number; // 0–10
  grade: string; // A+ .. F
  dimensions: ScoringDimension[];
  recommendations: string[];
  confidence: number;
}

interface AnalysisResult {
  trends: TrendItem[];
  sentiment: SentimentData;
  insights: string[];
  competitor_gaps: string[];
  market_opportunities: string[];
}

// ─── Fetch Helper (with retries + auth header) ───────────────────────────────
async function apiFetch<T>(
  endpoint: string,
  payload: object,
  retries = 2,
  signal?: AbortSignal,
): Promise<T> {
  let lastErr: Error = new Error('Unknown error');
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) { const e = new Error('Aborted'); e.name = 'AbortError'; throw e; }
    try {
      const res = await (endpoint === '/api/intelligence/analyze' ? engineFetch : authedFetch)(`${BACKEND}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY,
        },
        body: JSON.stringify(payload),
        signal,
      });
      const copy = res.clone();
      const body = await res.json().catch(() => ({}));
      // Honest-failure contract (Part C4): a non-2xx response, OR a 200
      // carrying an explicit "not computed" disclosure, both mean nothing
      // usable was generated. Previously this did `new Error(detail)` on a
      // detail OBJECT, which stringifies as "[object Object]" rather than
      // the real reason.
      if (!res.ok) throw await errorFromResponse(copy, 'engine');
      if (isNotComputedBody(body)) throw new Error(extractErrorMessage(body, `HTTP ${res.status}`));
      return body as T;
    } catch (err) {
      if (isAbortError(err)) throw err;
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// ─── Small helpers ────────────────────────────────────────────────────────────
function sentimentColor(score: number) {
  if (score > 0.3) return 'var(--maa-success)';
  if (score < -0.3) return 'var(--maa-warning)';
  return 'var(--maa-accent)';
}

function gradeColor(grade: string) {
  if (grade.startsWith('A')) return 'var(--maa-success)';
  if (grade.startsWith('B')) return 'var(--maa-success)';
  if (grade.startsWith('C')) return 'var(--maa-accent)';
  return 'var(--maa-warning)';
}

function trendTone(direction: TrendItem['direction']) {
  return direction === 'up'
    ? 'text-maa-success'
    : direction === 'down'
      ? 'text-maa-warning'
      : 'text-maa-accent-label';
}

function trendBar(direction: TrendItem['direction']) {
  return direction === 'up'
    ? 'var(--maa-success)'
    : direction === 'down'
      ? 'var(--maa-warning)'
      : 'var(--maa-accent)';
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function IntelligencePage() {
  // Auto-load brand profile — user should NOT re-enter info from signup
  const { profile, loading: profileLoading } = useUserProfile();

  // --- Form state ---
  const [form, setForm] = useState({
    brand_name: '',
    industry: '',
    market_segment: '',
    competitor_urls: '',
    keywords: '',
  });
  const set = (k: string, v: string) => setForm(prev => ({ ...prev, [k]: v }));

  // Pre-fill from Supabase profile once loaded
  useEffect(() => {
    if (profile.brand_name || profile.industry) {
      setForm(prev => ({
        ...prev,
        brand_name: prev.brand_name || profile.brand_name,
        industry:   prev.industry   || profile.industry,
      }));
    }
  }, [profile.brand_name, profile.industry]);

  // --- Module loading states ---
  const [loadingAnalysis,    setLoadingAnalysis]    = useState(false);
  const [loadingPrediction,  setLoadingPrediction]  = useState(false);
  const [loadingScoring,     setLoadingScoring]     = useState(false);
  const [loadingSend,        setLoadingSend]        = useState(false);

  // --- Results ---
  const [analysis,    setAnalysis]    = useState<AnalysisResult | null>(null);
  const [prediction,  setPrediction]  = useState<PredictionData | null>(null);
  const [scoring,     setScoring]     = useState<ScoringData | null>(null);

  // --- Errors ---
  const [errorAnalysis,   setErrorAnalysis]   = useState<string | null>(null);
  const [errorPrediction, setErrorPrediction] = useState<string | null>(null);
  const [errorScoring,    setErrorScoring]    = useState<string | null>(null);
  const [sendSuccess,     setSendSuccess]     = useState(false);

  const [activeTab, setActiveTab] = useState<'trends' | 'sentiment' | 'prediction' | 'scoring'>('trends');

  // Guards against a double-click firing two concurrent requests for the
  // same action, and lets the in-flight request be cancelled (Part C4).
  const analyzeGuardRef = useRef(new GenerationGuard());
  const predictGuardRef = useRef(new GenerationGuard());
  const scoreGuardRef = useRef(new GenerationGuard());

  // ── Validate minimum required fields ──
  const canAnalyze = Boolean(form.brand_name && (form.industry || form.market_segment));

  // A run that was still going when the page was reloaded.
  useEffect(() => {
    const resumed = resumeEngineRun('intelligence');
    if (!resumed) return;
    setLoadingAnalysis(true);
    resumed
      .then(async (res) => {
        if (!res.ok) throw await errorFromResponse(res, 'resumed analysis');
        setAnalysis((await res.json()) as AnalysisResult);
      })
      .catch((err) => setErrorAnalysis(friendlyMessage(err)))
      .finally(() => setLoadingAnalysis(false));
  }, []);

  // ── 1. DeepSeek — Market Analysis + Trends + Sentiment ──
  const handleAnalyze = useCallback(async () => {
    if (!canAnalyze) { setErrorAnalysis('Fill in Brand Name and Industry / Market Segment.'); return; }
    const signal = analyzeGuardRef.current.start();
    if (!signal) return; // already analyzing — ignore the extra click
    setLoadingAnalysis(true);
    setErrorAnalysis(null);
    setAnalysis(null);
    try {
      const data = await apiFetch<AnalysisResult>('/api/intelligence/analyze', {
        brand_name:       form.brand_name,
        industry:         form.industry,
        market_segment:   form.market_segment,
        competitor_urls:  form.competitor_urls
          ? form.competitor_urls.split(',').map(s => s.trim()).filter(Boolean)
          : [],
        keywords: form.keywords
          ? form.keywords.split(',').map(s => s.trim()).filter(Boolean)
          : [],
        // MODEL ID REMOVED (2026-09-20). deepseek-ai/deepseek-v3.2 returns HTTP
        // 404 — the id never existed on this provider. The server chooses the
        // model per role and falls back across providers; a client-supplied id
        // bypasses that and pins the request to a string that was never valid.
      }, 0, signal);
      setAnalysis(data);
      setActiveTab('trends');
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setErrorAnalysis(friendlyMessage(err));
    } finally {
      analyzeGuardRef.current.finish();
      setLoadingAnalysis(false);
    }
  }, [form, canAnalyze]);

  const cancelAnalyze = useCallback(() => {
    analyzeGuardRef.current.cancel();
    setLoadingAnalysis(false);
  }, []);

  // ── 2. GPT-OSS — Growth Prediction ──
  const handlePredict = useCallback(async () => {
    if (!canAnalyze) { setErrorPrediction('Run analysis first or provide Brand Name + Industry.'); return; }
    const signal = predictGuardRef.current.start();
    if (!signal) return; // already predicting — ignore the extra click
    setLoadingPrediction(true);
    setErrorPrediction(null);
    setPrediction(null);
    try {
      const data = await apiFetch<PredictionData>('/api/intelligence/predict', {
        brand_name:     form.brand_name,
        industry:       form.industry,
        market_segment: form.market_segment,
        keywords:       form.keywords,
        analysis_context: analysis ?? {},
        // MODEL ID REMOVED (2026-09-20). openai/gpt-oss-120b returns HTTP 410
        // Gone on NVIDIA (EOL 2026-09-03). Server-chosen from here.
      }, 2, signal);
      setPrediction(data);
      setActiveTab('prediction');
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setErrorPrediction(friendlyMessage(err));
    } finally {
      predictGuardRef.current.finish();
      setLoadingPrediction(false);
    }
  }, [form, canAnalyze, analysis]);

  const cancelPredict = useCallback(() => {
    predictGuardRef.current.cancel();
    setLoadingPrediction(false);
  }, []);

  // ── 3. Nemotron-Super — Intelligence Scoring ──
  const handleScore = useCallback(async () => {
    if (!analysis && !prediction) {
      setErrorScoring('Run analysis or prediction first to score the intelligence.');
      return;
    }
    const signal = scoreGuardRef.current.start();
    if (!signal) return; // already scoring — ignore the extra click
    setLoadingScoring(true);
    setErrorScoring(null);
    setScoring(null);
    try {
      const data = await apiFetch<ScoringData>('/api/intelligence/score', {
        brand_name:  form.brand_name,
        analysis:    analysis ?? {},
        prediction:  prediction ?? {},
        model: 'nvidia/nemotron-3-super-120b-a12b',
      }, 2, signal);
      setScoring(data);
      setActiveTab('scoring');
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setErrorScoring(friendlyMessage(err));
    } finally {
      scoreGuardRef.current.finish();
      setLoadingScoring(false);
    }
  }, [form, analysis, prediction]);

  const cancelScore = useCallback(() => {
    scoreGuardRef.current.cancel();
    setLoadingScoring(false);
  }, []);

  // ── 4. Forward intelligence to Strategy Engine ──
  const handleSendToStrategy = useCallback(async () => {
    if (!analysis) return;
    setLoadingSend(true);
    setSendSuccess(false);
    try {
      await apiFetch('/api/intelligence/save', {
        brand_name:    form.brand_name,
        industry:      form.industry,
        market_segment: form.market_segment,
        analysis,
        prediction:    prediction ?? null,
        scoring:       scoring ?? null,
        destination:   'strategy-engine',
      });
      setSendSuccess(true);
      setTimeout(() => setSendSuccess(false), 4000);
    } catch {
      // silently fail — not critical path
    } finally {
      setLoadingSend(false);
    }
  }, [form, analysis, prediction, scoring]);

  const hasAnyResult = Boolean(analysis || prediction || scoring);

  const TABS = [
    { id: 'trends'     as const, label: 'Trends',     icon: TrendingUp,  active: Boolean(analysis) },
    { id: 'sentiment'  as const, label: 'Sentiment',  icon: Activity,    active: Boolean(analysis?.sentiment) },
    { id: 'prediction' as const, label: 'Prediction', icon: LineChart,   active: Boolean(prediction) },
    { id: 'scoring'    as const, label: 'Scoring',    icon: Target,      active: Boolean(scoring) },
  ];

  // ── Design §03 reasoning row. Bodies come from live results where the app has
  // them; a card with no live source is chip-marked NOT CONNECTED rather than
  // filled with the design's demo copy. ──
  const leadInsight = analysis?.insights?.[0] ?? null;
  const trendCount = analysis?.trends?.length ?? null;
  const topRecommendation =
    scoring?.recommendations?.[0] ?? analysis?.market_opportunities?.[0] ?? null;

  const reasoningCards: ReasoningCard[] = [
    {
      kicker: 'WHAT HAPPENED',
      body: trendCount !== null
        ? `Analysis returned ${trendCount} market trend${trendCount === 1 ? '' : 's'} for ${form.brand_name || 'this brand'}.`
        : 'No market analysis has been run in this session, so there is nothing observed to report.',
      ...(trendCount === null ? { note: 'not-connected' as const } : {}),
    },
    {
      kicker: 'WHY IT MATTERS',
      body: analysis?.sentiment?.label && Number.isFinite(analysis.sentiment.overall_score)
        ? `Market sentiment reads ${analysis.sentiment.label} at ${(analysis.sentiment.overall_score * 100).toFixed(0)} on a −100…+100 scale.`
        : 'Sentiment has not been computed, so the significance of the signals is not established.',
      ...(analysis?.sentiment ? {} : { note: 'not-connected' as const }),
    },
    {
      kicker: 'WHAT WE RECOMMEND',
      body: topRecommendation
        ?? 'No recommendation has been produced — run Scoring (Nemotron) or Analysis to generate one.',
      ...(topRecommendation ? {} : { note: 'not-connected' as const }),
    },
  ];

  // MODEL NAMES REMOVED (2026-09-21). These three labels named specific models
  // to the user, and two of the three are DEAD:
  //   deepseek-v3.2   HTTP 404 — the id never existed on this provider
  //   gpt-oss-120b    HTTP 410 Gone on NVIDIA (EOL 2026-09-03)
  //
  // The request bodies that pinned those ids were removed on 2026-09-20; these
  // display strings were missed, so the page went on advertising them. The
  // server now chooses per role and falls back across providers, so no fixed
  // label here can stay true. Name the STAGE, which does not change.
  const modelsReasoning = [
    loadingAnalysis   ? 'market analysis'  : null,
    loadingPrediction ? 'prediction'       : null,
    loadingScoring    ? 'scoring'          : null,
  ].filter(Boolean) as string[];

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="INTELLIGENCE SYSTEM"
          route="/intelligence"
          title="Intelligence Hub"
          status={
            modelsReasoning.length > 0
              ? { text: 'MODELS REASONING', tone: 'warning' }
              : hasAnyResult
                ? { text: 'RESULTS LOADED', tone: 'success' }
                : { text: 'IDLE', tone: 'neutral' }
          }
        />

        {/* ── Pipeline strip (§03). No backend contract drives stage state (§02),
             so the literal is chip-marked rather than implying live state. ── */}
        <section aria-label="Processing pipeline" className="flex flex-wrap items-center gap-3">
          <PipelineStrip reachedThrough="RECOMMENDATION" />
          <FigureNote kind="not-connected" prefix="PIPELINE STAGE" />
        </section>

        {/* ── Model-state note ── */}
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
          {modelsReasoning.length > 0
            ? `Reasoning now — ${modelsReasoning.join(' · ')}`
            : 'Analysis, prediction and scoring are available. None running.'}
        </p>

        {/* ── Reasoning row (§03) ── */}
        <ReasoningCardSet cards={reasoningCards} />

        {/* ── Lead insight callout (§03) ── */}
        <MaaCard highlighted={Boolean(leadInsight)} className="flex flex-col gap-2">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            Lead insight
          </p>
          {leadInsight ? (
            <p className="text-[13px] leading-relaxed text-maa-72">{leadInsight}</p>
          ) : (
            <p className="text-[13px] leading-relaxed text-maa-45">
              <NotComputed /> No insight has been generated yet.
            </p>
          )}
        </MaaCard>

        {/* ── Honesty callout (§03) ── */}
        <MaaCard muted className="flex flex-col gap-2">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            What the system does not know
          </p>
          <ul className="list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-maa-55">
            <li>Signal volume and signal-class distribution are not tracked — no counted signal feed exists behind this screen.</li>
            <li>The pipeline strip above is illustrative; live stage state is unavailable.</li>
            <li>Every result below is produced live by a language model from the parameters you enter — it is not a measurement of your market.</li>
            <li>Nothing is persisted between sessions unless you send it to the Strategy Engine.</li>
          </ul>
        </MaaCard>

        {/* ── Input Panel ── */}
        <MaaCard className="flex flex-col gap-5">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
            Intelligence Parameters — Brand + Market + Competitors
          </h2>
          {profileLoading && (
            <p className="font-mono text-[10px] text-maa-45">Loading your brand profile…</p>
          )}
          <div className="grid grid-cols-3 gap-4 maa-md:grid-cols-1">
            {[
              { k: 'brand_name',     label: 'Brand Name',        placeholder: 'Your brand name',                  fromProfile: !!profile.brand_name },
              { k: 'industry',       label: 'Industry / Niche',   placeholder: 'e.g. Luxury Fashion, SaaS, F&B…', fromProfile: !!profile.industry },
              { k: 'market_segment', label: 'Market Segment',     placeholder: 'e.g. UAE premium consumers, SMEs…', fromProfile: false },
            ].map(({ k, label, placeholder, fromProfile }) => (
              <MaaField
                key={k}
                label={label}
                hint={fromProfile ? 'Auto-loaded from your brand profile' : undefined}
                value={(form as Record<string, string>)[k]}
                onChange={e => set(k, e.target.value)}
                placeholder={placeholder}
                inputClassName={fromProfile ? 'border-maa-accent' : ''}
              />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4 maa-md:grid-cols-1">
            <MaaField
              label="Competitor URLs (comma-separated)"
              value={form.competitor_urls}
              onChange={e => set('competitor_urls', e.target.value)}
              placeholder="e.g. competitor1.com, competitor2.ae"
            />
            <MaaField
              label="Keywords to Monitor (comma-separated)"
              value={form.keywords}
              onChange={e => set('keywords', e.target.value)}
              placeholder="e.g. luxury, sustainable, UAE market..."
            />
          </div>

          {/* ── Action buttons ── */}
          <div className="flex flex-wrap items-center gap-3">
            {/* 1. DeepSeek Analysis */}
<AtuCost feature="intelligence" />
            <MaaButton onClick={handleAnalyze} disabled={loadingAnalysis} className="gap-2">
              {loadingAnalysis
                ? <><Sparkles size={14} className="animate-spin" aria-hidden="true" />Analyzing Market...</>
                : <><Globe size={14} aria-hidden="true" />Analyze Market (DeepSeek)</>}
            </MaaButton>
            {loadingAnalysis && (
              <MaaButton variant="ghost" size="sm" onClick={cancelAnalyze}>Cancel</MaaButton>
            )}

            {/* 2. GPT-OSS Prediction */}
            <MaaButton variant="ghost" onClick={handlePredict} disabled={loadingPrediction} className="gap-2">
              {loadingPrediction
                ? <><Sparkles size={14} className="animate-spin" aria-hidden="true" />Predicting...</>
                : <><LineChart size={14} aria-hidden="true" />Predict Growth (GPT-OSS)</>}
            </MaaButton>
            {loadingPrediction && (
              <MaaButton variant="ghost" size="sm" onClick={cancelPredict}>Cancel</MaaButton>
            )}

            {/* 3. Nemotron Scoring */}
            <MaaButton
              variant="ghost"
              onClick={handleScore}
              disabled={loadingScoring || (!analysis && !prediction)}
              className="gap-2"
            >
              {loadingScoring
                ? <><Sparkles size={14} className="animate-spin" aria-hidden="true" />Scoring...</>
                : <><Target size={14} aria-hidden="true" />Score Intelligence (Nemotron)</>}
            </MaaButton>
            {loadingScoring && (
              <MaaButton variant="ghost" size="sm" onClick={cancelScore}>Cancel</MaaButton>
            )}

            {/* Reset */}
            {hasAnyResult && (
              <MaaButton
                variant="ghost"
                aria-label="Reset all intelligence results"
                title="Reset all intelligence results"
                onClick={() => { setAnalysis(null); setPrediction(null); setScoring(null); setErrorAnalysis(null); setErrorPrediction(null); setErrorScoring(null); }}
              >
                <RefreshCw size={16} aria-hidden="true" />
              </MaaButton>
            )}

            {/* Send to Strategy Engine */}
            {analysis && (
              <MaaButton
                variant="ghost"
                onClick={handleSendToStrategy}
                disabled={loadingSend}
                className="ml-auto gap-2 border-maa-accent text-maa-success"
              >
                {loadingSend
                  ? <><Sparkles size={14} className="animate-spin" aria-hidden="true" />Sending...</>
                  : sendSuccess
                    ? <><CheckCircle size={14} aria-hidden="true" />Sent to Strategy Engine!</>
                    : <><ArrowRight size={14} aria-hidden="true" />Send to Strategy Engine</>}
              </MaaButton>
            )}
          </div>
        </MaaCard>

        {/* ── Error messages ── */}
        {([
          [errorAnalysis, handleAnalyze],
          [errorPrediction, handlePredict],
          [errorScoring, handleScore],
        ] as const)
          .filter(([msg]) => Boolean(msg))
          .map(([msg, retry], i) => (
            <div
              key={i}
              role="alert"
              aria-live="assertive"
              className="flex items-center gap-3 rounded-maa-card border border-maa-accent bg-maa-cell px-5 py-3"
            >
              <AlertCircle size={14} className="shrink-0 text-maa-warning" aria-hidden="true" />
              <p className="text-sm text-maa-warning flex-1">{msg}</p>
              <button onClick={retry} className="shrink-0 text-xs text-maa-warning underline underline-offset-2 hover:text-white">
                Retry
              </button>
            </div>
          ))}

        {/* ── Loading hints ── */}
        {loadingAnalysis && (
          <div className="flex items-center gap-3 rounded-maa-card border border-maa bg-maa-panel px-5 py-3">
            <Sparkles size={14} className="animate-spin text-maa-accent-label" aria-hidden="true" />
            <p className="text-xs text-maa-72">Analyzing market signals, competitor landscape, and trend data… (~20 seconds)</p>
          </div>
        )}
        {loadingPrediction && (
          <div className="flex items-center gap-3 rounded-maa-card border border-maa bg-maa-panel px-5 py-3">
            <Sparkles size={14} className="animate-spin text-maa-accent-label" aria-hidden="true" />
            <p className="text-xs text-maa-72">Generating forward-looking predictions and growth scenarios… (~30 seconds)</p>
          </div>
        )}
        {loadingScoring && (
          <div className="flex items-center gap-3 rounded-maa-card border border-maa bg-maa-panel px-5 py-3">
            <Sparkles size={14} className="animate-spin text-maa-accent-label" aria-hidden="true" />
            <p className="text-xs text-maa-72">nemotron-super-120b scoring intelligence quality across multiple dimensions… (~15 seconds)</p>
          </div>
        )}

        {/* ── Results Panel ── */}
        {hasAnyResult && (
          <div className="flex flex-col gap-5">
            {/* Section tabs */}
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Intelligence result sections">
              {TABS.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  disabled={!tab.active}
                  className={`flex items-center gap-2 rounded-maa-control border px-5 py-2.5 font-mono text-[10px] uppercase tracking-[0.16em] transition-all ${
                    !tab.active
                      ? 'cursor-not-allowed border-maa bg-maa-cell text-maa-38'
                      : activeTab === tab.id
                        ? 'maa-on border-maa-accent text-maa-accent-label'
                        : 'border-maa bg-maa-panel text-maa-55 hover:text-white'
                  }`}
                >
                  <tab.icon size={12} aria-hidden="true" />{tab.label}
                  {tab.active && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-maa-accent" aria-hidden="true" />}
                </button>
              ))}
            </div>

            {/* ── Trends Tab ── */}
            {activeTab === 'trends' && analysis && (
              <div className="grid grid-cols-12 gap-5 maa-md:grid-cols-1">
                {/* Trends list */}
                <MaaCard className="col-span-7 maa-md:col-span-1">
                  <div className="mb-5 flex items-center gap-3">
                    <TrendingUp size={14} className="text-maa-accent-label" aria-hidden="true" />
                    <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">Top Market Trends</h3>
                  </div>
                  {(analysis.trends ?? []).length === 0 && (
                    <p className="text-sm text-maa-45">No trend data returned — check backend response.</p>
                  )}
                  <div className="flex flex-col gap-3">
                    {(analysis.trends ?? []).map((trend, i) => (
                      <div key={i} className="rounded-maa-control border border-maa bg-maa-cell p-4">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span className={`font-mono text-xs ${trendTone(trend.direction)}`} aria-hidden="true">
                              {trend.direction === 'up' ? '↑' : trend.direction === 'down' ? '↓' : '→'}
                            </span>
                            <p className="font-sora text-sm text-white">{trend.name}</p>
                            {trend.category && (
                              <span className="rounded-maa-chip border border-maa px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">{trend.category}</span>
                            )}
                          </div>
                          <span className="font-mono text-sm text-maa-accent-label">{trend.score}</span>
                        </div>
                        <div className="mb-2 h-1 rounded-full bg-maa-cell">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.min(trend.score, 100)}%`,
                              backgroundColor: trendBar(trend.direction),
                            }}
                          />
                        </div>
                        <p className="text-xs leading-relaxed text-maa-55">{trend.description}</p>
                      </div>
                    ))}
                  </div>
                </MaaCard>

                {/* Insights + Gaps */}
                <div className="col-span-5 flex flex-col gap-4 maa-md:col-span-1">
                  {/* Market insights */}
                  {(analysis.insights ?? []).length > 0 && (
                    <MaaCard>
                      <div className="mb-4 flex items-center gap-2">
                        <Eye size={13} className="text-maa-accent-label" aria-hidden="true" />
                        <h4 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">AI Insights</h4>
                      </div>
                      <div className="flex flex-col gap-2">
                        {analysis.insights.map((insight, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-maa-72">
                            <span className="shrink-0 text-maa-accent-label" aria-hidden="true">◆</span>
                            <p className="leading-relaxed">{insight}</p>
                          </div>
                        ))}
                      </div>
                    </MaaCard>
                  )}
                  {/* Competitor gaps */}
                  {(analysis.competitor_gaps ?? []).length > 0 && (
                    <MaaCard>
                      <div className="mb-4 flex items-center gap-2">
                        <Shield size={13} className="text-maa-success" aria-hidden="true" />
                        <h4 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-success">Competitor Gaps</h4>
                      </div>
                      <ol className="flex flex-col gap-2">
                        {analysis.competitor_gaps.map((gap, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs text-maa-72">
                            <span className="shrink-0 font-mono text-maa-success">{i + 1}.</span>
                            <p className="leading-relaxed">{gap}</p>
                          </li>
                        ))}
                      </ol>
                    </MaaCard>
                  )}
                  {/* Market opportunities */}
                  {(analysis.market_opportunities ?? []).length > 0 && (
                    <MaaCard>
                      <div className="mb-4 flex items-center gap-2">
                        <Zap size={13} className="text-maa-accent-label" aria-hidden="true" />
                        <h4 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">Market Opportunities</h4>
                      </div>
                      <ol className="flex flex-col gap-2">
                        {analysis.market_opportunities.map((opp, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs text-maa-72">
                            <span className="shrink-0 font-mono text-maa-accent-label">{i + 1}.</span>
                            <p className="leading-relaxed">{opp}</p>
                          </li>
                        ))}
                      </ol>
                    </MaaCard>
                  )}
                </div>
              </div>
            )}

            {/* ── Sentiment Tab ── */}
            {activeTab === 'sentiment' && analysis?.sentiment && (
              <div className="grid grid-cols-2 gap-5 maa-md:grid-cols-1">
                {/* Overall score gauge */}
                <MaaCard>
                  <h3 className="mb-5 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">Overall Market Sentiment</h3>
                  <div className="mb-6 flex items-center gap-6">
                    <div
                      className="flex h-24 w-24 items-center justify-center rounded-full border-4"
                      style={{ borderColor: sentimentColor(analysis.sentiment.overall_score) }}
                    >
                      <span className="font-sora text-2xl text-white">
                        {analysis.sentiment.overall_score > 0 ? '+' : ''}{(analysis.sentiment.overall_score * 100).toFixed(0)}
                      </span>
                    </div>
                    <div>
                      <p className="font-sora text-2xl" style={{ color: sentimentColor(analysis.sentiment.overall_score) }}>
                        {analysis.sentiment.label}
                      </p>
                      <p className="mt-1 text-xs text-maa-45">Market sentiment score for {form.brand_name || 'your brand'}</p>
                    </div>
                  </div>
                  {/* Breakdown bars */}
                  {Object.entries(analysis.sentiment.breakdown ?? {}).length > 0 && (
                    <div className="flex flex-col gap-3">
                      {Object.entries(analysis.sentiment.breakdown).map(([key, val]) => (
                        <div key={key}>
                          <div className="mb-1 flex items-center justify-between">
                            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{key.replace(/_/g, ' ')}</p>
                            <p className="font-mono text-xs text-maa-72">{typeof val === 'number' ? `${(val * 100).toFixed(0)}%` : String(val)}</p>
                          </div>
                          {typeof val === 'number' && (
                            <div className="h-1.5 rounded-full bg-maa-cell">
                              <div className="h-full rounded-full" style={{ width: `${Math.abs(val) * 100}%`, backgroundColor: sentimentColor(val) }} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </MaaCard>
                {/* Key themes */}
                <MaaCard>
                  <h3 className="mb-5 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">Key Sentiment Themes</h3>
                  {(analysis.sentiment.key_themes ?? []).length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {analysis.sentiment.key_themes!.map((theme, i) => (
                        <span key={i} className="rounded-maa-chip border border-maa-accent px-3 py-1.5 text-xs text-maa-accent-label">
                          {theme}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-maa-38">No key themes extracted.</p>
                  )}
                </MaaCard>
              </div>
            )}

            {/* ── Prediction Tab ── */}
            {activeTab === 'prediction' && prediction && (
              <div className="flex flex-col gap-5">
                <div className="grid grid-cols-2 gap-4 maa-md:grid-cols-1">
                  {(prediction.predictions ?? []).map((p, i) => (
                    <MaaCard key={i}>
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h4 className="font-sora text-sm text-white">{p.metric}</h4>
                        <span className="rounded-maa-chip border border-maa-accent px-2 py-0.5 font-mono text-[9px] text-maa-accent-label">
                          {p.confidence}% confidence
                        </span>
                      </div>
                      <div className="mb-3 flex items-center gap-4">
                        <div className="text-center">
                          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Current</p>
                          <p className="font-sora text-lg text-maa-62">{p.current}</p>
                        </div>
                        <ArrowRight size={16} className="shrink-0 text-maa-accent-label" aria-hidden="true" />
                        <div className="text-center">
                          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Predicted</p>
                          <p className="font-sora text-lg text-maa-success">{p.predicted}</p>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-maa-55">{p.reasoning}</p>
                      <div className="mt-2 h-1.5 rounded-full bg-maa-cell">
                        <div className="h-full rounded-full bg-maa-accent" style={{ width: `${p.confidence}%` }} />
                      </div>
                    </MaaCard>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-4 maa-md:grid-cols-1">
                  {(prediction.opportunities ?? []).length > 0 && (
                    <MaaCard>
                      <h4 className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-success">Forward Opportunities</h4>
                      <ol>
                        {prediction.opportunities.map((o, i) => (
                          <li key={i} className="mb-2 flex items-start gap-2 text-xs text-maa-72">
                            <span className="shrink-0 font-mono text-maa-success">{i + 1}.</span>
                            <p>{o}</p>
                          </li>
                        ))}
                      </ol>
                    </MaaCard>
                  )}
                  {(prediction.threats ?? []).length > 0 && (
                    <MaaCard>
                      <h4 className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-warning">Predicted Threats</h4>
                      <ol>
                        {prediction.threats.map((t, i) => (
                          <li key={i} className="mb-2 flex items-start gap-2 text-xs text-maa-72">
                            <span className="shrink-0 font-mono text-maa-warning">{i + 1}.</span>
                            <p>{t}</p>
                          </li>
                        ))}
                      </ol>
                    </MaaCard>
                  )}
                </div>
              </div>
            )}

            {/* ── Scoring Tab ── */}
            {activeTab === 'scoring' && scoring && (
              <div className="grid grid-cols-12 gap-5 maa-md:grid-cols-1">
                {/* Score card */}
                <MaaCard className="col-span-4 flex flex-col items-center justify-center maa-md:col-span-1">
                  <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">Nemotron Intelligence Score</p>
                  <div
                    className="mb-4 flex h-28 w-28 items-center justify-center rounded-full border-4"
                    style={{ borderColor: gradeColor(scoring.grade) }}
                  >
                    <p className="font-sora text-4xl" style={{ color: gradeColor(scoring.grade) }}>{scoring.grade}</p>
                  </div>
                  <p className="mb-1 font-sora text-3xl text-white">
                    {scoring.overall_score.toFixed(1)}<span className="text-lg text-maa-38">/10</span>
                  </p>
                  <p className="font-mono text-[9px] text-maa-38">{scoring.confidence}% model confidence</p>
                </MaaCard>

                {/* Dimensions */}
                <MaaCard className="col-span-4 maa-md:col-span-1">
                  <h4 className="mb-4 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">Intelligence Dimensions</h4>
                  <div className="flex flex-col gap-3">
                    {(scoring.dimensions ?? []).map((dim, i) => (
                      <div key={i}>
                        <div className="mb-1 flex justify-between">
                          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-55">{dim.label}</p>
                          <p className="font-mono text-xs text-maa-accent-label">{dim.score.toFixed(1)}</p>
                        </div>
                        <div className="h-1.5 rounded-full bg-maa-cell">
                          <div className="h-full rounded-full bg-maa-accent" style={{ width: `${(dim.score / 10) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </MaaCard>

                {/* Recommendations */}
                <MaaCard className="col-span-4 maa-md:col-span-1">
                  <h4 className="mb-4 flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                    <Database size={11} aria-hidden="true" />Nemotron Recommendations
                  </h4>
                  <ol className="flex flex-col gap-2">
                    {(scoring.recommendations ?? []).map((rec, i) => (
                      <li key={i} className="flex items-start gap-2 rounded-maa-control border border-maa bg-maa-cell p-3 text-xs text-maa-72">
                        <span className="shrink-0 font-mono text-maa-accent-label">{i + 1}.</span>
                        <p className="leading-relaxed">{rec}</p>
                      </li>
                    ))}
                  </ol>
                </MaaCard>
              </div>
            )}
          </div>
        )}

        {/* ── Default placeholder ── */}
        {!hasAnyResult && !loadingAnalysis && !loadingPrediction && !loadingScoring && (
          <MaaCard className="p-10 text-center">
            <BarChart3 size={40} className="mx-auto mb-4 text-maa-38" aria-hidden="true" />
            <p className="font-mono text-sm text-maa-45">
              Enter brand and market details above, then run Analysis, Prediction, or Scoring
            </p>
            <div className="mt-6 flex items-center justify-center gap-6 maa-sm:flex-col">
              {[
                { label: 'DeepSeek', sub: 'Market Analysis', color: 'text-maa-accent-label' },
                { label: 'GPT-OSS', sub: 'Growth Prediction', color: 'text-maa-success' },
                { label: 'Nemotron-Super', sub: 'Intelligence Scoring', color: 'text-maa-violet-text' },
              ].map((m, i) => (
                <div key={i} className="flex flex-col items-center gap-1">
                  <span className={`font-mono text-xs uppercase tracking-[0.16em] ${m.color}`}>{m.label}</span>
                  <span className="text-[9px] text-maa-38">{m.sub}</span>
                </div>
              ))}
            </div>
          </MaaCard>
        )}

      </div>
    </div>
  );
}
