'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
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

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

// ─── Types ───────────────────────────────────────────────────────────────────

type Severity = 'high' | 'medium' | 'low';
type ThreatLevel = 'high' | 'medium' | 'low';
type KanbanStatus = 'Identified' | 'In Review' | 'Prioritized' | 'In Progress';

interface CustomerVoice {
  top_themes: { theme: string; frequency: number }[];
  pain_points: { issue: string; severity: Severity }[];
  satisfaction_score: number;
  sentiment_breakdown: { positive: number; neutral: number; negative: number };
}
interface CompetitorScore {
  name: string;
  overall_score: number;
  strengths: string[];
  weaknesses: string[];
  threat_level: ThreatLevel;
}
interface GapAnalysis {
  unmet_needs: string[];
  blue_ocean_opportunities: string[];
  urgency_score: number;
}
interface Opportunity {
  id: string;
  title: string;
  description: string;
  category: string;
  impact_score: number;
  effort_score: number;
  revenue_potential_aed: number;
  confidence: number;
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
  customer_voice: { top_themes: [], pain_points: [], satisfaction_score: 0, sentiment_breakdown: { positive: 0, neutral: 0, negative: 0 } },
  competitor_scores: [],
  gap_analysis: { unmet_needs: [], blue_ocean_opportunities: [], urgency_score: 0 },
  opportunities: [],
  market_size_aed: 0,
  key_insights: [],
};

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
  Product: 'border-cyan-500/30 bg-cyan-500/5',
  Marketing: 'border-purple-500/30 bg-purple-500/5',
  Service: 'border-emerald-500/30 bg-emerald-500/5',
  Pricing: 'border-amber-500/30 bg-amber-500/5',
};
const THEME_ICONS = [Star, Heart, MessageSquare, Package, ShoppingBag, Globe, Users, Activity];

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function fetchWithRetry(url: string, options: RequestInit, retries = 2, delay = 800): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      if (i === retries - 1) throw e;
      await new Promise(r => setTimeout(r, delay * Math.pow(2, i)));
    }
  }
  throw new Error('Max retries reached');
}

