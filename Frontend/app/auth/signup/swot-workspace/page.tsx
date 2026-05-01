'use client';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  ShieldAlert, Zap, Target, AlertTriangle, Plus, Sparkles,
  ArrowRight, CheckCircle, AlertCircle, X, Upload, Link,
  Eye, Brain, Trophy, BarChart3, RefreshCw, ChevronDown,
  ChevronUp, Lightbulb, TrendingUp, Shield, Crosshair, Wifi, Clock,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

// ─────────────────────────────────────────────
// CONFIG
// ─────────────────────────────────────────────
const BACKEND =
  process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';
const SUPABASE =
  'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images';

const CATEGORIES = [
  { id: 'S', title: 'Strengths',     icon: ShieldAlert,   color: '#10B981', textColor: 'text-emerald-400', bg: `${SUPABASE}/Strengths.jpg` },
  { id: 'W', title: 'Weaknesses',    icon: AlertTriangle, color: '#F59E0B', textColor: 'text-amber-400',   bg: `${SUPABASE}/weaknesses%20.jpg` },
  { id: 'O', title: 'Opportunities', icon: Zap,           color: '#38BDF8', textColor: 'text-sky-400',     bg: `${SUPABASE}/opportunities%20.jpg` },
  { id: 'T', title: 'Threats',       icon: Target,        color: '#F87171', textColor: 'text-red-400',     bg: `${SUPABASE}/threats%20.jpg` },
];

const PIPELINE_STAGES = [
  { id: 'deepseek', label: 'DeepSeek V3.2',        role: 'Competitor Reasoning', color: '#38BDF8', icon: Brain },
  { id: 'vision',   label: 'Llama 3.2 Vision 90B', role: 'Visual Analysis',      color: '#A78BFA', icon: Eye },
  { id: 'gpt-oss',  label: 'GPT-OSS 120B',         role: 'Counter-Strategy',     color: '#F59E0B', icon: Crosshair },
  { id: 'nemotron', label: 'Nemotron-Nano',         role: 'Intelligence Ranking', color: '#10B981', icon: Trophy },
];

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
type CompetitorEntry = {
  name: string;
  url: string;
  screenshot: File | null;
  screenshotPreview: string | null;
};

type CompetitorResult = {
  name: string;
  url?: string;
  strengths: string[];
  weaknesses: string[];
  threat_level: 'HIGH' | 'MEDIUM' | 'LOW';
  positioning: string;
  visual_score?: number;
};

type SwotData = {
  competitors: CompetitorResult[];
  opportunities: string[];
  threats: string[];
  insights: string[];
  counter_strategies: string[];
  ranked_threats: string[];
  recommended_positioning: string;
  market_gap: string;
};

type PipelineStageStatus = 'idle' | 'running' | 'done' | 'error';
type PipelineState = Record<'deepseek' | 'vision' | 'gpt-oss' | 'nemotron', PipelineStageStatus>;
type WarmState     = 'idle' | 'pinging' | 'awake';

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
function toBase64(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload  = () => res((r.result as string).split(',')[1]);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

/** Turn any thrown value into a human-readable string. */
function extractErrorMessage(err: unknown): string {
  if (err instanceof TypeError && err.message.toLowerCase().includes('fetch'))
    return 'Cannot reach the server. It may still be waking up — wait 10 seconds and retry.';
  if (err instanceof Error && err.message) return err.message;
  return 'Analysis failed — please try again.';
}

/**
 * Safely pull the error detail from a FastAPI response body.
 * FastAPI can return detail as:
 *   • a plain string  → return as-is
 *   • an array of validation objects  → join msg fields
 *   • an arbitrary object  → JSON.stringify
 *   • missing  → fall back to HTTP status text
 */
function extractApiError(
  body: Record<string, unknown>,
  status: number,
  statusText: string,
): string {
  const d = body.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d))
    return d
      .map((x: unknown) =>
        x && typeof x === 'object' && 'msg' in x
          ? String((x as { msg: unknown }).msg)
          : JSON.stringify(x),
      )
      .join(' · ');
  if (d && typeof d === 'object') return JSON.stringify(d);
  return `Server error ${status} — ${statusText}`;
}

