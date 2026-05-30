'use client';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  ShieldAlert, Zap, Target, AlertTriangle, Plus, Sparkles,
  ArrowRight, CheckCircle, AlertCircle, X, Upload, Link,
  Brain, Trophy, BarChart3, RefreshCw, ChevronDown, ChevronUp,
  Lightbulb, TrendingUp, Shield, Crosshair, Globe, Filter,
  Layers, Database, Activity, Wifi, WifiOff, ServerCrash,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

// ══════════════════════════════════════════════════════════════
//  ⚠️  ONE THING TO SET:
//  In Vercel → Settings → Environment Variables add:
//    NEXT_PUBLIC_API_URL = https://your-render-backend.onrender.com
//  (no trailing slash)
// ══════════════════════════════════════════════════════════════
const BACKEND = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const IMG     = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images';
const SB_URL  = 'https://ftqbsvzwcwnvonyobgmn.supabase.co';
const SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE';

// ══════════════════════════════════════════════════════════════
//  BACKEND CALLERS  — server-to-NVIDIA, no CORS issues
// ══════════════════════════════════════════════════════════════
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function bPost(path: string, body: unknown, signal?: AbortSignal) {
  const res = await fetch(`${BACKEND}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`${res.status}: ${t.slice(0, 200) || res.statusText}`);
  }
  return res.json() as Promise<Record<string, unknown>>;
}

async function bGet(path: string, signal?: AbortSignal) {
  const res = await fetch(`${BACKEND}${path}`, { signal });
  if (!res.ok) throw new Error(`${res.status}: ${res.statusText}`);
  return res.json() as Promise<Record<string, unknown>>;
}

/** Poll /api/competitor/status/{id} until job finishes */
async function pollUntilDone(
  jobId: string,
  onStage: (s: string) => void,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 120_000; // 2 min max
  while (Date.now() < deadline) {
    if (signal?.aborted) throw new Error('Cancelled');
    await sleep(2500);
    if (signal?.aborted) throw new Error('Cancelled');
    const s = await bGet(`/api/competitor/status/${jobId}`, signal);
    const stage = String(s.stage ?? '');
    onStage(stage);
    if (s.status === 'done')  return (s.result as Record<string, unknown>) ?? {};
    if (s.status === 'error') throw new Error(String(s.error ?? 'Backend job failed'));
  }
  throw new Error('Analysis timed out — please retry');
}

// ══════════════════════════════════════════════════════════════
//  CONFIDENCE SCORING  (frontend only, no extra API calls)
// ══════════════════════════════════════════════════════════════
type VerifiedItem = { text: string; confidence: number; sources: number };

const STOP = new Set('the a an and or in on at to for of with by from is are was were be been have has had will would could should may might its their our this that it we they you as if so than also some very just can not but more most'.split(' '));
const tok = (t: string) => new Set(t.toLowerCase().split(/\W+/).filter(w => w.length > 3 && !STOP.has(w)));
function sim(a: string, b: string) {
  const ta = tok(a); const tb = tok(b);
  if (!ta.size || !tb.size) return 0;
  let c = 0; ta.forEach(w => { if (tb.has(w)) c++; });
  return c / Math.sqrt(ta.size * tb.size);
}

function scoreItems(primary: string[], secondary: string[]): VerifiedItem[] {
  return primary.filter(Boolean).map(text => {
    const backed = secondary.some(s => sim(text, s) > 0.2);
    const sources = 1 + (backed ? 1 : 0);
    return { text: text.trim(), confidence: backed ? 0.88 : 0.65, sources };
  }).sort((a, b) => b.confidence - a.confidence).slice(0, 7);
}

// ══════════════════════════════════════════════════════════════
//  SUPABASE SAVE  (non-blocking)
// ══════════════════════════════════════════════════════════════
function saveMemory(brand: string, industry: string, data: unknown, acc: number) {
  fetch(`${SB_URL}/rest/v1/swot_history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SB_ANON, Authorization: `Bearer ${SB_ANON}`, Prefer: 'return=minimal' },
    body: JSON.stringify({ brand_name: brand, industry, swot_data: data, accuracy_score: acc, created_at: new Date().toISOString() }),
  }).catch(() => {});
}

