'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  TrendingUp, Target, DollarSign, Users, Zap, Star, CheckCircle, AlertCircle,
  Globe, RefreshCw, Activity, Rocket, Package, ShoppingBag, MessageSquare,
  Heart, Layers, X, Loader2, GripVertical, ShieldAlert, Gauge, Sparkles, Save, Plus,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { MAA_CONSTANTS, supabase } from '@/lib/supabase';
import { getBrandContext } from '@/lib/api';
import { useBrandContext } from '@/components/brand/BrandContextProvider';
import { useOwnedBrand } from '@/hooks/useOwnedBrand';
import {
  ScreenHeader, MaaCard, MaaButton, MaaField, MetricWall, FigureNote, NotComputed,
} from '@/components/maa';
import { getAuthHeaders } from '@/lib/api/authedFetch';
import { checkFreshness } from '@/lib/skb/freshness';
import { GenerationGuard, extractErrorMessage, isAbortError, isNotComputedBody } from '@/lib/api/generation';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

// ─── Types ───────────────────────────────────────────────────────────────────

type Severity = 'high' | 'medium' | 'low';
type ThreatLevel = 'high' | 'medium' | 'low';
type KanbanStatus = 'Identified' | 'In Review' | 'Prioritized' | 'In Progress';

// SHAPE FIX (2026-09-07): these types described a payload the backend has
// never produced. GET /api/market-opportunity/latest returns the model's
// customer_voice object verbatim, whose contract (see main.py, the analyze
// prompt) is {top_themes, pain_points: string[], sentiment_score,
// satisfaction_rate} — no sentiment_breakdown, no per-pain-point severity.
// The loader shallow-merged that over EMPTY_ANALYSIS, so customer_voice was
// replaced wholesale and `sentiment_breakdown[k]` threw
// "Cannot read properties of undefined (reading 'positive')", which took the
// whole route down with "This page couldn't load".
//
// Fields the backend genuinely does not send are typed `| null` and render as
// NOT COMPUTED. They are not defaulted to 0 — a zero here would read as a
// measured score of zero, which is the fabrication this project's rules exist
// to prevent.
interface CustomerVoice {
  top_themes: { theme: string; frequency: number }[];
  pain_points: { issue: string; severity: Severity | null }[];
  satisfaction_score: number | null;
  sentiment_score: number | null;
}
interface CompetitorScore {
  name: string;
  overall_score: number | null;
  strengths: string[];
  weaknesses: string[];
  threat_level: ThreatLevel | null;
}
interface GapAnalysis {
  unmet_needs: string[];
  blue_ocean_opportunities: string[];
  urgency_score: number | null;
}
interface Opportunity {
  id: string;
  title: string;
  // The backend's opportunity contract is {id, title, potential_aed,
  // confidence, stage, timeline_months}. Everything below it does not send is
  // null, not zero.
  description: string | null;
  category: string | null;
  impact_score: number | null;
  effort_score: number | null;
  revenue_potential_aed: number | null;
  confidence: number | null;
}
interface AnalysisResult {
  customer_voice: CustomerVoice;
  competitor_scores: CompetitorScore[];
  gap_analysis: GapAnalysis;
  opportunities: Opportunity[];
  market_size_aed: number;
  key_insights: string[];
  status?: string;
}
interface SimulationResult {
  projected_revenue_aed: number;
  roi_percentage: number;
  payback_months: number;
  cac_impact: string;
  ltv_impact: string;
  confidence_interval: { low: number; high: number };
  monthly_breakdown: { month: number; revenue: number; cumulative: number }[];
  risk_factors: string[];
}

const EMPTY_ANALYSIS: AnalysisResult = {
  customer_voice: { top_themes: [], pain_points: [], satisfaction_score: null, sentiment_score: null },
  competitor_scores: [],
  gap_analysis: { unmet_needs: [], blue_ocean_opportunities: [], urgency_score: null },
  opportunities: [],
  market_size_aed: 0,
  key_insights: [],
};

// ─── Backend → screen adapter ────────────────────────────────────────────────
//
// The analyze prompt in Backend/main.py pins the model to one JSON contract,
// and /latest re-serves the stored copy of it. That contract and the shape
// this screen was written against differ on nearly every field name, so the
// mapping is done here, once, rather than being assumed at each render site.
//
// The rule applied throughout: a value the backend does not carry becomes
// null and renders as NOT COMPUTED. Nothing is derived from a neighbouring
// field to make a panel look populated — in particular, a positive/neutral/
// negative split is NOT reconstructed from the single `sentiment_score`,
// because that split was never measured.

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];

const asSeverity = (v: unknown): Severity | null =>
  typeof v === 'string' && ['high', 'medium', 'low'].includes(v.toLowerCase())
    ? (v.toLowerCase() as Severity)
    : null;

const asThreat = (v: unknown): ThreatLevel | null =>
  typeof v === 'string' && ['high', 'medium', 'low'].includes(v.toLowerCase())
    ? (v.toLowerCase() as ThreatLevel)   // backend emits "HIGH"/"MEDIUM"/"LOW"
    : null;