function ThreatBadge({ level }: { level: string }) {
  const map: Record<string, string> = {
    HIGH:   'bg-red-500/20 text-red-400 border border-red-500/40',
    MEDIUM: 'bg-amber-500/20 text-amber-400 border border-amber-500/40',
    LOW:    'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40',
  };
  return (
    <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${map[level] ?? map.MEDIUM}`}>
      {level}
    </span>
  );
}

// ─────────────────────────────────────────────
// PRE-WARM — polls /health until server is up (max 40 s)
// ─────────────────────────────────────────────
async function prewarmServer(signal: AbortSignal): Promise<void> {
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline) {
    if (signal.aborted) return;
    try {
      const r = await fetch(`${BACKEND}/health`, { signal, cache: 'no-store' });
      if (r.ok) return;
    } catch { /* still sleeping */ }
    await new Promise(r => setTimeout(r, 3_000));
  }
}

// ─────────────────────────────────────────────
// ELAPSED TIMER HOOK
// ─────────────────────────────────────────────
function useElapsedTimer(running: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (running) {
      startRef.current = Date.now();
      setElapsed(0);
      const id = setInterval(
        () => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)),
        500,
      );
      return () => clearInterval(id);
    }
    setElapsed(0);
  }, [running]);

  return elapsed;
}

// ─────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────
export default function SWOTWorkspace() {
  const router = useRouter();

  // — form
  const [brandName,   setBrandName]   = useState('');
  const [industry,    setIndustry]    = useState('');
  const [competitors, setCompetitors] = useState<CompetitorEntry[]>([
    { name: '', url: '', screenshot: null, screenshotPreview: null },
    { name: '', url: '', screenshot: null, screenshotPreview: null },
  ]);

  // — analysis
  const [loading,    setLoading]    = useState(false);
  const [warmState,  setWarmState]  = useState<WarmState>('idle');
  const [swotData,   setSwotData]   = useState<SwotData | null>(null);
  const [error,      setError]      = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [pipeline,   setPipeline]   = useState<PipelineState>({
    deepseek: 'idle', vision: 'idle', 'gpt-oss': 'idle', nemotron: 'idle',
  });

  // — UI
  const [activeTab,    setActiveTab]    = useState<'swot' | 'comparison' | 'insights'>('swot');
  const [expandedComp, setExpandedComp] = useState<number | null>(null);

  const controllerRef = useRef<AbortController | null>(null);
  const fileInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const elapsed       = useElapsedTimer(loading);

  // ── form helpers ──────────────────────────────
  const addCompetitor = () =>
    competitors.length < 3 &&
    setCompetitors(p => [...p, { name: '', url: '', screenshot: null, screenshotPreview: null }]);

  const removeCompetitor = (i: number) =>
    setCompetitors(p => p.filter((_, idx) => idx !== i));

  const updateCompetitor = <K extends keyof CompetitorEntry>(
    i: number, key: K, val: CompetitorEntry[K],
  ) => setCompetitors(p => p.map((c, idx) => idx === i ? { ...c, [key]: val } : c));

  const handleFileChange = useCallback((i: number, file: File | null) => {
    if (!file) return;
    setCompetitors(p =>
      p.map((c, idx) =>
        idx === i ? { ...c, screenshot: file, screenshotPreview: URL.createObjectURL(file) } : c,
      ),
    );
  }, []);

  // ── pipeline helpers ──────────────────────────
  const setStage = (s: keyof PipelineState, v: PipelineStageStatus) =>
    setPipeline(p => ({ ...p, [s]: v }));

  const resetPipeline = () =>
    setPipeline({ deepseek: 'idle', vision: 'idle', 'gpt-oss': 'idle', nemotron: 'idle' });

  const cancelAll = () => {
    controllerRef.current?.abort();
    setLoading(false);
    resetPipeline();
    setWarmState('idle');
  };

  // ── MAIN ANALYSIS ─────────────────────────────
  const handleAnalyze = async (isRetry = false) => {
    if (loading) return;
    const filled = competitors.filter(c => c.name.trim());
    if (!filled.length) { setError('Add at least one competitor name.'); return; }

    setLoading(true);
    setError(null);
    setSwotData(null);
    resetPipeline();
    setWarmState('idle');
    if (!isRetry) setRetryCount(0);

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    // Hard-ceiling timeout: prewarm budget (40 s) + analysis budget (120 s)
    const hardTimeout = setTimeout(() => {
      controller.abort();
      setError(
        'Request timed out (160 s total). The NVIDIA API is under heavy load right now — ' +
        'please wait 15 seconds and retry.',
      );
      setLoading(false);
      setWarmState('idle');
      resetPipeline();
    }, 160_000);

    try {
      // ── Step 0: wake Render free-tier server ──────
      setWarmState('pinging');
      await prewarmServer(controller.signal);
      if (controller.signal.aborted) return;
      setWarmState('awake');

      // ── Build request payload ──────────────────────
      const payload = await Promise.all(
        filled.slice(0, 3).map(async c => ({
          name:           c.name,
          url:            c.url  || undefined,
          screenshot_b64: c.screenshot ? await toBase64(c.screenshot) : undefined,
        })),
      );

      // ── Stages 1 + 2: fire (DeepSeek + Vision run in parallel server-side) ──
      setStage('deepseek', 'running');
      setStage('vision',   'running');

      const res = await fetch(`${BACKEND}/api/competitor/analyze`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        signal:  controller.signal,
        body: JSON.stringify({
          competitors:             payload,
          brand_name:              brandName || 'My Brand',
          industry:                industry  || 'General',
          models: {
            reasoning: 'deepseek-ai/deepseek-v3.2',
            vision:    'meta/llama-3.2-90b-vision-instruct',
            strategy:  'openai/gpt-oss-120b',
            ranking:   'nvidia/nemotron-3-nano-30b-a3b',
          },
          include_visual_analysis: payload.some(c => c.screenshot_b64 || c.url),
        }),
      });

      // Read body ONCE immediately — never call .json() twice on the same response
      const body = await res.json().catch(() => ({})) as Record<string, unknown>;

      if (!res.ok) {
        setStage('deepseek', 'error');
        setStage('vision',   'error');
        // extractApiError handles string | array | object | missing detail
        throw new Error(extractApiError(body, res.status, res.statusText));
      }

      setStage('deepseek', 'done');
      setStage('vision',   'done');

      // ── Stages 3 + 4: server already ran these in parallel ────
      setStage('gpt-oss',  'running');
      setStage('nemotron', 'running');
      await new Promise(r => setTimeout(r, 500)); // brief visual beat

      const data = (body.analysis ?? body) as SwotData;

      setStage('gpt-oss',  (data.counter_strategies?.length ?? 0) > 0 ? 'done' : 'error');
      setStage('nemotron', (data.ranked_threats?.length      ?? 0) > 0 ? 'done' : 'error');

      setSwotData({
        competitors:             data.competitors             ?? [],
        opportunities:           data.opportunities           ?? [],
        threats:                 data.threats                 ?? [],
        insights:                data.insights                ?? [],
        counter_strategies:      data.counter_strategies      ?? [],
        ranked_threats:          data.ranked_threats          ?? data.threats ?? [],
        recommended_positioning: data.recommended_positioning ?? '',
        market_gap:              data.market_gap              ?? '',
      });

      setActiveTab('swot');
      clearTimeout(hardTimeout);

    } catch (err: unknown) {
      clearTimeout(hardTimeout);
      if (err instanceof Error && err.name === 'AbortError') return;
      // extractErrorMessage always returns a readable string — never [object Object]
      setError(extractErrorMessage(err));
      setWarmState('idle');
      resetPipeline();
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    setRetryCount(c => c + 1);
    handleAnalyze(true);
  };

  const handleSaveAndContinue = () => {
    if (!swotData) return;
    try {
      sessionStorage.setItem('maa_swot_data', JSON.stringify({
        swot: swotData, brand: brandName, industry, timestamp: Date.now(),
      }));
    } catch { /* storage unavailable */ }
    router.push('/auth/signup/strategy-engine');
  };

  // ── derived SWOT buckets ──────────────────────
  const swotBuckets: Record<string, string[]> = {
    S: swotData?.competitors?.flatMap(c => c.strengths?.slice(0, 3)  ?? []) ?? [],
    W: swotData?.competitors?.flatMap(c => c.weaknesses?.slice(0, 3) ?? []) ?? [],
    O: swotData?.opportunities ?? [],
    T: swotData?.threats       ?? [],
  };

  // ── dynamic button label ──────────────────────
  const loadingLabel =
    warmState === 'pinging'
      ? `Waking server… (${elapsed}s)`
      : `Running Pipeline… (${elapsed}s)`;

  // ─────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────
  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Violet-Void', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: `url('${SUPABASE}/swot.jpg')` }} />
      <div className="fixed inset-0 -z-10 bg-black/60" />

      {/* Logo */}
      <div className="fixed top-5 left-6 z-50 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden border border-white/30">
          <Image src={`${SUPABASE}/logo88.jpg`} alt="MAA" width={40} height={40} className="object-cover" />
        </div>
        <div>
          <p className="text-sm font-black uppercase tracking-wider text-white">Marketing As Art</p>
          <p className="text-[8px] font-mono text-white/50">SWOT Intelligence — 4-Model Pipeline</p>
        </div>
      </div>

      {/* Scaler */}
      <div className="relative w-full"
        style={{ transform: 'scale(0.82)', transformOrigin: 'top left', width: 'calc(100% / 0.82)', minHeight: 'calc(100vh / 0.82)' }}>
        <div className="relative z-10 flex flex-col min-h-screen px-10 pt-24 pb-8 gap-5">

          {/* ══ INPUT PANEL ══════════════════════════ */}
          <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-5 space-y-4">
            {/* Brand + Industry */}
            <div className="flex gap-3 flex-wrap items-end">
              <div>
                <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Your Brand</label>
                <input type="text" value={brandName} onChange={e => setBrandName(e.target.value)}
                  placeholder="Brand name..."
                  className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20 w-44" />
              </div>
              <div>
                <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Industry</label>
                <input type="text" value={industry} onChange={e => setIndustry(e.target.value)}
                  placeholder="e.g. Fashion, SaaS…"
                  className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20 w-44" />
              </div>
            </div>

            {/* Competitors */}
            <div>
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-2">
                Competitors — name, URL, and/or screenshot (max 3)
              </label>
              <div className="space-y-2">
                {competitors.map((c, i) => (
                  <div key={i} className="flex items-center gap-2 flex-wrap">
                    <input type="text" value={c.name} onChange={e => updateCompetitor(i, 'name', e.target.value)}
                      placeholder={`Competitor ${i + 1} name`}
                      className="w-36 bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20" />
                    <div className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-xl px-3 py-2 w-52">
                      <Link size={10} className="text-sky-400 shrink-0" />
                      <input type="url" value={c.url} onChange={e => updateCompetitor(i, 'url', e.target.value)}
                        placeholder="https://competitor.com"
                        className="flex-1 bg-transparent text-white text-xs outline-none placeholder:text-white/20 min-w-0" />
                    </div>
                    <input type="file" accept="image/*"
                      ref={el => { fileInputRefs.current[i] = el; }} className="hidden"
                      onChange={e => handleFileChange(i, e.target.files?.[0] ?? null)} />
                    <button onClick={() => fileInputRefs.current[i]?.click()}
                      className="flex items-center gap-1 bg-purple-500/20 border border-purple-500/30 rounded-xl px-3 py-2 text-purple-300 hover:bg-purple-500/30 text-xs transition-colors">
                      <Upload size={10} />{c.screenshot ? 'Change' : 'Screenshot'}
                    </button>
                    {c.screenshotPreview && (
                      <div className="relative w-8 h-8 rounded-lg overflow-hidden border border-purple-500/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={c.screenshotPreview} alt="" className="object-cover w-full h-full" />
                        <button onClick={() => updateCompetitor(i, 'screenshot', null)}
                          className="absolute inset-0 bg-black/60 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                          <X size={10} className="text-white" />
                        </button>
                      </div>
                    )}
                    {competitors.length > 1 && (
                      <button onClick={() => removeCompetitor(i)} className="text-white/30 hover:text-red-400 transition-colors">
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {competitors.length < 3 && (
                <button onClick={addCompetitor}
                  className="mt-2 flex items-center gap-1 text-white/40 hover:text-white text-xs transition-colors">
                  <Plus size={12} />Add competitor
                </button>
              )}
            </div>

            {/* CTA row */}
            <div className="flex items-center gap-4 flex-wrap">
              <button onClick={() => handleAnalyze()} disabled={loading}
                className="flex items-center gap-2 px-6 py-2.5 bg-emerald-500 text-black font-black uppercase text-xs tracking-widest rounded-xl hover:bg-emerald-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(16,185,129,0.3)]">
                {loading
                  ? <><Sparkles size={14} className="animate-spin" />{loadingLabel}</>
                  : <><BarChart3 size={14} />Run SWOT Intelligence</>}
              </button>
              {swotData && !loading && (
                <div className="flex items-center gap-2">
                  <CheckCircle size={14} className="text-green-400" />
                  <span className="text-green-400 text-[10px] font-bold uppercase tracking-widest">Analysis Complete</span>
                </div>
              )}
              {loading && (
                <button onClick={cancelAll}
                  className="text-white/30 hover:text-white/60 text-[10px] underline transition-colors">Cancel</button>
              )}
            </div>
          </div>

          {/* ══ PRE-WARM BANNER ══════════════════════ */}
          {warmState === 'pinging' && (
            <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl px-5 py-3 flex items-start gap-3">
              <Wifi size={14} className="text-sky-400 animate-pulse shrink-0 mt-0.5" />
              <div>
                <p className="text-sky-400 text-xs font-bold">Waking up the analysis server… ({elapsed}s)</p>
                <p className="text-white/30 text-[10px] mt-0.5 leading-relaxed">
                  Render free tier sleeps after inactivity. First wake takes ~15–30 s — then analysis fires instantly.
                </p>
              </div>
            </div>
          )}

          {/* ══ PIPELINE RUNNING BANNER ══════════════ */}
          {loading && warmState === 'awake' && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-5 py-3 flex items-center gap-3">
              <Clock size={14} className="text-emerald-400 animate-pulse shrink-0" />
              <div>
                <p className="text-emerald-400 text-xs font-bold">
                  4-Model pipeline running… ({elapsed}s elapsed)
                </p>
                <p className="text-white/30 text-[10px] mt-0.5">
                  DeepSeek is reasoning · Vision scanning · GPT-OSS + Nemotron firing in parallel. Typically 20–60 s.
                </p>
              </div>
            </div>
          )}

          {/* ══ 4-MODEL PIPELINE STATUS ══════════════ */}
          <div className="grid grid-cols-4 gap-3">
            {PIPELINE_STAGES.map(stage => {
              const status = pipeline[stage.id as keyof PipelineState];
              const Icon   = stage.icon;
              return (
                <div key={stage.id}
                  className={`relative rounded-xl p-3 border transition-all duration-500 ${
                    status === 'done'    ? 'border-emerald-500/40 bg-emerald-500/10' :
                    status === 'running' ? 'border-white/30 bg-white/10' :
                    status === 'error'   ? 'border-red-500/40 bg-red-500/10' :
                    'border-white/10 bg-white/5'
                  }`}>
                  {status === 'running' && (
                    <div className="absolute inset-0 rounded-xl animate-pulse"
                      style={{ backgroundColor: `${stage.color}10`, border: `1px solid ${stage.color}40` }} />
                  )}
                  <div className="relative flex items-start gap-2">
                    <Icon size={14}
                      style={{ color: status === 'done' ? '#10B981' : status === 'running' ? stage.color : '#ffffff30' }}
                      className={status === 'running' ? 'animate-pulse' : ''} />
                    <div className="min-w-0">
                      <p className="text-white/80 text-[9px] font-black uppercase tracking-widest truncate">{stage.label}</p>
                      <p className="text-white/30 text-[8px] leading-tight">{stage.role}</p>
                    </div>
                    {status === 'done'    && <CheckCircle size={10} className="ml-auto shrink-0 text-emerald-400" />}
                    {status === 'running' && <Sparkles    size={10} className="ml-auto shrink-0 text-white animate-spin" />}
                    {status === 'error'   && <AlertCircle size={10} className="ml-auto shrink-0 text-red-400" />}
                  </div>
                </div>
              );
            })}
          </div>

          {/* ══ ERROR BANNER ═════════════════════════ */}
          {error && (
            <div className="flex items-start justify-between gap-4 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
              <div className="flex items-start gap-3 min-w-0">
                <AlertCircle size={14} className="text-red-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  {/* break-words prevents long server messages from overflowing */}
                  <p className="text-red-300 text-xs leading-relaxed break-words">{error}</p>
                  <p className="text-white/30 text-[10px] mt-1 leading-relaxed">
                    {retryCount === 0
                      ? 'Tip: if the server just woke up, wait 10 s — the next call is usually much faster.'
                      : `Retry ${retryCount}. NVIDIA has occasional high-load windows; waiting 30 s before retrying helps.`}
                  </p>
                </div>
              </div>
              <button onClick={handleRetry}
                className="flex items-center gap-1 text-white/50 hover:text-white text-[10px] border border-white/20 rounded-lg px-3 py-1.5 transition-colors whitespace-nowrap shrink-0">
                <RefreshCw size={10} />{retryCount > 0 ? `Retry #${retryCount + 1}` : 'Retry'}
              </button>
            </div>
          )}

          {/* ══ RESULT TABS ══════════════════════════ */}
          {(swotData || loading) && (
            <div className="flex gap-1 bg-white/5 border border-white/10 rounded-xl p-1 w-fit">
              {(['swot', 'comparison', 'insights'] as const).map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)} disabled={!swotData}
                  className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors ${
                    activeTab === tab ? 'bg-emerald-500 text-black' : 'text-white/40 hover:text-white/70 disabled:opacity-30'
                  }`}>
                  {tab === 'swot' ? 'SWOT Matrix' : tab === 'comparison' ? 'Competitor Map' : 'Insights'}
                </button>
              ))}
            </div>
          )}

          {/* ══ TAB: SWOT MATRIX ═════════════════════ */}
          {activeTab === 'swot' && (
            <div className="grid grid-cols-2 gap-4 flex-1">
              {CATEGORIES.map(cat => (
                <div key={cat.id} className="relative overflow-hidden rounded-2xl min-h-[200px] flex flex-col">
                  <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url('${cat.bg}')` }} />
                  <div className="absolute inset-0 bg-black/60" />
                  <div className="absolute top-0 left-0 right-0 h-1 rounded-t-2xl" style={{ backgroundColor: cat.color }} />
                  <div className="relative z-10 flex flex-col h-full p-6">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        <cat.icon size={20} style={{ color: cat.color }} />
                        <h3 className={`text-lg font-black uppercase tracking-widest ${cat.textColor}`}>{cat.title}</h3>
                      </div>
                      <span className="text-[9px] font-mono opacity-60" style={{ color: cat.color }}>
                        {swotBuckets[cat.id].length} signals
                      </span>
                    </div>
                    <div className="flex-1">
                      {swotBuckets[cat.id].length > 0 ? (
                        <ul className="space-y-2">
                          {swotBuckets[cat.id].slice(0, 5).map((item, i) => (
                            <li key={i} className="flex items-start gap-2 text-[10px] text-white/90 font-medium leading-relaxed">
                              <span className="mt-0.5 shrink-0" style={{ color: cat.color }}>›</span>{item}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="italic text-[10px] text-white/25 uppercase font-bold tracking-tighter">
                          {loading ? 'Scanning market signals…' : 'Awaiting Intelligence Scan…'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ══ TAB: COMPETITOR MAP ══════════════════ */}
          {activeTab === 'comparison' && swotData && (
            <div className="space-y-3">
              {swotData.competitors.length === 0 && (
                <p className="text-white/30 text-xs italic text-center py-8">No competitor data returned.</p>
              )}
              {swotData.competitors.map((comp, i) => (
                <div key={i} className="bg-white/8 border border-white/15 rounded-2xl overflow-hidden">
                  <button onClick={() => setExpandedComp(expandedComp === i ? null : i)}
                    className="w-full flex items-center justify-between px-5 py-3 text-left">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[9px] font-black text-white/50">{i + 1}</div>
                      <span className="text-white font-black text-sm">{comp.name}</span>
                      {comp.url && <span className="text-white/30 text-[9px] font-mono truncate max-w-[200px]">{comp.url}</span>}
                      <ThreatBadge level={comp.threat_level || 'MEDIUM'} />
                      {comp.visual_score !== undefined && (
                        <span className="text-[9px] text-purple-400 font-bold">Visual: {comp.visual_score}/10</span>
                      )}
                    </div>
                    {expandedComp === i
                      ? <ChevronUp   size={14} className="text-white/40" />
                      : <ChevronDown size={14} className="text-white/40" />}
                  </button>
                  {expandedComp === i && (
                    <div className="px-5 pb-4 grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
                      <div>
                        <p className="text-emerald-400 text-[9px] font-black uppercase tracking-widest mb-2">Strengths</p>
                        <ul className="space-y-1">
                          {(comp.strengths || []).map((s, j) => (
                            <li key={j} className="text-[10px] text-white/80 flex items-start gap-1.5">
                              <span className="text-emerald-400 mt-0.5">›</span>{s}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="text-amber-400 text-[9px] font-black uppercase tracking-widest mb-2">Weaknesses</p>
                        <ul className="space-y-1">
                          {(comp.weaknesses || []).map((w, j) => (
                            <li key={j} className="text-[10px] text-white/80 flex items-start gap-1.5">
                              <span className="text-amber-400 mt-0.5">›</span>{w}
                            </li>
                          ))}
                        </ul>
                      </div>
                      {comp.positioning && (
                        <div className="col-span-2 bg-white/5 rounded-xl p-3">
                          <p className="text-sky-400 text-[9px] font-black uppercase tracking-widest mb-1">Market Positioning</p>
                          <p className="text-white/70 text-[10px] leading-relaxed">{comp.positioning}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ══ TAB: INSIGHTS ════════════════════════ */}
          {activeTab === 'insights' && swotData && (
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white/8 border border-white/15 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Lightbulb size={14} className="text-yellow-400" />
                  <p className="text-yellow-400 text-[9px] font-black uppercase tracking-widest">Key Insights</p>
                </div>
                {swotData.insights.length > 0 ? (
                  <ul className="space-y-2">
                    {swotData.insights.map((ins, i) => (
                      <li key={i} className="text-[10px] text-white/80 flex items-start gap-2 leading-relaxed">
                        <span className="text-yellow-400 mt-0.5 shrink-0">{i + 1}.</span>{ins}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-white/20 text-[10px] italic">No insights extracted.</p>}
              </div>

              <div className="bg-white/8 border border-white/15 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Crosshair size={14} className="text-red-400" />
                  <p className="text-red-400 text-[9px] font-black uppercase tracking-widest">Counter-Strategies</p>
                  <span className="text-[8px] text-white/30 font-mono ml-auto">GPT-OSS 120B</span>
                </div>
                {swotData.counter_strategies.length > 0 ? (
                  <ul className="space-y-2">
                    {swotData.counter_strategies.map((cs, i) => (
                      <li key={i} className="text-[10px] text-white/80 flex items-start gap-2 leading-relaxed">
                        <span className="text-red-400 mt-0.5 shrink-0">›</span>{cs}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-white/20 text-[10px] italic">No counter-strategies generated.</p>}
              </div>

              <div className="bg-white/8 border border-white/15 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Trophy size={14} className="text-emerald-400" />
                  <p className="text-emerald-400 text-[9px] font-black uppercase tracking-widest">Nemotron Threat Ranking</p>
                  <span className="text-[8px] text-white/30 font-mono ml-auto">nemotron-nano</span>
                </div>
                {swotData.ranked_threats.length > 0 ? (
                  <ol className="space-y-2">
                    {swotData.ranked_threats.map((t, i) => (
                      <li key={i} className="text-[10px] text-white/80 flex items-start gap-2 leading-relaxed">
                        <span className={`shrink-0 font-black mt-0.5 ${
                          i === 0 ? 'text-red-400' : i === 1 ? 'text-amber-400' : 'text-white/40'
                        }`}>#{i + 1}</span>{t}
                      </li>
                    ))}
                  </ol>
                ) : <p className="text-white/20 text-[10px] italic">No ranked threats.</p>}
              </div>

              <div className="bg-white/8 border border-white/15 rounded-2xl p-5 space-y-4">
                {swotData.market_gap && (
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <TrendingUp size={14} className="text-sky-400" />
                      <p className="text-sky-400 text-[9px] font-black uppercase tracking-widest">Market Gap</p>
                    </div>
                    <p className="text-white/80 text-[10px] leading-relaxed">{swotData.market_gap}</p>
                  </div>
                )}
                {swotData.recommended_positioning && (
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <Shield size={14} className="text-emerald-400" />
                      <p className="text-emerald-400 text-[9px] font-black uppercase tracking-widest">Recommended Positioning</p>
                    </div>
                    <p className="text-white/80 text-[10px] leading-relaxed">{swotData.recommended_positioning}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Positioning banner */}
          {swotData?.recommended_positioning && activeTab === 'swot' && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-5 py-3">
              <p className="text-emerald-400 text-[9px] uppercase tracking-widest font-bold mb-1">
                DeepSeek · AI Recommended Positioning
              </p>
              <p className="text-white text-xs leading-relaxed">{swotData.recommended_positioning}</p>
            </div>
          )}

          {/* Action bar */}
          <div className="flex gap-4">
            <button onClick={() => handleAnalyze()} disabled={loading}
              className="flex-1 py-4 bg-emerald-500 text-black font-black uppercase tracking-[0.3em] text-xs hover:bg-emerald-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed rounded-xl flex items-center justify-center gap-3">
              {loading
                ? <><Sparkles size={16} className="animate-spin" />{loadingLabel}</>
                : <><BarChart3 size={16} />Run Intelligence Analysis</>}
            </button>
            {swotData && (
              <button onClick={handleSaveAndContinue}
                className="px-8 py-4 bg-white/10 border border-white/20 text-white font-black uppercase tracking-[0.3em] text-xs rounded-xl hover:bg-white/20 transition-colors flex items-center gap-3 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
                Save & Strategy Engine <ArrowRight size={16} className="text-emerald-400" />
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}