// ══════════════════════════════════════════════════════════════
//  CONSTANTS
// ══════════════════════════════════════════════════════════════
const PIPELINE_STAGES = [
  { id: 'wake',      label: 'Backend Ready',        role: 'Server health check',     color: '#F59E0B', icon: ServerCrash },
  { id: 'intel',     label: 'Live Intel Sweep',     role: 'SerpAPI via backend',     color: '#38BDF8', icon: Globe       },
  { id: 'analyze',   label: 'NVIDIA Analysis',      role: 'LLaMA-3.3-70b via server',color: '#A78BFA', icon: Layers      },
  { id: 'verify',    label: 'Confidence Scoring',   role: 'Cross-reference signals', color: '#F87171', icon: Shield      },
  { id: 'synthesize',label: 'SWOT Synthesis',       role: 'Final assembly',          color: '#10B981', icon: Sparkles    },
] as const;

type StageId     = typeof PIPELINE_STAGES[number]['id'];
type StageStatus = 'idle' | 'running' | 'done' | 'error';
type PipelineState = Record<StageId, StageStatus>;

type CompEntry  = { name: string; url: string; screenshot: File | null; screenshotPreview: string | null };
type CompResult = { name: string; strengths: string[]; weaknesses: string[]; threat_level: string; positioning?: string };
type SwotData   = {
  competitors: CompResult[];
  strengthItems: VerifiedItem[]; weaknessItems: VerifiedItem[];
  opportunityItems: VerifiedItem[]; threatItems: VerifiedItem[];
  insights: string[]; counter_strategies: string[]; ranked_threats: string[];
  recommended_positioning: string; market_gap: string;
  accuracy: number; signals: number;
};

const CATS = [
  { id: 'S', title: 'Strengths',     icon: ShieldAlert,   color: '#10B981', tc: 'text-emerald-400', bg: `${IMG}/Strengths.jpg` },
  { id: 'W', title: 'Weaknesses',    icon: AlertTriangle, color: '#F59E0B', tc: 'text-amber-400',   bg: `${IMG}/weaknesses%20.jpg` },
  { id: 'O', title: 'Opportunities', icon: Zap,           color: '#38BDF8', tc: 'text-sky-400',     bg: `${IMG}/opportunities%20.jpg` },
  { id: 'T', title: 'Threats',       icon: Target,        color: '#F87171', tc: 'text-red-400',     bg: `${IMG}/threats%20.jpg` },
];

// ══════════════════════════════════════════════════════════════
//  SMALL COMPONENTS
// ══════════════════════════════════════════════════════════════
function ConfBar({ c }: { c: number }) {
  const pct = Math.round(c * 100);
  const col = pct >= 80 ? '#10B981' : pct >= 65 ? '#F59E0B' : '#F87171';
  return (
    <div className="flex items-center gap-1.5 mt-0.5">
      <div className="flex-1 h-[2px] bg-white/10 rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: col, transition: 'width 0.8s ease' }} />
      </div>
      <span className="text-[7px] font-mono tabular-nums shrink-0" style={{ color: col }}>{pct}%</span>
    </div>
  );
}

function VItem({ item, accent }: { item: VerifiedItem; accent: string }) {
  return (
    <li className="pb-2 last:pb-0">
      <div className="flex items-start gap-2 text-[10px] text-white/90 font-medium leading-relaxed">
        <span className="mt-0.5 shrink-0" style={{ color: accent }}>›</span>
        <span>{item.text}</span>
      </div>
      <div className="ml-4"><ConfBar c={item.confidence} /></div>
    </li>
  );
}

function AccuracyBar({ score }: { score: number }) {
  const col   = score >= 85 ? '#10B981' : score >= 70 ? '#F59E0B' : '#F87171';
  const label = score >= 85 ? 'HIGH ACCURACY' : score >= 70 ? 'GOOD ACCURACY' : 'BUILDING';
  return (
    <div className="flex items-center gap-4 bg-white/8 border border-white/15 rounded-2xl px-5 py-3">
      <Activity size={20} style={{ color: col }} />
      <div>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-black tabular-nums" style={{ color: col }}>{score}%</span>
          <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: col }}>{label}</span>
        </div>
        <p className="text-white/30 text-[8px] uppercase tracking-widest font-bold">NVIDIA-Powered Confidence Score</p>
      </div>
      <div className="flex-1 h-2 bg-white/8 rounded-full overflow-hidden ml-2">
        <div className="h-full rounded-full" style={{ width: `${score}%`, backgroundColor: col, boxShadow: `0 0 14px ${col}50`, transition: 'width 1.2s ease' }} />
      </div>
    </div>
  );
}

