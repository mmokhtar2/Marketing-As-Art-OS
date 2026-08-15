'use client';
import React, { useState, useCallback, useEffect } from 'react';
import {
  BrainCircuit, TrendingUp, Activity, Zap, Menu, Sparkles,
  AlertCircle, CheckCircle, RefreshCw, Target, ArrowRight,
  Globe, LineChart, Shield, Database, BarChart3, Eye,
} from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { useUserProfile } from '@/hooks/useUserProfile';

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
): Promise<T> {
  let lastErr: Error = new Error('Unknown error');
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BACKEND}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as { detail?: string }).detail ?? `HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// ─── Small helpers ────────────────────────────────────────────────────────────
function sentimentColor(score: number) {
  if (score > 0.3) return '#10B981';
  if (score < -0.3) return '#EF4444';
  return '#F59E0B';
}

function gradeColor(grade: string) {
  if (grade.startsWith('A')) return '#10B981';
  if (grade.startsWith('B')) return '#7ce0a0';
  if (grade.startsWith('C')) return '#F59E0B';
  return '#EF4444';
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

  // ── Validate minimum required fields ──
  const canAnalyze = Boolean(form.brand_name && (form.industry || form.market_segment));

  // ── 1. DeepSeek — Market Analysis + Trends + Sentiment ──
  const handleAnalyze = useCallback(async () => {
    if (!canAnalyze) { setErrorAnalysis('Fill in Brand Name and Industry / Market Segment.'); return; }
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
        model: 'deepseek-ai/deepseek-v3.2',
      });
      setAnalysis(data);
      setActiveTab('trends');
    } catch (err) {
      setErrorAnalysis(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setLoadingAnalysis(false);
    }
  }, [form, canAnalyze]);

  // ── 2. GPT-OSS — Growth Prediction ──
  const handlePredict = useCallback(async () => {
    if (!canAnalyze) { setErrorPrediction('Run analysis first or provide Brand Name + Industry.'); return; }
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
        model: 'openai/gpt-oss-120b',
      });
      setPrediction(data);
      setActiveTab('prediction');
    } catch (err) {
      setErrorPrediction(err instanceof Error ? err.message : 'Prediction failed');
    } finally {
      setLoadingPrediction(false);
    }
  }, [form, canAnalyze, analysis]);

  // ── 3. Nemotron-Super — Intelligence Scoring ──
  const handleScore = useCallback(async () => {
    if (!analysis && !prediction) {
      setErrorScoring('Run analysis or prediction first to score the intelligence.');
      return;
    }
    setLoadingScoring(true);
    setErrorScoring(null);
    setScoring(null);
    try {
      const data = await apiFetch<ScoringData>('/api/intelligence/score', {
        brand_name:  form.brand_name,
        analysis:    analysis ?? {},
        prediction:  prediction ?? {},
        model: 'nvidia/nemotron-3-super-120b-a12b',
      });
      setScoring(data);
      setActiveTab('scoring');
    } catch (err) {
      setErrorScoring(err instanceof Error ? err.message : 'Scoring failed');
    } finally {
      setLoadingScoring(false);
    }
  }, [form, analysis, prediction]);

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

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Teal-Tactical', sans-serif" }}>
      {/* Background image + overlay — DO NOT CHANGE */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/20.jpg')" }}
      />
      <div className="fixed inset-0 -z-10 bg-black/45" />

      {/* Sidebar icon — DO NOT CHANGE */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#7ce0a0]" />
        </div>
      </div>

      {/* Scale wrapper — DO NOT CHANGE */}
      <div
        className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}
      >
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

            {/* ── Header ── */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <div className="flex items-center gap-2 mb-2">
                <BrainCircuit className="text-[#7ce0a0] w-4 h-4 animate-pulse" />
                <span className="text-[10px] uppercase tracking-[0.5em] text-[#7ce0a0]/70 font-bold">Neural OS Intelligence Layer</span>
              </div>
              <h1 className="text-5xl font-black tracking-tighter uppercase italic text-white">Intelligence Hub</h1>
              <p className="text-[#7ce0a0]/60 font-mono text-[10px] mt-1 tracking-widest">deepseek-v3.2 · gpt-oss-120b · nemotron-super-120b — Market Signal Analysis</p>
            </div>

            {/* ── Input Panel ── */}
            <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-7">
              <h3 className="text-[11px] font-black text-[#7ce0a0] uppercase tracking-widest mb-5">
                Intelligence Parameters — Brand + Market + Competitors
              </h3>
              {profileLoading && (
                <p className="text-[#7ce0a0]/50 text-[10px] font-mono mb-3">Loading your brand profile…</p>
              )}
              <div className="grid grid-cols-3 gap-4 mb-4">
                {[
                  { k: 'brand_name',     label: 'Brand Name',        placeholder: 'Your brand name',                  fromProfile: !!profile.brand_name },
                  { k: 'industry',       label: 'Industry / Niche',   placeholder: 'e.g. Luxury Fashion, SaaS, F&B…', fromProfile: !!profile.industry },
                  { k: 'market_segment', label: 'Market Segment',     placeholder: 'e.g. UAE premium consumers, SMEs…', fromProfile: false },
                ].map(({ k, label, placeholder, fromProfile }) => (
                  <div key={k}>
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">
                      {label}
                      {fromProfile && <span className="ml-2 text-[#7ce0a0]/60 normal-case tracking-normal font-normal">auto-loaded</span>}
                    </p>
                    <input
                      value={(form as Record<string, string>)[k]}
                      onChange={e => set(k, e.target.value)}
                      placeholder={placeholder}
                      className={`w-full bg-white/5 border rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors ${fromProfile ? 'border-[#7ce0a0]/30' : 'border-white/15'}`}
                    />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-4 mb-5">
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Competitor URLs (comma-separated)</p>
                  <input
                    value={form.competitor_urls}
                    onChange={e => set('competitor_urls', e.target.value)}
                    placeholder="e.g. competitor1.com, competitor2.ae"
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors"
                  />
                </div>
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Keywords to Monitor (comma-separated)</p>
                  <input
                    value={form.keywords}
                    onChange={e => set('keywords', e.target.value)}
                    placeholder="e.g. luxury, sustainable, UAE market..."
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors"
                  />
                </div>
              </div>

              {/* ── Action buttons ── */}
              <div className="flex items-center gap-3 flex-wrap">
                {/* 1. DeepSeek Analysis */}
                <button
                  onClick={handleAnalyze}
                  disabled={loadingAnalysis}
                  className="flex items-center gap-2 px-6 py-3 bg-[#7ce0a0] text-black font-black uppercase tracking-widest text-[11px] rounded-xl hover:bg-[#14B8A6] active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed shadow-[0_0_30px_rgba(45,212,191,0.3)]"
                >
                  {loadingAnalysis
                    ? <><Sparkles size={14} className="animate-spin" />Analyzing Market...</>
                    : <><Globe size={14} />Analyze Market (DeepSeek)</>}
                </button>

                {/* 2. GPT-OSS Prediction */}
                <button
                  onClick={handlePredict}
                  disabled={loadingPrediction}
                  className="flex items-center gap-2 px-6 py-3 bg-white/10 border border-white/20 text-white font-black uppercase tracking-widest text-[11px] rounded-xl hover:bg-white/15 active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {loadingPrediction
                    ? <><Sparkles size={14} className="animate-spin" />Predicting...</>
                    : <><LineChart size={14} />Predict Growth (GPT-OSS)</>}
                </button>

                {/* 3. Nemotron Scoring */}
                <button
                  onClick={handleScore}
                  disabled={loadingScoring || (!analysis && !prediction)}
                  className="flex items-center gap-2 px-6 py-3 bg-white/10 border border-white/20 text-white font-black uppercase tracking-widest text-[11px] rounded-xl hover:bg-white/15 active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {loadingScoring
                    ? <><Sparkles size={14} className="animate-spin" />Scoring...</>
                    : <><Target size={14} />Score Intelligence (Nemotron)</>}
                </button>

                {/* Reset */}
                {hasAnyResult && (
                  <button
                    onClick={() => { setAnalysis(null); setPrediction(null); setScoring(null); setErrorAnalysis(null); setErrorPrediction(null); setErrorScoring(null); }}
                    className="p-3 bg-white/8 border border-white/15 text-white/60 rounded-xl hover:text-white transition-colors"
                  >
                    <RefreshCw size={16} />
                  </button>
                )}

                {/* Send to Strategy Engine */}
                {analysis && (
                  <button
                    onClick={handleSendToStrategy}
                    disabled={loadingSend}
                    className="ml-auto flex items-center gap-2 px-6 py-3 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-black uppercase tracking-widest text-[11px] rounded-xl hover:bg-emerald-500/30 active:scale-95 transition-all disabled:opacity-60"
                  >
                    {loadingSend
                      ? <><Sparkles size={14} className="animate-spin" />Sending...</>
                      : sendSuccess
                        ? <><CheckCircle size={14} />Sent to Strategy Engine!</>
                        : <><ArrowRight size={14} />Send to Strategy Engine</>}
                  </button>
                )}
              </div>
            </div>

            {/* ── Error messages ── */}
            {[errorAnalysis, errorPrediction, errorScoring].filter(Boolean).map((msg, i) => (
              <div key={i} className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                <AlertCircle size={14} className="text-red-400 shrink-0" />
                <p className="text-red-300 text-sm">{msg}</p>
              </div>
            ))}

            {/* ── Loading hints ── */}
            {loadingAnalysis && (
              <div className="bg-[#7ce0a0]/10 border border-[#7ce0a0]/20 rounded-xl px-5 py-3 flex items-center gap-3">
                <Sparkles size={14} className="text-[#7ce0a0] animate-spin" />
                <p className="text-[#7ce0a0] text-xs">deepseek-v3.2 analyzing market signals, competitor landscape, and trend data… (~20 seconds)</p>
              </div>
            )}
            {loadingPrediction && (
              <div className="bg-[#7ce0a0]/10 border border-[#7ce0a0]/20 rounded-xl px-5 py-3 flex items-center gap-3">
                <Sparkles size={14} className="text-[#7ce0a0] animate-spin" />
                <p className="text-[#7ce0a0] text-xs">gpt-oss-120b generating forward-looking predictions and growth scenarios… (~30 seconds)</p>
              </div>
            )}
            {loadingScoring && (
              <div className="bg-[#7ce0a0]/10 border border-[#7ce0a0]/20 rounded-xl px-5 py-3 flex items-center gap-3">
                <Sparkles size={14} className="text-[#7ce0a0] animate-spin" />
                <p className="text-[#7ce0a0] text-xs">nemotron-super-120b scoring intelligence quality across multiple dimensions… (~15 seconds)</p>
              </div>
            )}

            {/* ── Results Panel ── */}
            {hasAnyResult && (
              <div className="space-y-5">
                {/* Section tabs */}
                <div className="flex gap-2 flex-wrap">
                  {TABS.map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      disabled={!tab.active}
                      className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                        !tab.active
                          ? 'bg-white/3 border-white/8 text-white/20 cursor-not-allowed'
                          : activeTab === tab.id
                            ? 'bg-[#7ce0a0]/20 border-[#7ce0a0]/50 text-[#7ce0a0]'
                            : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                      }`}
                    >
                      <tab.icon size={12} />{tab.label}
                      {tab.active && <span className="w-1.5 h-1.5 rounded-full bg-[#7ce0a0] ml-1" />}
                    </button>
                  ))}
                </div>

                {/* ── Trends Tab ── */}
                {activeTab === 'trends' && analysis && (
                  <div className="grid grid-cols-12 gap-5">
                    {/* Trends list */}
                    <div className="col-span-7 bg-white/8 border border-white/15 rounded-2xl p-6">
                      <div className="flex items-center gap-3 mb-5">
                        <TrendingUp size={14} className="text-[#7ce0a0]" />
                        <h3 className="text-[11px] font-black text-[#7ce0a0] uppercase tracking-widest">Top Market Trends</h3>
                      </div>
                      {(analysis.trends ?? []).length === 0 && (
                        <p className="text-white/40 text-sm">No trend data returned — check backend response.</p>
                      )}
                      <div className="space-y-3">
                        {(analysis.trends ?? []).map((trend, i) => (
                          <div key={i} className="bg-white/5 border border-white/8 rounded-xl p-4">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <span className={`text-xs font-black ${
                                  trend.direction === 'up' ? 'text-emerald-400' :
                                  trend.direction === 'down' ? 'text-red-400' : 'text-amber-400'
                                }`}>
                                  {trend.direction === 'up' ? '↑' : trend.direction === 'down' ? '↓' : '→'}
                                </span>
                                <p className="text-sm font-black text-white">{trend.name}</p>
                                {trend.category && (
                                  <span className="text-[9px] bg-white/10 border border-white/15 rounded px-2 py-0.5 text-white/40 uppercase tracking-widest">{trend.category}</span>
                                )}
                              </div>
                              <span className="text-[#7ce0a0] font-black text-sm font-mono">{trend.score}</span>
                            </div>
                            <div className="h-1 bg-white/10 rounded-full mb-2">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.min(trend.score, 100)}%`,
                                  backgroundColor: trend.direction === 'up' ? '#10B981' : trend.direction === 'down' ? '#EF4444' : '#F59E0B',
                                }}
                              />
                            </div>
                            <p className="text-xs text-white/55 leading-relaxed">{trend.description}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Insights + Gaps */}
                    <div className="col-span-5 space-y-4">
                      {/* Market insights */}
                      {(analysis.insights ?? []).length > 0 && (
                        <div className="bg-white/8 border border-white/15 rounded-2xl p-5">
                          <div className="flex items-center gap-2 mb-4">
                            <Eye size={13} className="text-[#7ce0a0]" />
                            <h4 className="text-[10px] font-black text-[#7ce0a0] uppercase tracking-widest">AI Insights</h4>
                          </div>
                          <div className="space-y-2">
                            {analysis.insights.map((insight, i) => (
                              <div key={i} className="flex items-start gap-2 text-xs text-white/70">
                                <span className="text-[#7ce0a0] font-black shrink-0">◆</span>
                                <p className="leading-relaxed">{insight}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* Competitor gaps */}
                      {(analysis.competitor_gaps ?? []).length > 0 && (
                        <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-5">
                          <div className="flex items-center gap-2 mb-4">
                            <Shield size={13} className="text-emerald-400" />
                            <h4 className="text-[10px] font-black text-emerald-400 uppercase tracking-widest">Competitor Gaps</h4>
                          </div>
                          <div className="space-y-2">
                            {analysis.competitor_gaps.map((gap, i) => (
                              <div key={i} className="flex items-start gap-2 text-xs text-white/70">
                                <span className="text-emerald-400 font-black shrink-0">{i + 1}.</span>
                                <p className="leading-relaxed">{gap}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* Market opportunities */}
                      {(analysis.market_opportunities ?? []).length > 0 && (
                        <div className="bg-[#7ce0a0]/5 border border-[#7ce0a0]/20 rounded-2xl p-5">
                          <div className="flex items-center gap-2 mb-4">
                            <Zap size={13} className="text-[#7ce0a0]" />
                            <h4 className="text-[10px] font-black text-[#7ce0a0] uppercase tracking-widest">Market Opportunities</h4>
                          </div>
                          <div className="space-y-2">
                            {analysis.market_opportunities.map((opp, i) => (
                              <div key={i} className="flex items-start gap-2 text-xs text-white/70">
                                <span className="text-[#7ce0a0] font-black shrink-0">{i + 1}.</span>
                                <p className="leading-relaxed">{opp}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Sentiment Tab ── */}
                {activeTab === 'sentiment' && analysis?.sentiment && (
                  <div className="grid grid-cols-2 gap-5">
                    {/* Overall score gauge */}
                    <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h3 className="text-[11px] font-black text-[#7ce0a0] uppercase tracking-widest mb-5">Overall Market Sentiment</h3>
                      <div className="flex items-center gap-6 mb-6">
                        <div className="w-24 h-24 rounded-full border-4 flex items-center justify-center"
                          style={{ borderColor: sentimentColor(analysis.sentiment.overall_score) }}>
                          <span className="text-2xl font-black text-white">
                            {analysis.sentiment.overall_score > 0 ? '+' : ''}{(analysis.sentiment.overall_score * 100).toFixed(0)}
                          </span>
                        </div>
                        <div>
                          <p className="text-2xl font-black" style={{ color: sentimentColor(analysis.sentiment.overall_score) }}>
                            {analysis.sentiment.label}
                          </p>
                          <p className="text-white/40 text-xs mt-1">Market sentiment score for {form.brand_name || 'your brand'}</p>
                        </div>
                      </div>
                      {/* Breakdown bars */}
                      {Object.entries(analysis.sentiment.breakdown ?? {}).length > 0 && (
                        <div className="space-y-3">
                          {Object.entries(analysis.sentiment.breakdown).map(([key, val]) => (
                            <div key={key}>
                              <div className="flex items-center justify-between mb-1">
                                <p className="text-[9px] text-white/40 uppercase tracking-widest">{key.replace(/_/g, ' ')}</p>
                                <p className="text-xs text-white/70 font-mono">{typeof val === 'number' ? `${(val * 100).toFixed(0)}%` : String(val)}</p>
                              </div>
                              {typeof val === 'number' && (
                                <div className="h-1.5 bg-white/10 rounded-full">
                                  <div className="h-full rounded-full" style={{ width: `${Math.abs(val) * 100}%`, backgroundColor: sentimentColor(val) }} />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    {/* Key themes */}
                    <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h3 className="text-[11px] font-black text-[#7ce0a0] uppercase tracking-widest mb-5">Key Sentiment Themes</h3>
                      {(analysis.sentiment.key_themes ?? []).length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {analysis.sentiment.key_themes!.map((theme, i) => (
                            <span key={i} className="px-3 py-1.5 bg-[#7ce0a0]/10 border border-[#7ce0a0]/25 rounded-lg text-xs text-[#7ce0a0] font-medium">
                              {theme}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-white/30 text-sm">No key themes extracted.</p>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Prediction Tab ── */}
                {activeTab === 'prediction' && prediction && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-4">
                      {(prediction.predictions ?? []).map((p, i) => (
                        <div key={i} className="bg-white/8 border border-white/15 rounded-2xl p-5">
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="text-sm font-black text-white">{p.metric}</h4>
                            <span className="text-[9px] bg-[#7ce0a0]/10 border border-[#7ce0a0]/25 text-[#7ce0a0] rounded-full px-2 py-0.5 font-mono">
                              {p.confidence}% confidence
                            </span>
                          </div>
                          <div className="flex items-center gap-4 mb-3">
                            <div className="text-center">
                              <p className="text-[9px] text-white/30 uppercase tracking-widest">Current</p>
                              <p className="text-lg font-black text-white/60">{p.current}</p>
                            </div>
                            <ArrowRight size={16} className="text-[#7ce0a0] shrink-0" />
                            <div className="text-center">
                              <p className="text-[9px] text-white/30 uppercase tracking-widest">Predicted</p>
                              <p className="text-lg font-black text-emerald-400">{p.predicted}</p>
                            </div>
                          </div>
                          <p className="text-xs text-white/50 leading-relaxed">{p.reasoning}</p>
                          <div className="mt-2 h-1.5 bg-white/10 rounded-full">
                            <div className="h-full bg-[#7ce0a0] rounded-full" style={{ width: `${p.confidence}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      {(prediction.opportunities ?? []).length > 0 && (
                        <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-2xl p-5">
                          <h4 className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-3">Forward Opportunities</h4>
                          {prediction.opportunities.map((o, i) => (
                            <div key={i} className="flex items-start gap-2 text-xs text-white/70 mb-2">
                              <span className="text-emerald-400 font-black shrink-0">{i + 1}.</span>
                              <p>{o}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      {(prediction.threats ?? []).length > 0 && (
                        <div className="bg-red-500/5 border border-red-500/20 rounded-2xl p-5">
                          <h4 className="text-[10px] font-black text-red-400 uppercase tracking-widest mb-3">Predicted Threats</h4>
                          {prediction.threats.map((t, i) => (
                            <div key={i} className="flex items-start gap-2 text-xs text-white/70 mb-2">
                              <span className="text-red-400 font-black shrink-0">{i + 1}.</span>
                              <p>{t}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Scoring Tab ── */}
                {activeTab === 'scoring' && scoring && (
                  <div className="grid grid-cols-12 gap-5">
                    {/* Score card */}
                    <div className="col-span-4 bg-white/8 border border-white/15 rounded-2xl p-6 flex flex-col items-center justify-center">
                      <p className="text-[10px] text-white/40 uppercase tracking-widest mb-3">Nemotron Intelligence Score</p>
                      <div
                        className="w-28 h-28 rounded-full border-4 flex items-center justify-center mb-4"
                        style={{ borderColor: gradeColor(scoring.grade) }}
                      >
                        <div className="text-center">
                          <p className="text-4xl font-black" style={{ color: gradeColor(scoring.grade) }}>{scoring.grade}</p>
                        </div>
                      </div>
                      <p className="text-3xl font-black text-white mb-1">{scoring.overall_score.toFixed(1)}<span className="text-white/30 text-lg">/10</span></p>
                      <p className="text-[9px] text-white/30 font-mono">{scoring.confidence}% model confidence</p>
                    </div>

                    {/* Dimensions */}
                    <div className="col-span-4 bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h4 className="text-[10px] font-black text-[#7ce0a0] uppercase tracking-widest mb-4">Intelligence Dimensions</h4>
                      <div className="space-y-3">
                        {(scoring.dimensions ?? []).map((dim, i) => (
                          <div key={i}>
                            <div className="flex justify-between mb-1">
                              <p className="text-[9px] text-white/50 uppercase tracking-widest">{dim.label}</p>
                              <p className="text-xs text-[#7ce0a0] font-mono">{dim.score.toFixed(1)}</p>
                            </div>
                            <div className="h-1.5 bg-white/10 rounded-full">
                              <div className="h-full rounded-full bg-[#7ce0a0]" style={{ width: `${(dim.score / 10) * 100}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Recommendations */}
                    <div className="col-span-4 bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h4 className="text-[10px] font-black text-[#7ce0a0] uppercase tracking-widest mb-4">
                        <Database size={11} className="inline mr-1" />Nemotron Recommendations
                      </h4>
                      <div className="space-y-2">
                        {(scoring.recommendations ?? []).map((rec, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-white/70 bg-white/3 border border-white/8 rounded-xl p-3">
                            <span className="text-[#7ce0a0] font-black shrink-0">{i + 1}.</span>
                            <p className="leading-relaxed">{rec}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Default placeholder ── */}
            {!hasAnyResult && !loadingAnalysis && !loadingPrediction && !loadingScoring && (
              <div className="bg-white/8 border border-white/15 rounded-2xl p-10 text-center">
                <BarChart3 size={40} className="text-[#7ce0a0]/30 mx-auto mb-4" />
                <p className="text-white/40 text-sm font-mono">
                  Enter brand and market details above, then run Analysis, Prediction, or Scoring
                </p>
                <div className="flex items-center justify-center gap-6 mt-6">
                  {[
                    { label: 'DeepSeek', sub: 'Market Analysis', color: 'text-[#7ce0a0]' },
                    { label: 'GPT-OSS', sub: 'Growth Prediction', color: 'text-emerald-400' },
                    { label: 'Nemotron-Super', sub: 'Intelligence Scoring', color: 'text-amber-400' },
                  ].map((m, i) => (
                    <div key={i} className="flex flex-col items-center gap-1">
                      <span className={`text-xs font-black uppercase tracking-widest ${m.color}`}>{m.label}</span>
                      <span className="text-[9px] text-white/30">{m.sub}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}