function fmtAED(n: number | undefined): string {
  if (!n && n !== 0) return 'AED 0';
  if (n >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `AED ${(n / 1_000).toFixed(0)}K`;
  return `AED ${n.toLocaleString()}`;
}

// ─── Small UI Components ──────────────────────────────────────────────────────

const Skeleton = ({ className = '' }: { className?: string }) => (
  <div className={`animate-pulse bg-white/5 rounded-2xl ${className}`} />
);

const EmptyNote = ({ children }: { children: React.ReactNode }) => (
  <p className="text-white/30 text-xs">{children}</p>
);

const ThreatBadge = ({ level }: { level: ThreatLevel }) => {
  const cls = level === 'high'
    ? 'text-red-400 bg-red-500/10 border-red-500/30'
    : level === 'medium'
    ? 'text-amber-400 bg-amber-500/10 border-amber-500/30'
    : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
  return <span className={`text-xs font-bold px-2 py-0.5 rounded-full border uppercase ${cls}`}>{level} threat</span>;
};

const SeverityDot = ({ severity }: { severity: Severity }) => {
  const cls = severity === 'high' ? 'bg-red-400' : severity === 'medium' ? 'bg-amber-400' : 'bg-emerald-400';
  return <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${cls}`} />;
};

const StatCard = ({ label, value, color = 'text-amber-400' }: { label: string; value: string; color?: string }) => (
  <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
    <div className={`text-xl font-black ${color}`}>{value}</div>
    <div className="text-white/50 text-[10px] font-mono uppercase tracking-wider mt-1">{label}</div>
  </div>
);

const Gauge0to100 = ({ value, label }: { value: number; label: string }) => {
  const r = 70, c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  const offset = c - (pct / 100) * c;
  const color = pct >= 70 ? '#34d399' : pct >= 40 ? '#fbbf24' : '#f87171';
  return (
    <div className="flex flex-col items-center">
      <div className="relative w-40 h-40">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 160 160">
          <circle cx="80" cy="80" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
          <circle cx="80" cy="80" r={r} fill="none" stroke={color} strokeWidth="10"
            strokeDasharray={c} strokeDashoffset={offset} strokeLinecap="round" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-black text-white">{pct}</span>
          <span className="text-white/30 text-[10px] font-mono">/100</span>
        </div>
      </div>
      <div className="text-white/50 text-xs font-mono uppercase tracking-wider mt-3">{label}</div>
    </div>
  );
};

const ErrorRetry = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <div className="bg-red-500/5 border border-red-500/20 rounded-2xl p-6 text-center">
    <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
    <p className="text-red-300 text-sm mb-4">{message}</p>
    <button onClick={onRetry} className="px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-sm font-bold hover:bg-red-500/20 transition-all inline-flex items-center gap-2">
      <RefreshCw className="w-4 h-4" /> Retry
    </button>
  </div>
);

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MarketOpportunityPage() {
  const brandId = MAA_CONSTANTS.BRAND_ID;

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
    setLoadingLatest(true);
    setError(null);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/market-opportunity/latest?brand_id=${brandId}`, {});
      const data = await res.json();
      const { status: _status, source: _source, brand_id: _bid, brand_name: _bn, created_at: _ca, ...rest } = data;
      setAnalysis({ ...EMPTY_ANALYSIS, ...rest });
    } catch {
      setError('Could not load the latest market opportunity analysis.');
    } finally {
      setLoadingLatest(false);
    }
  }, [brandId]);

  useEffect(() => {
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) setUserId(user.id);
      } catch { /* not authenticated — proceed anonymously */ }
      try {
        const ctx = await getBrandContext(brandId);
        setBrandName(ctx.brandName);
        setIndustry(ctx.industry);
        setTargetMarket(ctx.targetAudience);
      } catch { /* use blank defaults */ }
      await loadLatest();
    })();
  }, [brandId, loadLatest]);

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
    setAnalyzing(true);
    setError(null);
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
      }, 1);
      const data = await res.json();
      const { status: _status, model_used: _model, ...rest } = data;
      setAnalysis({ ...EMPTY_ANALYSIS, ...rest });
      setKanbanStatuses({});
      if (rest.opportunities?.length) setSelectedOppId(rest.opportunities[0].id);
    } catch {
      setError('Market analysis failed. Please retry.');
    } finally {
      setAnalyzing(false);
    }
  };

  const selectedOpp = analysis.opportunities.find(o => o.id === selectedOppId);

  const runSimulation = async () => {
    if (!selectedOppId) return;
    setSimLoading(true);
    setSimError(null);
    setSimResult(null);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/market-opportunity/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: selectedOppId,
          opportunity_title: selectedOpp?.title,
          investment_aed: investmentAed,
          timeframe_months: TIMEFRAMES[timeframeIdx],
          brand_id: brandId,
          user_id: userId,
        }),
      }, 1);
      const data = await res.json();
      const { status: _status, opportunity_id: _oid, ...rest } = data;
      setSimResult(rest);
    } catch {
      setSimError('Revenue simulation failed. Please retry.');
    } finally {
      setSimLoading(false);
    }
  };

  const topActions = useMemo(() => {
    return [...analysis.opportunities]
      .sort((a, b) => (b.impact_score * b.confidence) - (a.impact_score * a.confidence))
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

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      {/* HEADER + ANALYZE FORM */}
      <div className="border-b border-white/10 px-6 py-6">
        <div className="max-w-8xl mx-auto">
          <h1 className="text-2xl font-black flex items-center gap-3">
            <TrendingUp className="w-7 h-7 text-amber-400" />
            AI Market Opportunity & Innovation Engine
          </h1>
          <p className="text-white/40 text-sm mt-1">
            {analysis.opportunities.length > 0
              ? `${analysis.opportunities.length} opportunities · ${analysis.competitor_scores.length} competitors scored · AED market size ${fmtAED(analysis.market_size_aed)}`
              : 'Run an analysis to generate real customer & competitor intelligence · تحليل حقيقي بالذكاء الاصطناعي'}
          </p>

          <div className="mt-6 bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Brand Name</label>
                <input value={brandName} onChange={e => setBrandName(e.target.value)}
                  className="w-full mt-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-amber-500/40" />
              </div>
              <div>
                <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Industry</label>
                <input value={industry} onChange={e => setIndustry(e.target.value)}
                  className="w-full mt-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-amber-500/40" />
              </div>
              <div>
                <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Target Market</label>
                <input value={targetMarket} onChange={e => setTargetMarket(e.target.value)}
                  className="w-full mt-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-amber-500/40" />
              </div>
            </div>

            <div>
              <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Competitor URLs</label>
              <div className="flex gap-2 mt-1">
                <input value={competitorInput} onChange={e => setCompetitorInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCompetitorUrl(); } }}
                  placeholder="https://competitor.com"
                  className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-amber-500/40" />
                <button onClick={addCompetitorUrl} className="px-3 py-2 rounded-xl bg-white/10 border border-white/10 text-sm hover:bg-white/15 transition-all">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {competitorUrls.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {competitorUrls.map(url => (
                    <span key={url} className="flex items-center gap-1.5 text-xs bg-white/10 border border-white/10 rounded-full px-3 py-1 text-white/70">
                      {url}
                      <button onClick={() => removeCompetitorUrl(url)}><X className="w-3 h-3 text-white/40 hover:text-white" /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Data Sources</label>
              <div className="flex flex-wrap gap-2 mt-1">
                {DATA_SOURCE_OPTIONS.map(src => (
                  <button key={src} onClick={() => toggleDataSource(src)}
                    className={`text-xs px-3 py-1.5 rounded-full border font-semibold transition-all ${
                      dataSources.includes(src)
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        : 'bg-white/5 border-white/10 text-white/40 hover:bg-white/10'
                    }`}>
                    {src}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={runAnalysis}
              disabled={analyzing}
              className="w-full md:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-amber-500 text-black text-sm font-bold hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {analyzing ? ANALYZE_STEPS[analyzeStep] : 'Run Market Analysis'}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-8xl mx-auto p-6 space-y-10">
        {error && <ErrorRetry message={error} onRetry={loadLatest} />}

        {/* ── 1. CUSTOMER VOICE INTELLIGENCE ── */}
        <section>
          <h2 className="text-xl font-black mb-4 flex items-center gap-2"><Users className="w-5 h-5 text-cyan-400" /> Customer Voice Intelligence</h2>
          {loadingLatest ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Skeleton className="h-56" /><Skeleton className="h-56 md:col-span-2" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6 flex items-center justify-center">
                  <Gauge0to100 value={analysis.customer_voice.satisfaction_score} label="Satisfaction Score" />
                </div>
                <div className="md:col-span-2 bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold mb-4 text-sm text-white/70">Sentiment Breakdown</h3>
                  {(['positive', 'neutral', 'negative'] as const).map(k => {
                    const val = analysis.customer_voice.sentiment_breakdown[k];
                    const color = k === 'positive' ? '#34d399' : k === 'neutral' ? '#9ca3af' : '#f87171';
                    return (
                      <div key={k} className="mb-3">
                        <div className="flex justify-between text-xs text-white/60 mb-1 capitalize"><span>{k}</span><span>{val}%</span></div>
                        <div className="h-2.5 bg-white/10 rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-all" style={{ width: `${val}%`, backgroundColor: color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white/5 border border-white/10 rounded-2xl p-6 mt-6">
                <h3 className="font-bold mb-4 text-sm text-white/70">Top Themes</h3>
                {analysis.customer_voice.top_themes.length === 0 ? (
                  <EmptyNote>No themes yet — run an analysis to populate customer signal data.</EmptyNote>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {analysis.customer_voice.top_themes.map((t, i) => {
                      const Icon = THEME_ICONS[i % THEME_ICONS.length];
                      return (
                        <div key={i} className="bg-black/20 rounded-xl p-3">
                          <Icon className="w-4 h-4 text-amber-400 mb-2" />
                          <div className="text-sm font-semibold text-white/80">{t.theme}</div>
                          <div className="h-1.5 bg-white/10 rounded-full mt-2">
                            <div className="h-full bg-amber-500/70 rounded-full" style={{ width: `${(t.frequency / maxThemeFreq) * 100}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-white/5 border border-white/10 rounded-2xl p-6 mt-6">
                <h3 className="font-bold mb-4 text-sm text-red-400">Pain Points</h3>
                {analysis.customer_voice.pain_points.length === 0 ? (
                  <EmptyNote>No pain points detected yet.</EmptyNote>
                ) : (
                  <div className="space-y-2">
                    {analysis.customer_voice.pain_points.map((p, i) => (
                      <div key={i} className="flex items-center gap-3 text-sm">
                        <SeverityDot severity={p.severity} />
                        <span className="text-white/80 flex-1">{p.issue}</span>
                        <span className="text-white/30 text-xs uppercase font-mono">{p.severity}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* ── 2. COMPETITOR SCORING ── */}
        <section>
          <h2 className="text-xl font-black mb-4 flex items-center gap-2"><Target className="w-5 h-5 text-purple-400" /> Competitor Scoring</h2>
          {loadingLatest ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Skeleton className="h-48" /><Skeleton className="h-48" /><Skeleton className="h-48" />
            </div>
          ) : analysis.competitor_scores.length === 0 ? (
            <EmptyNote>No competitor data yet — add competitor URLs above and run an analysis.</EmptyNote>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {analysis.competitor_scores.map((c, i) => (
                <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3 gap-2">
                    <h3 className="font-black text-white">{c.name}</h3>
                    <ThreatBadge level={c.threat_level} />
                  </div>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="flex-1 h-2.5 bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-purple-400 rounded-full" style={{ width: `${c.overall_score}%` }} />
                    </div>
                    <span className="text-white font-black text-sm">{c.overall_score}</span>
                  </div>
                  <div className="mb-3">
                    <div className="text-xs text-white/30 font-mono mb-1.5">STRENGTHS</div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.strengths.map((s, si) => <span key={si} className="text-xs bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full px-2 py-0.5">{s}</span>)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-white/30 font-mono mb-1.5">WEAKNESSES</div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.weaknesses.map((w, wi) => <span key={wi} className="text-xs bg-red-500/10 border border-red-500/20 text-red-400 rounded-full px-2 py-0.5">{w}</span>)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── 3. GAP DETECTION ── */}
        <section>
          <h2 className="text-xl font-black mb-4 flex items-center gap-2"><Package className="w-5 h-5 text-emerald-400" /> Gap Detection</h2>
          {loadingLatest ? <Skeleton className="h-40" /> : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                <h3 className="font-bold mb-3 text-sm text-white/70">Unmet Needs</h3>
                {analysis.gap_analysis.unmet_needs.length === 0 ? (
                  <EmptyNote>None detected yet.</EmptyNote>
                ) : (
                  <ul className="space-y-2">
                    {analysis.gap_analysis.unmet_needs.map((n, i) => (
                      <li key={i} className="text-sm text-white/70 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />{n}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="bg-blue-500/5 border border-blue-500/20 rounded-2xl p-6">
                <h3 className="font-bold mb-3 text-sm text-blue-400">Blue Ocean Opportunities</h3>
                {analysis.gap_analysis.blue_ocean_opportunities.length === 0 ? (
                  <EmptyNote>None detected yet.</EmptyNote>
                ) : (
                  <ul className="space-y-2">
                    {analysis.gap_analysis.blue_ocean_opportunities.map((n, i) => (
                      <li key={i} className="text-sm text-blue-200/80 flex items-start gap-2">
                        <Rocket className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />{n}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6 flex flex-col items-center justify-center">
                <Gauge className="w-6 h-6 text-amber-400 mb-2" />
                <div className="text-4xl font-black text-amber-400">{analysis.gap_analysis.urgency_score}</div>
                <div className="text-white/40 text-xs font-mono uppercase tracking-wider mt-1">Gap Urgency Score</div>
              </div>
            </div>
          )}
        </section>

        {/* ── 4. OPPORTUNITY KANBAN ── */}
        <section>
          <h2 className="text-xl font-black mb-4 flex items-center gap-2"><Layers className="w-5 h-5 text-amber-400" /> Opportunity Board</h2>
          {loadingLatest ? <Skeleton className="h-64" /> : analysis.opportunities.length === 0 ? (
            <EmptyNote>No opportunities yet — run a market analysis to populate the board.</EmptyNote>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {KANBAN_COLUMNS.map(col => (
                <div key={col}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => { if (draggedId) { moveOpportunity(draggedId, col); setDraggedId(null); } }}
                  className="bg-white/3 border border-white/10 rounded-2xl p-4 min-h-[200px]"
                >
                  <div className="text-sm font-black text-white/70 mb-3">{col}</div>
                  <div className="space-y-3">
                    {analysis.opportunities.filter(o => getStatus(o.id) === col).map(opp => (
                      <div key={opp.id}
                        draggable
                        onDragStart={() => setDraggedId(opp.id)}
                        className={`border rounded-xl p-3 cursor-grab active:cursor-grabbing text-white/80 ${CATEGORY_COLOR[opp.category] || 'border-white/10 bg-white/5'}`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <span className="text-white text-xs font-bold leading-tight">{opp.title}</span>
                          <GripVertical className="w-3.5 h-3.5 text-white/20 shrink-0" />
                        </div>
                        <p className="text-white/50 text-[11px] leading-snug mb-2 line-clamp-2">{opp.description}</p>
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-emerald-400 font-bold">{fmtAED(opp.revenue_potential_aed)}</span>
                          <span className="text-white/30">I:{opp.impact_score} E:{opp.effort_score}</span>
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
          <h2 className="text-xl font-black mb-4 flex items-center gap-2"><DollarSign className="w-5 h-5 text-emerald-400" /> Revenue Impact Simulator</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4 h-fit">
              <div>
                <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Opportunity</label>
                <select value={selectedOppId} onChange={e => setSelectedOppId(e.target.value)}
                  className="w-full mt-1 bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-sm outline-none">
                  <option value="">Select an opportunity…</option>
                  {analysis.opportunities.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}
                </select>
              </div>
              <div>
                <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Investment (AED)</label>
                <input type="number" min={0} value={investmentAed} onChange={e => setInvestmentAed(Number(e.target.value))}
                  className="w-full mt-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm outline-none focus:border-emerald-500/40" />
              </div>
              <div>
                <label className="text-white/40 text-xs font-mono uppercase tracking-wider">Timeframe: {TIMEFRAMES[timeframeIdx]} months</label>
                <input type="range" min={0} max={3} step={1} value={timeframeIdx}
                  onChange={e => setTimeframeIdx(Number(e.target.value))}
                  className="w-full mt-2 accent-emerald-500" />
                <div className="flex justify-between text-[10px] text-white/30 font-mono mt-1">
                  {TIMEFRAMES.map(t => <span key={t}>{t}m</span>)}
                </div>
              </div>
              <button onClick={runSimulation} disabled={!selectedOppId || simLoading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-black text-sm font-bold hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
                {simLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                Simulate
              </button>
            </div>

            <div className="md:col-span-2">
              {simError && <ErrorRetry message={simError} onRetry={runSimulation} />}
              {simLoading && <Skeleton className="h-64" />}
              {!simLoading && simResult && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    <StatCard label="Projected Revenue" value={fmtAED(simResult.projected_revenue_aed)} color="text-emerald-400" />
                    <StatCard label="ROI" value={`${simResult.roi_percentage}%`} color="text-amber-400" />
                    <StatCard label="Payback" value={`${simResult.payback_months}mo`} color="text-cyan-400" />
                    <StatCard label="CAC Impact" value={simResult.cac_impact} color="text-purple-400" />
                    <StatCard label="LTV Impact" value={simResult.ltv_impact} color="text-purple-400" />
                  </div>
                  {simResult.monthly_breakdown?.length > 0 && (
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={simResult.monthly_breakdown}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                          <XAxis dataKey="month" tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }} tickFormatter={(m) => `M${m}`} />
                          <YAxis tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 11 }} />
                          <Tooltip contentStyle={{ background: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12 }} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Line type="monotone" dataKey="revenue" stroke="#34d399" strokeWidth={2} name="Monthly Revenue" dot={false} />
                          <Line type="monotone" dataKey="cumulative" stroke="#fbbf24" strokeWidth={2} name="Cumulative" dot={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  {simResult.risk_factors?.length > 0 && (
                    <div className="bg-red-500/5 border border-red-500/20 rounded-2xl p-4">
                      <div className="flex items-center gap-2 mb-2 text-red-400 text-xs font-bold uppercase font-mono"><ShieldAlert className="w-3.5 h-3.5" /> Risk Factors</div>
                      <ul className="space-y-1">
                        {simResult.risk_factors.map((r, i) => <li key={i} className="text-white/60 text-sm">• {r}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {!simLoading && !simResult && !simError && (
                <div className="h-full flex items-center justify-center text-white/30 text-sm border border-white/10 border-dashed rounded-2xl p-10">
                  Select an opportunity and run a simulation to see projected revenue impact.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── 6. AI ACTION CENTER ── */}
        <section>
          <h2 className="text-xl font-black mb-4 flex items-center gap-2"><Zap className="w-5 h-5 text-amber-400" /> AI Action Center</h2>
          {loadingLatest ? <Skeleton className="h-40" /> : topActions.length === 0 ? (
            <EmptyNote>No prioritized actions yet — run a market analysis first.</EmptyNote>
          ) : (
            <div className="space-y-4">
              {topActions.map(opp => {
                const urgency = opp.confidence >= 80 ? 'URGENT' : opp.confidence >= 60 ? 'HIGH' : 'MEDIUM';
                const urgencyCls = urgency === 'URGENT' ? 'text-red-400 bg-red-500/10 border-red-500/30'
                  : urgency === 'HIGH' ? 'text-amber-400 bg-amber-500/10 border-amber-500/30'
                  : 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30';
                return (
                  <div key={opp.id} className="bg-white/5 border border-white/10 rounded-2xl p-6">
                    <div className="flex flex-col md:flex-row items-start gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${urgencyCls}`}>{urgency}</span>
                          <span className="text-xs text-white/30 font-mono">{opp.category}</span>
                        </div>
                        <h3 className="text-white font-black mb-1">{opp.title}</h3>
                        <p className="text-white/60 text-sm mb-3">{opp.description}</p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                          <div><span className="text-white/30 font-mono">EXPECTED IMPACT</span><p className="text-emerald-400 font-bold mt-1">{fmtAED(opp.revenue_potential_aed)} · Impact {opp.impact_score}/100</p></div>
                          <div><span className="text-white/30 font-mono">SUGGESTED KPIs</span><p className="text-white/70 mt-1">Adoption rate, Revenue lift, Confidence {opp.confidence}%</p></div>
                          <div><span className="text-white/30 font-mono">EFFORT</span><p className="text-white/70 mt-1">{opp.effort_score}/100</p></div>
                        </div>
                      </div>
                      <button onClick={() => saveToStrategy(opp)}
                        disabled={savedActions[opp.id]}
                        className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                          savedActions[opp.id]
                            ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                            : 'bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
                        }`}>
                        {savedActions[opp.id] ? <CheckCircle className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                        {savedActions[opp.id] ? 'Saved' : 'Save to Strategy'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      