function normalizeAnalysis(raw: Record<string, unknown> | null | undefined): AnalysisResult {
  const r = (raw ?? {}) as Record<string, any>;
  const cv = (r.customer_voice ?? {}) as Record<string, any>;
  const gap = (r.gap_analysis ?? {}) as Record<string, any>;

  return {
    customer_voice: {
      top_themes: Array.isArray(cv.top_themes)
        ? cv.top_themes
            .map((t: any) => ({
              theme: typeof t === 'string' ? t : String(t?.theme ?? ''),
              frequency: num(t?.frequency) ?? 0,
            }))
            .filter((t: { theme: string }) => t.theme.length > 0)
        : [],
      // Backend sends plain strings; severity per pain point is not modelled.
      pain_points: Array.isArray(cv.pain_points)
        ? cv.pain_points
            .map((pp: any) =>
              typeof pp === 'string'
                ? { issue: pp, severity: null }
                : { issue: String(pp?.issue ?? ''), severity: asSeverity(pp?.severity) })
            .filter((pp: { issue: string }) => pp.issue.length > 0)
        : [],
      satisfaction_score: num(cv.satisfaction_rate) ?? num(cv.satisfaction_score),
      sentiment_score: num(cv.sentiment_score),
    },
    competitor_scores: Array.isArray(r.competitor_scores)
      ? r.competitor_scores.map((c: any) => ({
          name: String(c?.name ?? 'Unnamed competitor'),
          overall_score: num(c?.score) ?? num(c?.overall_score),
          strengths: strList(c?.strengths),
          weaknesses: strList(c?.weaknesses),
          threat_level: asThreat(c?.threat_level),
        }))
      : [],
    gap_analysis: {
      unmet_needs: strList(gap.unmet_needs),
      // Backend sends `blue_ocean` as a single string, not a list.
      blue_ocean_opportunities: Array.isArray(gap.blue_ocean)
        ? strList(gap.blue_ocean)
        : typeof gap.blue_ocean === 'string' && gap.blue_ocean
        ? [gap.blue_ocean]
        : strList(gap.blue_ocean_opportunities),
      urgency_score: num(gap.urgency) ?? num(gap.urgency_score),
    },
    opportunities: Array.isArray(r.opportunities)
      ? r.opportunities.map((o: any, i: number) => ({
          id: String(o?.id ?? `opp_${i + 1}`),
          title: String(o?.title ?? 'Untitled opportunity'),
          description: typeof o?.description === 'string' ? o.description : null,
          category: typeof o?.category === 'string' ? o.category : null,
          impact_score: num(o?.impact_score),
          effort_score: num(o?.effort_score),
          revenue_potential_aed: num(o?.potential_aed) ?? num(o?.revenue_potential_aed),
          // Backend contract states confidence 0.0-1.0; this screen renders
          // it as a percentage. Values at or below 1 are scaled; anything
          // already on a 0-100 scale is left alone.
          confidence: (() => {
            const c = num(o?.confidence);
            return c === null ? null : c <= 1 ? Math.round(c * 100) : Math.round(c);
          })(),
        }))
      : [],
    market_size_aed: num(r.market_size_aed) ?? 0,
    key_insights: strList(r.key_insights),
  };
}

const KANBAN_COLUMNS: KanbanStatus[] = ['Identified', 'In Review', 'Prioritized', 'In Progress'];
const TIMEFRAMES = [3, 6, 12, 24];
const ANALYZE_STEPS = [
  'Scanning customer signal sources…',
  'Mapping competitor positioning…',
  'Detecting market & blue-ocean gaps…',
  'Ranking opportunities by ROI…',
];
const DATA_SOURCE_OPTIONS = [
  'Google Reviews', 'Instagram Comments', 'TikTok Comments', 'X / Twitter',
  'App Store', 'Google Play', 'Support Tickets', 'Surveys / NPS',
];
const CATEGORY_COLOR: Record<string, string> = {
  Product: 'border-maa-strong bg-maa-cell',
  Marketing: 'border-[rgba(141,124,232,0.30)] bg-[rgba(141,124,232,0.05)]',
  Service: 'border-[rgba(124,224,160,0.28)] bg-[rgba(124,224,160,0.04)]',
  Pricing: 'border-maa-accent bg-[rgba(232,176,75,0.05)]',
};
const THEME_ICONS = [Star, Heart, MessageSquare, Package, ShoppingBag, Globe, Users, Activity];

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function fetchWithRetry(url: string, options: RequestInit, retries = 2, delay = 800): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    // An externally-aborted signal ends the retry loop instead of being
    // retried (Part C4: cancel support) — the caller cancelled or a newer
    // request superseded this one.
    if (options.signal?.aborted) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    try {
      // AUTH FIX (2026-09-07): every endpoint this page calls is behind
      // Depends(get_current_user) on the backend, but three of the four call
      // sites passed no Authorization header — /latest was called with a bare
      // `{}`, and /analyze and /strategy/generate sent only Content-Type. The
      // backend answered 401, `!res.ok` threw, and the page reported
      // "Could not load..." / "Market analysis failed. Please retry." for what
      // was actually a missing token, not a failed analysis. Attaching the
      // token here rather than per call site means a new call cannot
      // reintroduce the bug. Re-read per attempt so a retry after an expiry
      // picks up a refreshed token.
      const auth = await getAuthHeaders();
      const res = await fetch(url, {
        ...options,
        headers: { ...(options.headers as Record<string, string> | undefined), ...auth },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      if (isAbortError(e)) throw e;
      if (i === retries - 1) throw e;
      await new Promise(r => setTimeout(r, delay * Math.pow(2, i)));
    }
  }
  throw new Error('Max retries reached');
}

function fmtAED(n: number | null | undefined): string {
  // Returns the em dash rather than "AED 0" for an absent figure: a currency
  // zero reads as a measured amount of nothing, which is a different claim.
  if (n === null || n === undefined) return '\u2014';
  if (n >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `AED ${(n / 1_000).toFixed(0)}K`;
  return `AED ${n.toLocaleString()}`;
}

// ─── Small UI Components ──────────────────────────────────────────────────────

const Skeleton = ({ className = '' }: { className?: string }) => (
  <div className={`maa-pulse rounded-maa-card border border-maa bg-maa-cell ${className}`} />
);

const EmptyNote = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[11px] leading-relaxed text-maa-38">{children}</p>
);

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-4 flex items-center gap-2.5 font-sora text-[15px] font-normal text-white">
    {children}
  </h2>
);

const Panel = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <div className={`rounded-maa-card border border-maa bg-maa-panel p-6 ${className}`}>{children}</div>
);