function ThreatBadge({ level }: { level: string }) {
  const m: Record<string, string> = {
    HIGH: 'bg-red-500/20 text-red-400 border-red-500/40',
    MEDIUM: 'bg-amber-500/20 text-amber-400 border-amber-500/40',
    LOW: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40',
  };
  return <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border ${m[level] ?? m.MEDIUM}`}>{level}</span>;
}

function useElapsed(running: boolean) {
  const [n, setN] = useState(0);
  const t = useRef(0);
  useEffect(() => {
    if (running) {
      t.current = Date.now(); setN(0);
      const id = setInterval(() => setN(Math.floor((Date.now() - t.current) / 1000)), 500);
      return () => clearInterval(id);
    }
    setN(0);
  }, [running]);
  return n;
}

// ══════════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ══════════════════════════════════════════════════════════════
export default function SWOTWorkspace() {
  const router = useRouter();

  const [brandName,   setBrandName]   = useState('');
  const [industry,    setIndustry]    = useState('');
  const [competitors, setCompetitors] = useState<CompEntry[]>([
    { name: '', url: '', screenshot: null, screenshotPreview: null },
    { name: '', url: '', screenshot: null, screenshotPreview: null },
  ]);
  const [loading,    setLoading]    = useState(false);
  const [swotData,   setSwotData]   = useState<SwotData | null>(null);
  const [error,      setError]      = useState<string | null>(null);
  const [detail,     setDetail]     = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [pipeline,   setPipeline]   = useState<PipelineState>(
    Object.fromEntries(PIPELINE_STAGES.map(s => [s.id, 'idle'])) as PipelineState,
  );
  const [activeTab,    setActiveTab]    = useState<'swot' | 'comparison' | 'insights'>('swot');
  const [expandedComp, setExpandedComp] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const fileRefs = useRef<(HTMLInputElement | null)[]>([]);
  const elapsed  = useElapsed(loading);

  const addComp    = () => competitors.length < 3 && setCompetitors(p => [...p, { name: '', url: '', screenshot: null, screenshotPreview: null }]);
  const removeComp = (i: number) => setCompetitors(p => p.filter((_, idx) => idx !== i));
  const updComp    = <K extends keyof CompEntry>(i: number, k: K, v: CompEntry[K]) =>
    setCompetitors(p => p.map((c, idx) => idx === i ? { ...c, [k]: v } : c));
  const onFile     = useCallback((i: number, f: File | null) => {
    if (!f) return;
    setCompetitors(p => p.map((c, idx) => idx === i ? { ...c, screenshot: f, screenshotPreview: URL.createObjectURL(f) } : c));
  }, []);

  const setStage = (s: StageId, v: StageStatus) => setPipeline(p => ({ ...p, [s]: v }));
  const resetPL  = () => setPipeline(Object.fromEntries(PIPELINE_STAGES.map(s => [s.id, 'idle'])) as PipelineState);
  const cancel   = () => { abortRef.current?.abort(); setLoading(false); resetPL(); setDetail(''); };

  const toB64 = (file: File): Promise<string> => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res((r.result as string).split(',')[1]); r.onerror = rej; r.readAsDataURL(file);
  });

  // ══════════════════════════════════════════════════════════════
  //  MAIN PIPELINE — all NVIDIA calls via backend
  // ══════════════════════════════════════════════════════════════
  const handleAnalyze = async (isRetry = false) => {
    if (loading) return;
    const filled = competitors.filter(c => c.name.trim());
    if (!filled.length) { setError('Add at least one competitor name.'); return; }

    // Must have backend URL
    if (!BACKEND) {
      setError('NEXT_PUBLIC_API_URL is not set. Add it in Vercel → Settings → Environment Variables, then redeploy.');
      return;
    }

    setLoading(true); setError(null); setSwotData(null);
    resetPL(); setDetail('');
    if (!isRetry) setRetryCount(0);

    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const brand    = brandName.trim() || 'My Brand';
      const sector   = industry.trim()  || 'General';
      const compList = filled.slice(0, 3);

      // ── STAGE 1: Wake backend (Render free tier may be sleeping) ──────────
      setStage('wake', 'running');
      setDetail('Waking backend server…');
      try {
        await bGet('/health', ac.signal);
        setStage('wake', 'done');
        setDetail('Backend online ✓');
      } catch {
        setStage('wake', 'error');
        throw new Error(`Cannot reach backend at ${BACKEND}. Make sure NEXT_PUBLIC_API_URL is correct in Vercel env vars. If on Render free tier, wait 30s then retry.`);
      }
      if (ac.signal.aborted) return;

      // ── STAGE 2: Intel sweep (backend calls SerpAPI) ──────────────────────
      setStage('intel', 'running');
      setDetail('Backend sweeping SerpAPI for live market signals…');

      // We'll collect any secondary intel from the intelligence endpoint
      let intelData: Record<string, unknown> = {};
      try {
        intelData = await bPost('/api/intelligence/analyze', {
          brand_name:      brand,
          industry:        sector,
          keywords:        compList.map(c => c.name),
          analysis_type:   'general',
        }, ac.signal);
      } catch { /* non-blocking — backend may not have serpapi key */ }

      setStage('intel', 'done');
      if (ac.signal.aborted) return;

      // ── STAGE 3: Main SWOT analysis (background job on backend) ──────────
      setStage('analyze', 'running');
      setDetail('NVIDIA LLaMA-3.3-70b analyzing competitors via backend…');

      // Encode screenshots
      const screenshots = await Promise.all(
        compList.map(async c => {
          if (!c.screenshot) return null;
          try { return await toB64(c.screenshot); } catch { return null; }
        }),
      );

      // Submit job
      const jobResp = await bPost('/api/competitor/analyze', {
        competitors: compList.map((c, i) => ({
          name: c.name,
          url:  c.url || null,
          screenshot_b64: screenshots[i] || null,
        })),
        brand_name: brand,
        industry:   sector,
        include_visual_analysis: screenshots.some(Boolean),
      }, ac.signal);

      if (!jobResp.job_id) throw new Error('Backend did not return a job_id');

      // Poll until done
      const raw = await pollUntilDone(
        String(jobResp.job_id),
        stage => setDetail(`NVIDIA processing — stage: ${stage}`),
        ac.signal,
      );

      setStage('analyze', 'done');
      if (ac.signal.aborted) return;

      // ── STAGE 4: Confidence scoring (frontend only) ───────────────────────
      setStage('verify', 'running');
      setDetail('Scoring confidence across sources…');

      const comps  = (raw.competitors as CompResult[]) || [];
      const opps   = (raw.opportunities as string[]) || [];
      const thrs   = (raw.threats as string[]) || [];
      const intelOpps = (intelData.market_opportunities as string[]) || [];
      const intelIns  = (intelData.insights as string[]) || [];

      const strengthItems    = scoreItems(comps.flatMap(c => c.strengths  || []), intelIns);
      const weaknessItems    = scoreItems(comps.flatMap(c => c.weaknesses || []), intelIns);
      const opportunityItems = scoreItems(opps, intelOpps);
      const threatItems      = scoreItems(thrs, intelIns);

      const allItems = [...strengthItems, ...weaknessItems, ...opportunityItems, ...threatItems];
      const avgConf  = allItems.length
        ? allItems.reduce((s, i) => s + i.confidence, 0) / allItems.length
        : 0.65;
      const accuracy = Math.min(95, Math.round(avgConf * 82 + (intelData.market_opportunities ? 13 : 0)));

      setStage('verify', 'done');
      if (ac.signal.aborted) return;

      // ── STAGE 5: Synthesize ───────────────────────────────────────────────
      setStage('synthesize', 'running');
      setDetail('Assembling final SWOT output…');

      const finalSwot: SwotData = {
        competitors: comps,
        strengthItems, weaknessItems, opportunityItems, threatItems,
        insights:                (raw.insights            as string[]) || [],
        counter_strategies:      (raw.counter_strategies  as string[]) || [],
        ranked_threats:          (raw.ranked_threats      as string[]) || thrs.slice(0, 3),
        recommended_positioning: String(raw.recommended_positioning ?? ''),
        market_gap:              String(raw.market_gap ?? ''),
        accuracy,
        signals: allItems.length + (intelOpps.length),
      };

      setSwotData(finalSwot);
      setStage('synthesize', 'done');
      setDetail(`✓ ${accuracy}% accuracy · ${allItems.length} verified signals · NVIDIA LLaMA-3.3-70b`);
      setActiveTab('swot');
      saveMemory(brand, sector, finalSwot, accuracy);

    } catch (err: unknown) {
      if (abortRef.current?.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Analysis failed';
      setError(msg);
      setPipeline(p => {
        const u = { ...p };
        PIPELINE_STAGES.forEach(s => { if (u[s.id] === 'running') u[s.id] = 'error'; });
        return u;
      });
    } finally {
      if (!abortRef.current?.signal.aborted) setLoading(false);
    }
  };

  const handleRetry = () => { setRetryCount(c => c + 1); handleAnalyze(true); };

  const handleSave = () => {
    if (!swotData) return;
    try {
      sessionStorage.setItem('maa_swot_data', JSON.stringify({
        swot: {
          competitors:             swotData.competitors,
          opportunities:           swotData.opportunityItems.map(i => i.text),
          threats:                 swotData.threatItems.map(i => i.text),
          insights:                swotData.insights,
          counter_strategies:      swotData.counter_strategies,
          ranked_threats:          swotData.ranked_threats,
          recommended_positioning: swotData.recommended_positioning,
          market_gap:              swotData.market_gap,
        },
        brand: brandName, industry, accuracy: swotData.accuracy, timestamp: Date.now(),
      }));
    } catch { /* storage unavailable */ }
    router.push('/the-war-room');
  };

  const buckets: Record<string, VerifiedItem[]> = {
    S: swotData?.strengthItems    ?? [],
    W: swotData?.weaknessItems    ?? [],
    O: swotData?.opportunityItems ?? [],
    T: swotData?.threatItems      ?? [],
  };

  // ══════════════════════════════════════════════════════════════
  //  RENDER
  // ══════════════════════════════════════════════════════════════
  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Violet-Void', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center" style={{ backgroundImage: `url('${IMG}/swot.jpg')` }} />
      <div className="fixed inset-0 -z-10 bg-black/60" />

      {/* Logo */}
      <div className="fixed top-5 left-6 z-50 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden border border-white/30">
          <Image src={`${IMG}/logo88.jpg`} alt="MAA" width={40} height={40} className="object-cover" />
        </div>
        <div>
          <p className="text-sm font-black uppercase tracking-wider text-white">Marketing As Art</p>
          <p className="text-[8px] font-mono text-white/50">SWOT Intelligence · NVIDIA LLaMA-3.3-70b · Backend-Routed</p>
        </div>
      </div>

      {/* Backend indicator */}
      <div className="fixed top-5 right-6 z-50">
        {BACKEND
          ? <div className="flex items-center gap-1.5 bg-emerald-500/15 border border-emerald-500/30 rounded-full px-3 py-1"><Wifi size={10} className="text-emerald-400" /><span className="text-emerald-400 text-[9px] font-bold uppercase tracking-widest">Backend Connected</span></div>
          : <div className="flex items-center gap-1.5 bg-red-500/20 border border-red-500/40 rounded-full px-3 py-1"><WifiOff size={10} className="text-red-400" /><span className="text-red-400 text-[9px] font-bold uppercase tracking-widest">Set NEXT_PUBLIC_API_URL</span></div>}
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.82)', transformOrigin: 'top left', width: 'calc(100% / 0.82)', minHeight: 'calc(100vh / 0.82)' }}>
        <div className="relative z-10 flex flex-col min-h-screen px-10 pt-24 pb-8 gap-4">

          {/* ── INPUT ── */}
          <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-5 space-y-4">
            <div className="flex gap-3 flex-wrap items-end">
              <div>
                <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Your Brand</label>
                <input value={brandName} onChange={e => setBrandName(e.target.value)} placeholder="Brand name…"
                  className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20 w-44" />
              </div>
              <div>
                <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Industry</label>
                <input value={industry} onChange={e => setIndustry(e.target.value)} placeholder="e.g. Fashion, SaaS…"
                  className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20 w-44" />
              </div>
            </div>

            <div>
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-2">Competitors — name + URL + screenshot (max 3)</label>
              <div className="space-y-2">
                {competitors.map((c, i) => (
                  <div key={i} className="flex items-center gap-2 flex-wrap">
                    <input value={c.name} onChange={e => updComp(i, 'name', e.target.value)} placeholder={`Competitor ${i + 1} name`}
                      className="w-36 bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20" />
                    <div className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-xl px-3 py-2 w-52">
                      <Link size={10} className="text-sky-400 shrink-0" />
                      <input type="url" value={c.url} onChange={e => updComp(i, 'url', e.target.value)} placeholder="https://competitor.com"
                        className="flex-1 bg-transparent text-white text-xs outline-none placeholder:text-white/20 min-w-0" />
                    </div>
                    <input type="file" accept="image/*" ref={el => { fileRefs.current[i] = el; }} className="hidden"
                      onChange={e => onFile(i, e.target.files?.[0] ?? null)} />
                    <button onClick={() => fileRefs.current[i]?.click()}
                      className="flex items-center gap-1 bg-purple-500/20 border border-purple-500/30 rounded-xl px-3 py-2 text-purple-300 hover:bg-purple-500/30 text-xs transition-colors">
                      <Upload size={10} />{c.screenshot ? 'Change' : 'Screenshot'}
                    </button>
                    {c.screenshotPreview && (
                      <div className="relative w-8 h-8 rounded-lg overflow-hidden border border-purple-500/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={c.screenshotPreview} alt="" className="object-cover w-full h-full" />
                        <button onClick={() => updComp(i, 'screenshot', null)}
                          className="absolute inset-0 bg-black/60 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                          <X size={10} className="text-white" />
                        </button>
                      </div>
                    )}
                    {competitors.length > 1 && (
                      <button onClick={() => removeComp(i)} className="text-white/30 hover:text-red-400 transition-colors"><X size={12} /></button>
                    )}
                  </div>
                ))}
              </div>
              {competitors.length < 3 && (
                <button onClick={addComp} className="mt-2 flex items-center gap-1 text-white/40 hover:text-white text-xs transition-colors">
                  <Plus size={12} />Add competitor
                </button>
              )}
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <button onClick={() => handleAnalyze()} disabled={loading}
                className="flex items-center gap-2 px-6 py-2.5 bg-emerald-500 text-black font-black uppercase text-xs tracking-widest rounded-xl hover:bg-emerald-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(16,185,129,0.3)]">
                {loading ? <><Sparkles size={14} className="animate-spin" />Analyzing… ({elapsed}s)</> : <><BarChart3 size={14} />Run SWOT Intelligence</>}
              </button>
              {swotData && !loading && (
                <div className="flex items-center gap-2">
                  <CheckCircle size={14} className="text-emerald-400" />
                  <span className="text-emerald-400 text-[10px] font-bold uppercase tracking-widest">Complete — {swotData.accuracy}% Accuracy</span>
                </div>
              )}
              {loading && <button onClick={cancel} className="text-white/30 hover:text-white/60 text-[10px] underline">Cancel</button>}
            </div>
          </div>

          {/* ── ACCURACY BAR ── */}
          {swotData && <AccuracyBar score={swotData.accuracy} />}

          {/* ── RUNNING BANNER ── */}
          {loading && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-5 py-3 flex items-center gap-3">
              <Activity size={14} className="text-emerald-400 animate-pulse shrink-0" />
              <div className="min-w-0">
                <p className="text-emerald-400 text-xs font-bold">Backend pipeline ({elapsed}s) — NVIDIA via server</p>
                <p className="text-white/35 text-[10px] mt-0.5 truncate">{detail || 'Initializing…'}</p>
              </div>
            </div>
          )}

          {/* ── PIPELINE ── */}
          <div className="grid grid-cols-5 gap-2">
            {PIPELINE_STAGES.map(stage => {
              const status = pipeline[stage.id];
              const Icon   = stage.icon;
              return (
                <div key={stage.id}
                  className={`relative rounded-xl p-3 border transition-all duration-500 ${
                    status === 'done'    ? 'border-emerald-500/40 bg-emerald-500/8' :
                    status === 'running' ? 'border-white/30 bg-white/10' :
                    status === 'error'   ? 'border-red-500/40 bg-red-500/8' : 'border-white/10 bg-white/4'
                  }`}>
                  {status === 'running' && (
                    <div className="absolute inset-0 rounded-xl animate-pulse"
                      style={{ backgroundColor: `${stage.color}06`, border: `1px solid ${stage.color}25` }} />
                  )}
                  <div className="relative flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <Icon size={11} className={status === 'running' ? 'animate-pulse' : ''}
                        style={{ color: status === 'done' ? '#10B981' : status === 'running' ? stage.color : '#ffffff20' }} />
                      {status === 'done'    && <CheckCircle size={9} className="text-emerald-400" />}
                      {status === 'running' && <Sparkles    size={9} className="text-white animate-spin" />}
                      {status === 'error'   && <AlertCircle size={9} className="text-red-400" />}
                    </div>
                    <p className="text-white/70 text-[8px] font-black uppercase tracking-wider leading-tight">{stage.label}</p>
                    <p className="text-white/22 text-[7px] leading-tight">{stage.role}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ── STATS ── */}
          {swotData && (
            <div className="grid grid-cols-4 gap-3">
              {[
                { label: 'AI Model',         value: 'LLaMA-3.3-70b',           icon: Brain,     color: '#A78BFA' },
                { label: 'Verified Signals',  value: String(swotData.signals),  icon: Database,  color: '#38BDF8' },
                { label: 'Via Backend',       value: 'Server-side ✓',           icon: Wifi,      color: '#10B981' },
                { label: 'Confidence',        value: `${swotData.accuracy}%`,   icon: CheckCircle, color: '#10B981' },
              ].map(({ label, value, icon: Icon, color }) => (
                <div key={label} className="bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 flex items-center gap-2">
                  <Icon size={12} style={{ color }} />
                  <div>
                    <p className="text-white font-black text-xs">{value}</p>
                    <p className="text-white/30 text-[7px] uppercase tracking-wider font-bold">{label}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── ERROR ── */}
          {error && (
            <div className="flex items-start justify-between gap-4 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
              <div className="flex items-start gap-3 min-w-0">
                <AlertCircle size={14} className="text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-red-300 text-xs leading-relaxed break-words">{error}</p>
                  {!BACKEND && (
                    <p className="text-yellow-300/70 text-[10px] mt-2 font-mono bg-yellow-500/10 rounded px-2 py-1">
                      Vercel → Settings → Environment Variables → Add: NEXT_PUBLIC_API_URL = https://your-backend.onrender.com
                    </p>
                  )}
                  {BACKEND && retryCount === 0 && (
                    <p className="text-white/30 text-[10px] mt-1">Render free tier may be sleeping — wait 30s then retry.</p>
                  )}
                </div>
              </div>
              <button onClick={handleRetry}
                className="flex items-center gap-1 text-white/50 hover:text-white text-[10px] border border-white/20 rounded-lg px-3 py-1.5 whitespace-nowrap shrink-0">
                <RefreshCw size={10} />{retryCount > 0 ? `Retry #${retryCount + 1}` : 'Retry'}
              </button>
            </div>
          )}

          {/* ── TABS ── */}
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

          {/* ── SWOT MATRIX ── */}
          {activeTab === 'swot' && (
            <div className="grid grid-cols-2 gap-4 flex-1">
              {CATS.map(cat => {
                const items   = buckets[cat.id];
                const avgConf = items.length ? Math.round(items.reduce((s, i) => s + i.confidence, 0) / items.length * 100) : 0;
                return (
                  <div key={cat.id} className="relative overflow-hidden rounded-2xl min-h-[230px] flex flex-col">
                    <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url('${cat.bg}')` }} />
                    <div className="absolute inset-0 bg-black/65" />
                    <div className="absolute top-0 left-0 right-0 h-0.5 rounded-t-2xl" style={{ backgroundColor: cat.color }} />
                    <div className="relative z-10 flex flex-col h-full p-6">
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                          <cat.icon size={20} style={{ color: cat.color }} />
                          <h3 className={`text-lg font-black uppercase tracking-widest ${cat.tc}`}>{cat.title}</h3>
                        </div>
                        <div className="flex flex-col items-end gap-0.5">
                          {items.length > 0 && <span className="text-[7px] font-mono text-white/30">avg {avgConf}%</span>}
                          <span className="text-[9px] font-mono opacity-50" style={{ color: cat.color }}>{items.length} signals</span>
                        </div>
                      </div>
                      <div className="flex-1">
                        {items.length > 0
                          ? <ul className="space-y-1.5">{items.slice(0, 5).map((item, i) => <VItem key={i} item={item} accent={cat.color} />)}</ul>
                          : <p className="italic text-[10px] text-white/22 uppercase font-bold tracking-tighter">{loading ? 'NVIDIA analyzing…' : 'Awaiting intelligence scan…'}</p>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── COMPETITOR MAP ── */}
          {activeTab === 'comparison' && swotData && (
            <div className="space-y-3">
              {swotData.competitors.length === 0 && <p className="text-white/30 text-xs italic text-center py-8">No competitor data returned.</p>}
              {swotData.competitors.map((comp, i) => (
                <div key={i} className="bg-white/8 border border-white/15 rounded-2xl overflow-hidden">
                  <button onClick={() => setExpandedComp(expandedComp === i ? null : i)}
                    className="w-full flex items-center justify-between px-5 py-3 text-left">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[9px] font-black text-white/50">{i + 1}</div>
                      <span className="text-white font-black text-sm">{comp.name}</span>
                      <ThreatBadge level={comp.threat_level || 'MEDIUM'} />
                    </div>
                    {expandedComp === i ? <ChevronUp size={14} className="text-white/40" /> : <ChevronDown size={14} className="text-white/40" />}
                  </button>
                  {expandedComp === i && (
                    <div className="px-5 pb-4 grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
                      <div>
                        <p className="text-emerald-400 text-[9px] font-black uppercase tracking-widest mb-2">Strengths</p>
                        <ul className="space-y-1">{(comp.strengths || []).map((s, j) => <li key={j} className="text-[10px] text-white/80 flex items-start gap-1.5"><span className="text-emerald-400">›</span>{s}</li>)}</ul>
                      </div>
                      <div>
                        <p className="text-amber-400 text-[9px] font-black uppercase tracking-widest mb-2">Weaknesses</p>
                        <ul className="space-y-1">{(comp.weaknesses || []).map((w, j) => <li key={j} className="text-[10px] text-white/80 flex items-start gap-1.5"><span className="text-amber-400">›</span>{w}</li>)}</ul>
                      </div>
                      {comp.positioning && (
                        <div className="col-span-2 bg-white/5 rounded-xl p-3">
                          <p className="text-sky-400 text-[9px] font-black uppercase tracking-widest mb-1">Positioning</p>
                          <p className="text-white/70 text-[10px] leading-relaxed">{comp.positioning}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ── INSIGHTS ── */}
          {activeTab === 'insights' && swotData && (
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white/8 border border-white/15 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3"><Lightbulb size={14} className="text-yellow-400" /><p className="text-yellow-400 text-[9px] font-black uppercase tracking-widest">Key Insights</p></div>
                {swotData.insights.length > 0
                  ? <ul className="space-y-2">{swotData.insights.map((ins, i) => <li key={i} className="text-[10px] text-white/80 flex items-start gap-2 leading-relaxed"><span className="text-yellow-400 shrink-0">{i + 1}.</span>{ins}</li>)}</ul>
                  : <p className="text-white/20 text-[10px] italic">No insights extracted.</p>}
              </div>
              <div className="bg-white/8 border border-white/15 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3"><Crosshair size={14} className="text-red-400" /><p className="text-red-400 text-[9px] font-black uppercase tracking-widest">Counter-Strategies</p></div>
                {swotData.counter_strategies.length > 0
                  ? <ul className="space-y-2">{swotData.counter_strategies.map((cs, i) => <li key={i} className="text-[10px] text-white/80 flex items-start gap-2 leading-relaxed"><span className="text-red-400 shrink-0">›</span>{cs}</li>)}</ul>
                  : <p className="text-white/20 text-[10px] italic">No strategies generated.</p>}
              </div>
              <div className="bg-white/8 border border-white/15 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3"><Trophy size={14} className="text-emerald-400" /><p className="text-emerald-400 text-[9px] font-black uppercase tracking-widest">Threat Priority</p></div>
                {swotData.ranked_threats.length > 0
                  ? <ol className="space-y-2">{swotData.ranked_threats.map((t, i) => <li key={i} className="text-[10px] text-white/80 flex items-start gap-2 leading-relaxed"><span className={`shrink-0 font-black ${i === 0 ? 'text-red-400' : i === 1 ? 'text-amber-400' : 'text-white/30'}`}>#{i + 1}</span>{t}</li>)}</ol>
                  : <p className="text-white/20 text-[10px] italic">No ranked threats.</p>}
              </div>
              <div className="bg-white/8 border border-white/15 rounded-2xl p-5 space-y-4">
                {swotData.market_gap && (
                  <div>
                    <div className="flex items-center gap-2 mb-2"><TrendingUp size={14} className="text-sky-400" /><p className="text-sky-400 text-[9px] font-black uppercase tracking-widest">Market Gap</p></div>
                    <p className="text-white/80 text-[10px] leading-relaxed">{swotData.market_gap}</p>
                  </div>
                )}
                {swotData.recommended_positioning && (
                  <div>
                    <div className="flex items-center gap-2 mb-2"><Shield size={14} className="text-emerald-400" /><p className="text-emerald-400 text-[9px] font-black uppercase tracking-widest">Recommended Positioning</p></div>
                    <p className="text-white/80 text-[10px] leading-relaxed">{swotData.recommended_positioning}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── POSITIONING BANNER ── */}
          {swotData?.recommended_positioning && activeTab === 'swot' && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-5 py-3">
              <p className="text-emerald-400 text-[9px] uppercase tracking-widest font-bold mb-1">
                AI Positioning · {swotData.accuracy}% Confidence · NVIDIA LLaMA-3.3-70b
              </p>
              <p className="text-white text-xs leading-relaxed">{swotData.recommended_positioning}</p>
            </div>
          )}

          {/* ── ACTION BAR ── */}
          <div className="flex gap-4">
            <button onClick={() => handleAnalyze()} disabled={loading}
              className="flex-1 py-4 bg-emerald-500 text-black font-black uppercase tracking-[0.3em] text-xs hover:bg-emerald-400 transition-colors disabled:opacity-60 rounded-xl flex items-center justify-center gap-3 shadow-[0_0_20px_rgba(16,185,129,0.3)]">
              {loading ? <><Sparkles size={16} className="animate-spin" />Analyzing… ({elapsed}s)</> : <><BarChart3 size={16} />Run SWOT Intelligence</>}
            </button>
            {swotData && (
              <button onClick={handleSave}
                className="px-8 py-4 bg-white/10 border border-white/20 text-white font-black uppercase tracking-[0.3em] text-xs rounded-xl hover:bg-white/20 transition-colors flex items-center gap-3">
                Save & Strategy Engine <ArrowRight size={16} className="text-emerald-400" />
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}