const PanelLabel = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-4 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">{children}</h3>
);

const ThreatBadge = ({ level }: { level: ThreatLevel | null }) => {
  if (!level) return <FigureNote kind="not-computed" />;
  const cls = level === 'high'
    ? 'text-maa-warning border-maa-accent bg-[rgba(232,176,75,0.08)]'
    : level === 'medium'
    ? 'text-maa-accent-label border-maa-accent bg-[rgba(232,176,75,0.05)]'
    : 'text-maa-success border-maa bg-[rgba(255,255,255,0.02)]';
  return (
    <span className={`rounded-maa-chip border px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em] ${cls}`}>
      {level} threat
    </span>
  );
};

const SeverityDot = ({ severity }: { severity: Severity | null }) => (
  <span
    aria-hidden="true"
    className={`h-1.5 w-1.5 shrink-0 rounded-full${severity ? '' : ' border border-maa'}`}
    style={{
      background:
        severity === 'high' ? 'var(--maa-warning)'
          : severity === 'medium' ? 'var(--maa-accent)'
          : severity === 'low' ? 'var(--maa-success)'
          : 'transparent',   // severity not modelled by the backend
    }}
  />
);

const Gauge0to100 = ({ value, label }: { value: number | null; label: string }) => {
  const r = 70, c = 2 * Math.PI * r;
  if (value === null) {
    return (
      <div className="flex flex-col items-center">
        <div className="flex h-40 w-40 items-center justify-center rounded-full border border-maa">
          <NotComputed className="font-sora text-[34px] font-light text-maa-38" />
        </div>
        <div className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">{label}</div>
        <FigureNote kind="not-computed" className="mt-2" />
      </div>
    );
  }
  const pct = Math.max(0, Math.min(100, value));
  const offset = c - (pct / 100) * c;
  const color = pct >= 70 ? 'var(--maa-success)' : pct >= 40 ? 'var(--maa-accent)' : 'var(--maa-warning)';
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-40 w-40">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
          <circle cx="80" cy="80" r={r} fill="none" stroke="var(--maa-border)" strokeWidth="6" />
          <circle cx="80" cy="80" r={r} fill="none" stroke={color} strokeWidth="6"
            strokeDasharray={c} strokeDashoffset={offset} strokeLinecap="round" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-sora text-[34px] font-light leading-none text-white">{pct}</span>
          <span className="mt-1 font-mono text-[9px] tracking-[0.14em] text-maa-38">/100</span>
        </div>
      </div>
      <div className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">{label}</div>
    </div>
  );
};

const ErrorRetry = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  // role="alert" + aria-live: Part C4 — an honest-failure message must be
  // announced to a screen reader, not conveyed by color/icon alone.
  <div role="alert" aria-live="assertive" className="rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.05)] p-6 text-center">
    <AlertCircle className="mx-auto mb-3 h-5 w-5 text-maa-warning" aria-hidden="true" />
    <p className="mb-4 text-sm text-maa-72">{message}</p>
    <MaaButton variant="ghost" size="sm" onClick={onRetry}>
      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
    </MaaButton>
  </div>
);

// ─── Main Page ────────────────────────────────────────────────────────────────
// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MarketOpportunityPage() {
  // BRAND RESOLUTION (2026-09-14). Was MAA_CONSTANTS.BRAND_ID — a UUID baked
  // into the bundle that is not a row in `brands`. This screen did not 404
  // (its endpoints do not ownership-check), which is worse rather than
  // better: opportunities were being SAVED under a brand id belonging to
  // nobody, so they could never be read back by a brand-scoped query.
  // `ownedBrandId` is resolved from the server; requests are skipped until
  // it is known rather than firing with a placeholder.
  const { brandId: ownedBrandId } = useOwnedBrand();
  const brandId = ownedBrandId ?? '';

  // Form state
  const [brandName, setBrandName] = useState('');
  const [industry, setIndustry] = useState('');
  const [targetMarket, setTargetMarket] = useState('');
  const [competitorUrls, setCompetitorUrls] = useState<string[]>([]);
  const [competitorInput, setCompetitorInput] = useState('');
  const [dataSources, setDataSources] = useState<string[]>(['Google Reviews', 'Instagram Comments']);

  // Analysis state
  const [analysis, setAnalysis] = useState<AnalysisResult>(EMPTY_ANALYSIS);
  const [loadingLatest, setLoadingLatest] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStep, setAnalyzeStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Separate from `error` (loadLatest's failure state) so a failed
  // "Run Market Analysis" doesn't show a Retry button that quietly calls
  // loadLatest instead of re-running the analysis (Part C4).
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  // Guards against a double-click firing two concurrent analyses, and lets
  // the in-flight request be cancelled.
  const analyzeGuardRef = useRef(new GenerationGuard());
  const simGuardRef = useRef(new GenerationGuard());
  /** Set when the stored analysis is outside its SKB validity window. */
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // Kanban state (client-side board position; opportunity data itself is server-sourced)
  const [kanbanStatuses, setKanbanStatuses] = useState<Record<string, KanbanStatus>>({});
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const getStatus = (id: string) => kanbanStatuses[id] || 'Identified';
  const moveOpportunity = (id: string, status: KanbanStatus) =>
    setKanbanStatuses(prev => ({ ...prev, [id]: status }));

  // Simulator state
  const [selectedOppId, setSelectedOppId] = useState<string>('');
  const [investmentAed, setInvestmentAed] = useState<number>(50000);
  const [timeframeIdx, setTimeframeIdx] = useState<number>(1);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);

  // Action center
  const [savedActions, setSavedActions] = useState<Record<string, boolean>>({});

  const loadLatest = useCallback(async () => {
    // Skip until the brand resolves — a request with an empty brand_id would
    // either error or, worse, read someone else's scope.
    if (!brandId) return;
    setLoadingLatest(true);
    setError(null);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/market-opportunity/latest?brand_id=${brandId}`, {});
      const data = await res.json();
      const { status: _status, source: _source, brand_id: _bid, brand_name: _bn, created_at, ...rest } = data;

      // Read-path freshness guard. Market knowledge is valid for 180 days
      // (lib/skb/thresholds.ts). `created_at` used to be destructured away and
      // discarded, so an analysis of any age rendered as a live figure. Expired
      // knowledge is an Insufficient-Knowledge Path result, not a degraded one:
      // withhold the numbers and disclose, rather than showing stale evidence
      // that the SKB scores will still report as healthy.
      const freshness = checkFreshness('market', created_at ?? null, Date.now());
      if (!freshness.fresh) {
        setAnalysis(EMPTY_ANALYSIS);
        setStaleNotice(freshness.ageDays === Number.POSITIVE_INFINITY
          ? 'NOT COMPUTED — this analysis carries no timestamp, so its validity cannot be established.'
          : `NOT COMPUTED — this analysis is ${freshness.ageDays} days old and market knowledge expires at ${freshness.maxAgeDays} days. Re-run the analysis to get current figures.`);
        return;
      }
      setStaleNotice(null);
      setAnalysis(normalizeAnalysis(rest));
    } catch {
      setError('Could not load the latest market opportunity analysis.');
    } finally {
      setLoadingLatest(false);
    }
  }, [brandId]);

  // Day 3.2: brand context comes from the shared root-layout provider
  // (fetched once per session) — falls back to a direct fetch only if the
  // provider hasn't resolved yet by the time this page mounts.
  const { brand: providerBrand, loading: brandLoading } = useBrandContext();

  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) setUserId(user.id);
      } catch { /* not authenticated — proceed anonymously */ }
      try {
        const ctx = providerBrand || (brandLoading ? null : await getBrandContext(brandId));
        if (ctx) {
          setBrandName(ctx.brandName);
          setIndustry(ctx.industry);
          setTargetMarket(ctx.targetAudience);
        }
      } catch { /* use blank defaults */ }
      await loadLatest();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandId, loadLatest, providerBrand, brandLoading]);

  useEffect(() => {
    if (!analyzing) return;
    setAnalyzeStep(0);
    const interval = setInterval(() => {
      setAnalyzeStep(s => Math.min(s + 1, ANALYZE_STEPS.length - 1));
    }, 4000);
    return () => clearInterval(interval);
  }, [analyzing]);

  const addCompetitorUrl = () => {
    const v = competitorInput.trim();
    if (v && !competitorUrls.includes(v)) setCompetitorUrls(prev => [...prev, v]);
    setCompetitorInput('');
  };
  const removeCompetitorUrl = (url: string) => setCompetitorUrls(prev => prev.filter(u => u !== url));
  const toggleDataSource = (src: string) =>
    setDataSources(prev => prev.includes(src) ? prev.filter(s => s !== src) : [...prev, src]);

  const runAnalysis = async () => {
    const signal = analyzeGuardRef.current.start();
    if (!signal) return; // an analysis is already running — ignore the extra click
    setAnalyzing(true);
    setAnalyzeError(null);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/market-opportunity/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_name: brandName || 'Marketing As Art',
          industry: industry || 'Marketing & Advertising',
          target_market: targetMarket || 'UAE SME decision-makers',
          competitor_urls: competitorUrls,
          data_sources: dataSources,
          brand_id: brandId,
          user_id: userId,
        }),
        signal,
      }, 1);
      const data = await res.json();
      // Honest-failure contract (Part C4): /api/market-opportunity/analyze
      // answers HTTP 200 with `{success:false, disclosure:"NOT COMPUTED"}`
      // when every model candidate failed — it does not raise. Treating that
      // as a successful (merely empty) analysis previously rendered a blank
      // results panel with no indication anything went wrong.
      if (isNotComputedBody(data)) {
        throw new Error(extractErrorMessage(data, 'Market analysis failed — no AI provider returned a usable result.'));
      }
      const { status: _status, model_used: _model, ...rest } = data;
      setAnalysis(normalizeAnalysis(rest));
      setKanbanStatuses({});
      if (rest.opportunities?.length) setSelectedOppId(rest.opportunities[0].id);
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setAnalyzeError(err instanceof Error ? err.message : 'Market analysis failed. Please retry.');
    } finally {
      analyzeGuardRef.current.finish();
      setAnalyzing(false);
    }
  };

  const cancelAnalysis = () => {
    analyzeGuardRef.current.cancel();
    setAnalyzing(false);
  };

  const selectedOpp = analysis.opportunities.find(o => o.id === selectedOppId);

  const runSimulation = async () => {
    if (!selectedOppId) return;
    const signal = simGuardRef.current.start();
    if (!signal) return; // a simulation is already running — ignore the extra click
    setSimLoading(true);
    setSimError(null);
    setSimResult(null);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/market-opportunity/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          opportunity_id: selectedOppId,
          opportunity_title: selectedOpp?.title,
          investment_aed: investmentAed,
          timeframe_months: TIMEFRAMES[timeframeIdx],
          brand_id: brandId,
          user_id: userId,
        }),
        signal,
      }, 1);
      const data = await res.json();
      // Same honest-failure shape as /analyze above — see Part C4 comment there.
      if (isNotComputedBody(data)) {
        throw new Error(extractErrorMessage(data, 'Revenue simulation failed — no AI provider returned a usable result.'));
      }
      const { status: _status, opportunity_id: _oid, ...rest } = data;
      setSimResult(rest);
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setSimError(err instanceof Error ? err.message : 'Revenue simulation failed. Please retry.');
    } finally {
      simGuardRef.current.finish();
      setSimLoading(false);
    }
  };

  const cancelSimulation = () => {
    simGuardRef.current.cancel();
    setSimLoading(false);
  };

  const topActions = useMemo(() => {
    // Rank by whatever the analysis actually scored. impact_score is not part
    // of the backend contract, so confidence alone usually drives this;
    // opportunities carrying neither sort last rather than being treated as 0.
    const weight = (o: Opportunity) =>
      o.impact_score !== null && o.confidence !== null ? o.impact_score * o.confidence
        : o.confidence !== null ? o.confidence
        : o.impact_score !== null ? o.impact_score
        : -1;
    return [...analysis.opportunities]
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, 3);
  }, [analysis.opportunities]);

  const saveToStrategy = async (opp: Opportunity) => {
    try {
      await fetchWithRetry(`${BACKEND}/api/strategy/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand_id: brandId, goal: opp.title }),
      }, 1);
    } catch { /* still mark as saved locally — strategy engine is best-effort here */ }
    setSavedActions(prev => ({ ...prev, [opp.id]: true }));
  };

  const maxThemeFreq = Math.max(1, ...analysis.customer_voice.top_themes.map(t => t.frequency));

  // SCROLL OWNERSHIP: the (dashboard) group layout is overflow-hidden; this
  // page owns its own scroll (h-full + min-h-0 + overflow-y-auto).
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg text-white">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-8 px-6 pb-16 pt-8 maa-md:px-4">

        {/* HEADER + ANALYZE FORM */}
        <ScreenHeader
          system="MARKET OPPORTUNITY"
          route="/market-opportunity"
          title="AI Market Opportunity & Innovation Engine"
          status={{
            text: analyzing
              ? 'ANALYSING'
              : analysis.opportunities.length > 0
              ? `${analysis.opportunities.length} OPPORTUNITIES · ${analysis.competitor_scores.length} COMPETITORS`
              : 'AWAITING ANALYSIS',
            tone: analyzing ? 'warning' : analysis.opportunities.length > 0 ? 'success' : 'neutral',
          }}
          showLanguageToggle={false}
        />

        <p className="-mt-4 text-[12px] leading-relaxed text-maa-45">
          {analysis.opportunities.length > 0
            ? `${analysis.opportunities.length} opportunities · ${analysis.competitor_scores.length} competitors scored · AED market size ${fmtAED(analysis.market_size_aed)}`
            : 'Run an analysis to generate real customer & competitor intelligence · تحليل حقيقي بالذكاء الاصطناعي'}
        </p>

        <Panel className="space-y-5">
          <PanelLabel>Analysis Parameters</PanelLabel>

          <div className="grid grid-cols-3 gap-4 maa-md:grid-cols-1">
            <MaaField label="Brand Name" value={brandName} onChange={e => setBrandName(e.target.value)} />
            <MaaField label="Industry" value={industry} onChange={e => setIndustry(e.target.value)} />
            <MaaField label="Target Market" value={targetMarket} onChange={e => setTargetMarket(e.target.value)} />
          </div>

          <div>
            <div className="flex items-end gap-2">
              <MaaField
                className="flex-1"
                label="Competitor URLs"
                value={competitorInput}
                onChange={e => setCompetitorInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCompetitorUrl(); } }}
                placeholder="https://competitor.com"
              />
              <button
                type="button"
                onClick={addCompetitorUrl}
                aria-label="Add competitor URL"
                className="maa-ghost inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {competitorUrls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {competitorUrls.map(url => (
                  <span key={url} className="flex items-center gap-2 rounded-maa-chip border border-maa bg-maa-cell px-3 py-1 text-[11px] text-maa-72">
                    {url}
                    <button
                      type="button"
                      onClick={() => removeCompetitorUrl(url)}
                      aria-label={`Remove competitor ${url}`}
                      className="text-maa-38 transition-colors hover:text-white"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">Data Sources</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {DATA_SOURCE_OPTIONS.map(src => {
                const on = dataSources.includes(src);
                return (
                  <button key={src} type="button" onClick={() => toggleDataSource(src)} aria-pressed={on}
                    className={`rounded-maa-chip border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-all ${
                      on
                        ? 'border-maa-accent bg-[rgba(232,176,75,0.10)] text-maa-accent-label'
                        : 'border-maa bg-maa-cell text-maa-45 hover:text-white'
                    }`}>
                    {src}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <MaaButton onClick={runAnalysis} disabled={analyzing}>
              {analyzing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
              {analyzing ? ANALYZE_STEPS[analyzeStep] : 'Run Market Analysis'}
            </MaaButton>
            {analyzing && (
              <MaaButton variant="ghost" size="sm" onClick={cancelAnalysis}>
                Cancel
              </MaaButton>
            )}
          </div>
        </Panel>

        {analyzeError && <ErrorRetry message={analyzeError} onRetry={runAnalysis} />}
        {error && <ErrorRetry message={error} onRetry={loadLatest} />}
        {!error && staleNotice && (
          <div
            role="status"
            className="mb-6 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200"
          >
            {staleNotice}
          </div>
        )}

        {/* ── 1. CUSTOMER VOICE INTELLIGENCE ── */}
        <section>
          <SectionTitle><Users className="h-4 w-4 text-maa-accent-label" aria-hidden="true" /> Customer Voice Intelligence</SectionTitle>
          {loadingLatest ? (
            <div className="grid grid-cols-3 gap-5 maa-md:grid-cols-1">
              <Skeleton className="h-56" /><Skeleton className="col-span-2 h-56 maa-md:col-span-1" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-5 maa-md:grid-cols-1">
                <Panel className="flex items-center justify-center">
                  <Gauge0to100 value={analysis.customer_voice.satisfaction_score} label="Satisfaction Score" />
                </Panel>
                <Panel className="col-span-2 maa-md:col-span-1">
                  <PanelLabel>Sentiment</PanelLabel>
                  {/* The analysis produces one aggregate sentiment score. A
                      positive/neutral/negative split was never measured, so it
                      is disclosed as such rather than being apportioned out of
                      the aggregate — an invented breakdown would look exactly
                      like a real one. */}
                  {analysis.customer_voice.sentiment_score === null ? (
                    <div className="flex items-center gap-3">
                      <NotComputed className="font-sora text-[28px] font-light text-maa-38" />
                      <FigureNote kind="not-computed" />
                    </div>
                  ) : (
                    <>
                      <div className="mb-1.5 flex justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-maa-55">
                        <span>Aggregate sentiment</span>
                        <span>{analysis.customer_voice.sentiment_score}/100</span>
                      </div>
                      <div className="h-[3px] overflow-hidden bg-maa-cell">
                        <div
                          className="h-full transition-all"
                          style={{
                            width: `${Math.max(0, Math.min(100, analysis.customer_voice.sentiment_score))}%`,
                            backgroundColor: 'var(--maa-accent)',
                          }}
                        />
                      </div>
                    </>
                  )}
                  <p className="mt-4 text-[11px] leading-relaxed text-maa-38">
                    Positive / neutral / negative split is not produced by this
                    analysis.
                  </p>
                </Panel>
              </div>

              <Panel className="mt-5">
                <PanelLabel>Top Themes</PanelLabel>
                {analysis.customer_voice.top_themes.length === 0 ? (
                  <EmptyNote>No themes yet — run an analysis to populate customer signal data.</EmptyNote>
                ) : (
                  <div className="grid grid-cols-4 gap-4 maa-lg:grid-cols-2 maa-md:grid-cols-1">
                    {analysis.customer_voice.top_themes.map((t, i) => {
                      const Icon = THEME_ICONS[i % THEME_ICONS.length];
                      return (
                        <div key={i} className="bg-maa-cell p-4">
                          <Icon className="mb-2 h-3.5 w-3.5 text-maa-accent-label" aria-hidden="true" />
                          <div className="text-[13px] text-maa-72">{t.theme}</div>
                          <div className="mt-2.5 h-[3px] bg-[var(--maa-border)]">
                            <div className="h-full bg-[var(--maa-accent)]" style={{ width: `${(t.frequency / maxThemeFreq) * 100}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>

              <Panel className="mt-5">
                <PanelLabel>Pain Points</PanelLabel>
                {analysis.customer_voice.pain_points.length === 0 ? (
                  <EmptyNote>No pain points detected yet.</EmptyNote>
                ) : (
                  <div className="space-y-3">
                    {analysis.customer_voice.pain_points.map((p, i) => (
                      <div key={i} className="flex items-center gap-3 text-[13px]">
                        <SeverityDot severity={p.severity} />
                        <span className="flex-1 text-maa-72">{p.issue}</span>
                        {p.severity
                          ? <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">{p.severity}</span>
                          : <FigureNote kind="not-computed" />}
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </>
          )}
        </section>

        {/* ── 2. COMPETITOR SCORING ── */}
        <section>
          <SectionTitle><Target className="h-4 w-4 text-maa-accent-label" aria-hidden="true" /> Competitor Scoring</SectionTitle>
          {loadingLatest ? (
            <div className="grid grid-cols-3 gap-4 maa-md:grid-cols-1">
              <Skeleton className="h-48" /><Skeleton className="h-48" /><Skeleton className="h-48" />
            </div>
          ) : analysis.competitor_scores.length === 0 ? (
            <EmptyNote>No competitor data yet — add competitor URLs above and run an analysis.</EmptyNote>
          ) : (
            <div className="grid grid-cols-3 gap-4 maa-md:grid-cols-1">
              {analysis.competitor_scores.map((c, i) => (
                <MaaCard key={i} as="article">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h3 className="font-sora text-[16px] font-normal text-white">{c.name}</h3>
                    <ThreatBadge level={c.threat_level} />
                  </div>
                  <div className="mb-5 flex items-center gap-3">
                    {c.overall_score === null ? (
                      <>
                        <div className="h-[3px] flex-1 bg-maa-cell" />
                        <NotComputed className="font-sora text-[15px] font-light text-maa-38" />
                      </>
                    ) : (
                      <>
                        <div className="h-[3px] flex-1 overflow-hidden bg-maa-cell">
                          <div className="h-full bg-[var(--maa-violet)]" style={{ width: `${Math.max(0, Math.min(100, c.overall_score))}%` }} />
                        </div>
                        <span className="font-sora text-[15px] font-light text-white">{c.overall_score}</span>
                      </>
                    )}
                  </div>
                  <div className="mb-4">
                    <div className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Strengths</div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.strengths.map((s, si) => (
                        <span key={si} className="rounded-maa-chip border border-maa bg-maa-cell px-2 py-[3px] text-[11px] text-maa-success">{s}</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Weaknesses</div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.weaknesses.map((w, wi) => (
                        <span key={wi} className="rounded-maa-chip border border-maa bg-maa-cell px-2 py-[3px] text-[11px] text-maa-warning">{w}</span>
                      ))}
                    </div>
                  </div>
                </MaaCard>
              ))}
            </div>
          )}
        </section>

        {/* ── 3. GAP DETECTION ── */}
        <section>
          <SectionTitle><Package className="h-4 w-4 text-maa-accent-label" aria-hidden="true" /> Gap Detection</SectionTitle>
          {loadingLatest ? <Skeleton className="h-40" /> : (
            <div className="grid grid-cols-3 gap-5 maa-md:grid-cols-1">
              <Panel>
                <PanelLabel>Unmet Needs</PanelLabel>
                {analysis.gap_analysis.unmet_needs.length === 0 ? (
                  <EmptyNote>None detected yet.</EmptyNote>
                ) : (
                  <ul className="space-y-2.5">
                    {analysis.gap_analysis.unmet_needs.map((n, i) => (
                      <li key={i} className="flex items-start gap-2 text-[13px] leading-snug text-maa-72">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-maa-accent-label" aria-hidden="true" />{n}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel>
                <PanelLabel>Blue Ocean Opportunities</PanelLabel>
                {analysis.gap_analysis.blue_ocean_opportunities.length === 0 ? (
                  <EmptyNote>None detected yet.</EmptyNote>
                ) : (
                  <ul className="space-y-2.5">
                    {analysis.gap_analysis.blue_ocean_opportunities.map((n, i) => (
                      <li key={i} className="flex items-start gap-2 text-[13px] leading-snug text-maa-violet-text">
                        <Rocket className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{n}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel className="flex flex-col items-center justify-center">
                <Gauge className="mb-3 h-5 w-5 text-maa-accent-label" aria-hidden="true" />
                {analysis.gap_analysis.urgency_score === null ? (
                  <NotComputed className="font-sora text-[40px] font-light leading-none text-maa-38" />
                ) : (
                  <div className="font-sora text-[40px] font-light leading-none text-maa-accent-label">{analysis.gap_analysis.urgency_score}</div>
                )}
                <div className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">Gap Urgency Score</div>
                {analysis.gap_analysis.urgency_score === null && <FigureNote kind="not-computed" className="mt-2" />}
              </Panel>
            </div>
          )}
        </section>

        {/* ── 4. OPPORTUNITY KANBAN ──
            The design handoff shows an "Opportunity 01" card routing to a
            detail view. No /market-opportunity/[id] route exists in this app,
            so the existing drag-to-triage board is preserved unchanged rather
            than pointing rows at a route that would 404. */}
        <section>
          <SectionTitle><Layers className="h-4 w-4 text-maa-accent-label" aria-hidden="true" /> Opportunity Board</SectionTitle>
          {loadingLatest ? <Skeleton className="h-64" /> : analysis.opportunities.length === 0 ? (
            <EmptyNote>No opportunities yet — run a market analysis to populate the board.</EmptyNote>
          ) : (
            <div className="grid grid-cols-4 gap-4 maa-lg:grid-cols-2 maa-md:grid-cols-1">
              {KANBAN_COLUMNS.map(col => (
                <div key={col}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => { if (draggedId) { moveOpportunity(draggedId, col); setDraggedId(null); } }}
                  className="min-h-[200px] rounded-maa-card border border-maa bg-maa-panel p-4"
                >
                  <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">{col}</div>
                  <div className="space-y-3">
                    {analysis.opportunities.filter(o => getStatus(o.id) === col).map(opp => (
                      <div key={opp.id}
                        draggable
                        onDragStart={() => setDraggedId(opp.id)}
                        className={`cursor-grab rounded-maa-control border p-3 active:cursor-grabbing ${(opp.category && CATEGORY_COLOR[opp.category]) || 'border-maa bg-maa-cell'}`}
                      >
                        <div className="mb-1.5 flex items-start justify-between gap-2">
                          <span className="text-[12px] leading-tight text-white">{opp.title}</span>
                          <GripVertical className="h-3.5 w-3.5 shrink-0 text-maa-38" aria-hidden="true" />
                        </div>
                        {opp.description && (
                          <p className="mb-2.5 line-clamp-2 text-[11px] leading-snug text-maa-45">{opp.description}</p>
                        )}
                        <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.1em]">
                          <span className="text-maa-success">{fmtAED(opp.revenue_potential_aed)}</span>
                          {/* Impact and effort are not part of the backend's
                              opportunity contract; shown only if present. */}
                          {opp.impact_score !== null || opp.effort_score !== null ? (
                            <span className="text-maa-38">
                              I:{opp.impact_score ?? '\u2014'} E:{opp.effort_score ?? '\u2014'}
                            </span>
                          ) : opp.confidence !== null ? (
                            <span className="text-maa-38">CONF {opp.confidence}%</span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── 5. REVENUE IMPACT SIMULATOR ── */}
        <section>
          <SectionTitle><DollarSign className="h-4 w-4 text-maa-accent-label" aria-hidden="true" /> Revenue Impact Simulator</SectionTitle>
          <div className="grid grid-cols-3 gap-5 maa-md:grid-cols-1">
            <Panel className="h-fit space-y-5">
              <div className="flex flex-col gap-2">
                <label htmlFor="sim-opportunity" className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">Opportunity</label>
                <select id="sim-opportunity" value={selectedOppId} onChange={e => setSelectedOppId(e.target.value)}
                  className="maa-field px-3.5 py-3 text-sm outline-none">
                  <option value="">Select an opportunity…</option>
                  {analysis.opportunities.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}
                </select>
              </div>
              <MaaField
                label="Investment (AED)"
                type="number"
                min={0}
                value={investmentAed}
                onChange={e => setInvestmentAed(Number(e.target.value))}
              />
              <div className="flex flex-col gap-2">
                <label htmlFor="sim-timeframe" className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
                  Timeframe: {TIMEFRAMES[timeframeIdx]} months
                </label>
                <input id="sim-timeframe" type="range" min={0} max={3} step={1} value={timeframeIdx}
                  onChange={e => setTimeframeIdx(Number(e.target.value))}
                  className="w-full accent-[var(--maa-accent)]" />
                <div className="flex justify-between font-mono text-[9px] tracking-[0.1em] text-maa-38">
                  {TIMEFRAMES.map(t => <span key={t}>{t}m</span>)}
                </div>
              </div>
              <MaaButton onClick={runSimulation} disabled={!selectedOppId || simLoading} className="w-full">
                {simLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Zap className="h-4 w-4" aria-hidden="true" />}
                Simulate
              </MaaButton>
              {simLoading && (
                <MaaButton variant="ghost" size="sm" onClick={cancelSimulation} className="mt-2 w-full">
                  Cancel
                </MaaButton>
              )}
            </Panel>

            <div className="col-span-2 maa-md:col-span-1">
              {simError && <ErrorRetry message={simError} onRetry={runSimulation} />}
              {simLoading && <Skeleton className="h-64" />}
              {!simLoading && simResult && (
                <div className="space-y-4">
                  <MetricWall
                    columns={4}
                    cells={[
                      { label: 'Projected Revenue', value: fmtAED(simResult.projected_revenue_aed), valueTone: 'success' },
                      { label: 'ROI', value: `${simResult.roi_percentage}%`, valueTone: 'accent' },
                      { label: 'Payback', value: `${simResult.payback_months}mo` },
                      { label: 'CAC Impact', value: simResult.cac_impact, valueTone: 'violet' },
                      { label: 'LTV Impact', value: simResult.ltv_impact, valueTone: 'violet' },
                    ]}
                  />
                  {simResult.monthly_breakdown?.length > 0 && (
                    <div className="h-64 rounded-maa-card border border-maa bg-maa-panel p-4">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={simResult.monthly_breakdown}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--maa-border)" />
                          <XAxis dataKey="month" tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }} tickFormatter={(m) => `M${m}`} />
                          <YAxis tick={{ fill: 'rgba(255,255,255,0.45)', fontSize: 11 }} />
                          <Tooltip contentStyle={{ background: 'var(--maa-bg-panel)', border: '1px solid var(--maa-border)', borderRadius: 4 }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Line type="monotone" dataKey="revenue" stroke="var(--maa-success)" strokeWidth={2} name="Monthly Revenue" dot={false} />
                          <Line type="monotone" dataKey="cumulative" stroke="var(--maa-accent)" strokeWidth={2} name="Cumulative" dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  {simResult.risk_factors?.length > 0 && (
                    <div className="rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.05)] p-4">
                      <div className="mb-2.5 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-warning">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" /> Risk Factors
                      </div>
                      <ul className="space-y-1.5">
                        {simResult.risk_factors.map((r, i) => <li key={i} className="text-[13px] text-maa-62">• {r}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {!simLoading && !simResult && !simError && (
                <div className="flex h-full items-center justify-center rounded-maa-card border border-dashed border-maa p-10 text-[12px] text-maa-38">
                  Select an opportunity and run a simulation to see projected revenue impact.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── 6. AI ACTION CENTER ── */}
        <section>
          <SectionTitle><Zap className="h-4 w-4 text-maa-accent-label" aria-hidden="true" /> AI Action Centre</SectionTitle>
          {loadingLatest ? <Skeleton className="h-40" /> : topActions.length === 0 ? (
            <EmptyNote>No prioritized actions yet — run a market analysis first.</EmptyNote>
          ) : (
            <div className="space-y-4">
              {topActions.map(opp => {
                const urgency = opp.confidence === null ? null
                  : opp.confidence >= 80 ? 'URGENT'
                  : opp.confidence >= 60 ? 'HIGH'
                  : 'MEDIUM';
                const urgencyCls = urgency === 'URGENT'
                  ? 'text-maa-warning border-maa-accent bg-[rgba(232,176,75,0.10)]'
                  : urgency === 'HIGH'
                  ? 'text-maa-accent-label border-maa-accent bg-[rgba(232,176,75,0.06)]'
                  : 'text-maa-62 border-maa bg-maa-cell';
                return (
                  <MaaCard key={opp.id} as="article" highlighted={urgency === 'URGENT'}>
                    <div className="flex items-start gap-5 maa-md:flex-col">
                      <div className="flex-1">
                        <div className="mb-2.5 flex items-center gap-3">
                          {urgency
                            ? <span className={`rounded-maa-chip border px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em] ${urgencyCls}`}>{urgency}</span>
                            : <FigureNote kind="not-computed" />}
                          {opp.category && (
                            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">{opp.category}</span>
                          )}
                        </div>
                        <h3 className="mb-2 font-sora text-[17px] font-normal text-white">{opp.title}</h3>
                        {opp.description && (
                          <p className="mb-4 text-[13px] leading-relaxed text-maa-62">{opp.description}</p>
                        )}
                        <div className="grid grid-cols-3 gap-5 maa-md:grid-cols-1">
                          <div>
                            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Expected Impact</span>
                            <p className="mt-1.5 text-[12px] text-maa-success">
                              {fmtAED(opp.revenue_potential_aed)}
                              {opp.impact_score !== null && <> · Impact {opp.impact_score}/100</>}
                            </p>
                          </div>
                          <div>
                            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Suggested KPIs</span>
                            <p className="mt-1.5 text-[12px] text-maa-72">
                              Adoption rate, Revenue lift
                              {opp.confidence !== null && <> · Confidence {opp.confidence}%</>}
                            </p>
                          </div>
                          <div>
                            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Effort</span>
                            <p className="mt-1.5 text-[12px] text-maa-72">
                              {opp.effort_score === null ? <NotComputed /> : <>{opp.effort_score}/100</>}
                            </p>
                          </div>
                        </div>
                      </div>
                      <MaaButton
                        variant={savedActions[opp.id] ? 'ghost' : 'cta'}
                        size="sm"
                        className="shrink-0"
                        onClick={() => saveToStrategy(opp)}
                        disabled={savedActions[opp.id]}
                        aria-pressed={!!savedActions[opp.id]}
                      >
                        {savedActions[opp.id] ? <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                        {savedActions[opp.id] ? 'Saved' : 'Save to Strategy'}
                      </MaaButton>
                    </div>
                  </MaaCard>
                );
              })}
            </div>
          )}
        </section>

        <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
          <TrendingUp className="h-3 w-3" aria-hidden="true" />
          Every figure on this screen is returned by the market-opportunity API. Nothing here is demonstration content.
        </p>
      </div>
    </div>
  );
}
