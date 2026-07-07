/**
 * File: app/(dashboard)/the-war-room/page.tsx
 *
 * Backend endpoints called:
 *  - GET  /api/analytics/kpis          — KPI data (polled every 30s or via WebSocket)
 *  - POST /api/metrics/score           — nemotron-nano: scores KPIs and returns alert objects
 *  - POST /api/insights/generate       — gpt-oss-120b: streaming insight narrative for selected KPIs
 *  - POST /api/insights/briefing       — gpt-oss-120b: daily AI intelligence brief (on mount)
 *  - GET  /api/campaign/live           — live active campaign metrics (polled every 60s)
 *  - WS   /ws/kpis                     — WebSocket KPI stream (polling fallback if WS fails)
 *
 * Assumptions:
 *  - /api/analytics/kpis returns KPIData shape with value, delta, trend[] per metric.
 *  - /api/metrics/score accepts { kpis } and returns AlertScore[]; client-side threshold
 *    scoring activates as fallback if this endpoint is unavailable.
 *  - /api/insights/generate streams SSE in the same format as /api/chat/message.
 *  - /ws/kpis emits JSON KPIData frames. WebSocket URL derived from BACKEND URL.
 *  - Alert thresholds (ALERT_THRESHOLDS) are applied client-side as fallback; backend
 *    can override these via /api/metrics/score response.
 *  - POLL_INTERVAL_MS defaults to 30s — adjust via environment or backend config.
 */

'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Shield, Activity, TrendingUp, TrendingDown, AlertTriangle, Zap,
  RefreshCw, BarChart2, Users, DollarSign, Eye, Target, Loader, Brain,
  Bell, BellOff, Menu, Radio,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';
const POLL_INTERVAL_MS   = 30_000;  // KPI polling interval — configurable
const CAMPAIGN_POLL_MS   = 60_000;  // Live campaign refresh interval

// ── Types ─────────────────────────────────────────────────────────────────────

type KPIKey = 'traffic' | 'engagement_rate' | 'conversions' | 'revenue'
            | 'campaign_health' | 'brand_sentiment' | 'market_opportunity' | 'cac';

type KPIEntry = { value: number; delta: number; trend: number[] };

// Assumption: GET /api/analytics/kpis response shape
type KPIData = Record<KPIKey, KPIEntry> & { last_updated: string };

// Assumption: POST /api/metrics/score response (nemotron-nano scoring)
interface AlertScore {
  metric:    KPIKey;
  score:     number;
  threshold: number;
  severity:  'critical' | 'warning';
  message:   string;
}

// Assumption: GET /api/campaign/live response item
interface LiveCampaign {
  id:          string;
  name:        string;
  platform:    string;
  impressions: number;
  clicks:      number;
  ctr:         number;
  spend:       number;
  status:      'active' | 'paused' | 'ended';
}

type View = 'executive' | 'tactical';

// ── Alert thresholds ──────────────────────────────────────────────────────────
// Used as client-side fallback when /api/metrics/score is unavailable.
// Backend can override these by returning different values from the scoring endpoint.
const ALERT_THRESHOLDS: Record<KPIKey, { warn: number; crit: number; dir: 'above' | 'below' }> = {
  traffic:            { warn: 5000,  crit: 2000,  dir: 'below' },
  engagement_rate:    { warn: 2.0,   crit: 1.0,   dir: 'below' },
  conversions:        { warn: 50,    crit: 20,    dir: 'below' },
  revenue:            { warn: 10000, crit: 5000,  dir: 'below' },
  campaign_health:    { warn: 65,    crit: 45,    dir: 'below' },
  brand_sentiment:    { warn: 55,    crit: 40,    dir: 'below' },
  market_opportunity: { warn: 40,    crit: 20,    dir: 'below' },
  cac:                { warn: 80,    crit: 120,   dir: 'above' },
};

// ── GPT-OSS insight angles ────────────────────────────────────────────────────
// Cycling through these gives "Regenerate with different angle" functionality
const INSIGHT_ANGLES = [
  'Identify the single biggest opportunity in these KPIs and provide 3 concrete 48-hour actions.',
  'Focus exclusively on risks and what needs immediate intervention to prevent revenue loss.',
  'Compare these metrics against typical MENA e-commerce benchmarks and identify our biggest gaps.',
  'Design a 7-day sprint plan to move the two weakest KPIs into healthy range.',
];

// ── Fallback KPI data (last-known-good pattern when backend is unreachable) ───
const FALLBACK_KPI: KPIData = {
  traffic:            { value: 42300,  delta:  8.2,  trend: [35000,36500,38000,37000,40000,41500,42300] },
  engagement_rate:    { value:  3.7,   delta:  0.4,  trend: [2.8,3.0,3.2,3.5,3.4,3.6,3.7] },
  conversions:        { value:  187,   delta: 12.1,  trend: [140,145,155,162,170,180,187] },
  revenue:            { value: 54800,  delta:  9.5,  trend: [44000,46000,48500,50000,52000,53500,54800] },
  campaign_health:    { value: 74,     delta: -3.0,  trend: [80,78,77,76,75,74,74] },
  brand_sentiment:    { value: 68,     delta:  2.1,  trend: [62,63,65,66,67,67,68] },
  market_opportunity: { value: 82,     delta:  5.0,  trend: [70,72,75,77,79,81,82] },
  cac:                { value: 48,     delta: -6.2,  trend: [58,56,54,52,51,50,48] },
  last_updated:       new Date().toISOString(),
};

// ── KPI display metadata ──────────────────────────────────────────────────────
const KPI_META: {
  key:   KPIKey;
  label: string;
  icon:  React.ReactNode;
  good:  'up' | 'down'; // whether positive delta is good
}[] = [
  { key: 'traffic',            label: 'Traffic',         icon: <Eye size={14} />,        good: 'up'   },
  { key: 'engagement_rate',    label: 'Engagement Rate', icon: <Activity size={14} />,   good: 'up'   },
  { key: 'conversions',        label: 'Conversions',     icon: <Target size={14} />,     good: 'up'   },
  { key: 'revenue',            label: 'Revenue',         icon: <DollarSign size={14} />, good: 'up'   },
  { key: 'campaign_health',    label: 'Campaign Health', icon: <Shield size={14} />,     good: 'up'   },
  { key: 'brand_sentiment',    label: 'Brand Sentiment', icon: <Brain size={14} />,      good: 'up'   },
  { key: 'market_opportunity', label: 'Market Opp.',     icon: <TrendingUp size={14} />, good: 'up'   },
  { key: 'cac',                label: 'CAC',             icon: <Users size={14} />,      good: 'down' },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Exponential-backoff retry wrapper */
async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3, baseDelayMs = 1000): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < maxAttempts; i++) {
    try { return await fn(); }
    catch (err) {
      lastErr = err;
      if (i < maxAttempts - 1)
        await new Promise(r => setTimeout(r, baseDelayMs * 2 ** i));
    }
  }
  throw lastErr;
}

/** Client-side alert threshold scoring — used when nemotron-nano endpoint unavailable */
function scoreAlertsLocally(kpis: KPIData): AlertScore[] {
  return (Object.entries(ALERT_THRESHOLDS) as [KPIKey, typeof ALERT_THRESHOLDS[KPIKey]][])
    .flatMap(([key, cfg]) => {
      const { value } = kpis[key];
      let severity: 'critical' | 'warning' | null = null;
      if (cfg.dir === 'below') {
        if (value <= cfg.crit)      severity = 'critical';
        else if (value <= cfg.warn) severity = 'warning';
      } else {
        if (value >= cfg.crit)      severity = 'critical';
        else if (value >= cfg.warn) severity = 'warning';
      }
      if (!severity) return [];
      return [{
        metric:    key,
        score:     value,
        threshold: cfg.warn,
        severity,
        message:   `${key.replace(/_/g, ' ')} is ${cfg.dir === 'below' ? 'below' : 'above'} safe threshold (${value} vs ${cfg.warn})`,
      }];
    });
}

/** Format KPI value for display */
function fmt(key: KPIKey, value: number): string {
  if (key === 'revenue')          return `$${value.toLocaleString()}`;
  if (key === 'cac')              return `$${value.toFixed(0)}`;
  if (key === 'traffic')          return value >= 1000 ? `${(value / 1000).toFixed(1)}K` : String(value);
  if (key === 'engagement_rate' || key === 'campaign_health' || key === 'brand_sentiment' || key === 'market_opportunity')
    return `${value.toFixed(1)}%`;
  return value.toLocaleString();
}

// ── SVG Sparkline component ───────────────────────────────────────────────────
function Sparkline({
  data,
  color  = '#6366F1',
  width  = 80,
  height = 24,
}: {
  data:    number[];
  color?:  string;
  width?:  number;
  height?: number;
}) {
  if (!data || data.length < 2) return null;
  const min   = Math.min(...data);
  const max   = Math.max(...data);
  const range = max - min || 1;
  const pts   = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.75"
      />
    </svg>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function WarRoom() {
  const [view, setView]           = useState<View>('executive');
  const [kpis, setKpis]           = useState<KPIData>(FALLBACK_KPI);
  const [alerts, setAlerts]       = useState<AlertScore[]>([]);
  const [alertsMuted, setAlertsMuted] = useState(false);
  const [insight, setInsight]     = useState('');
  const [insightLoading, setInsightLoading] = useState(false);
  const [angleIdx, setAngleIdx]   = useState(0);
  const [liveCampaigns, setLiveCampaigns] = useState<LiveCampaign[]>([]);
  const [briefing, setBriefing]   = useState('');
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [dataError, setDataError] = useState(false);
  const [lastGood, setLastGood]   = useState('');
  const [wsStatus, setWsStatus]   = useState<'connected' | 'polling' | 'error'>('polling');

  const wsRef   = useRef<WebSocket | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Load REAL counts from Supabase ──────────────────────────────────────────
  useEffect(() => {
    async function loadRealCounts() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const uid = user.id;

        const [stratRes, contentRes, leadsRes] = await Promise.allSettled([
          supabase.from('strategies').select('id', { count: 'exact', head: true }).eq('user_id', uid),
          supabase.from('content_posts').select('id', { count: 'exact', head: true }).eq('user_id', uid),
          supabase.from('leads').select('id', { count: 'exact', head: true }).eq('user_id', uid),
        ]);

        const strategies = stratRes.status === 'fulfilled' ? (stratRes.value.count ?? 0) : 0;
        const content    = contentRes.status === 'fulfilled' ? (contentRes.value.count ?? 0) : 0;
        const leads      = leadsRes.status === 'fulfilled' ? (leadsRes.value.count ?? 0) : 0;

        // Overlay real Supabase counts onto the KPI state
        setKpis(prev => ({
          ...prev,
          conversions: { ...prev.conversions, value: leads },
        }));
        setLastGood(new Date().toLocaleTimeString('en-US', { hour12: false }));

        // Expose counts for the executive header numbers
        setRealCounts({ strategies, content, leads });
      } catch { /* silently fall back */ }
    }
    loadRealCounts();
  }, []);

  const [realCounts, setRealCounts] = useState({ strategies: 0, content: 0, leads: 0 });

  // ── Score alerts (tries backend, falls back to local) ─────────────────────
  const scoreAlerts = useCallback(async (data: KPIData) => {
    try {
      const res = await fetch(`${BACKEND}/api/metrics/score`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ kpis: data }),
      });
      if (res.ok) {
        const scored: AlertScore[] = await res.json();
        setAlerts(scored);
        return;
      }
    } catch { /* fall through to local scoring */ }
    setAlerts(scoreAlertsLocally(data));
  }, []);

  // ── KPI fetch with last-known-good pattern ────────────────────────────────
  const fetchKPIs = useCallback(async () => {
    try {
      const data = await withRetry(async () => {
        const res = await fetch(`${BACKEND}/api/analytics/kpis`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<KPIData>;
      });
      setKpis(data);
      setLastGood(new Date().toLocaleTimeString('en-US', { hour12: false }));
      setDataError(false);
      scoreAlerts(data);
    } catch {
      setDataError(true);
      // Last-known-good: kpis state NOT cleared — user still sees previous data
    }
  }, [scoreAlerts]);

  // ── WebSocket with polling fallback ───────────────────────────────────────
  useEffect(() => {
    const wsUrl = BACKEND.replace(/^https?/, ws => ws === 'https' ? 'wss' : 'ws') + '/ws/kpis';

    const startPolling = () => {
      if (pollRef.current) return; // already polling
      pollRef.current = setInterval(fetchKPIs, POLL_INTERVAL_MS);
    };

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsStatus('connected');
        // WebSocket live — stop redundant polling if it was running
        if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      };

      ws.onmessage = e => {
        try {
          const data: KPIData = JSON.parse(e.data as string);
          setKpis(data);
          setLastGood(new Date().toLocaleTimeString('en-US', { hour12: false }));
          setDataError(false);
          scoreAlerts(data);
        } catch { /* malformed frame — ignore */ }
      };

      ws.onerror = () => { setWsStatus('polling'); startPolling(); };
      ws.onclose = () => { setWsStatus('polling'); startPolling(); };
    } catch {
      setWsStatus('polling');
      startPolling();
    }

    // Initial data load
    fetchKPIs();

    return () => {
      wsRef.current?.close();
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [fetchKPIs, scoreAlerts]);

  // ── AI daily briefing at mount (gpt-oss-120b) ─────────────────────────────
  useEffect(() => {
    const fetchBriefing = async () => {
      setBriefingLoading(true);
      try {
        const res = await fetch(`${BACKEND}/api/insights/briefing`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ model: 'openai/gpt-oss-120b' }),
        });
        if (res.ok) {
          const data = await res.json() as { briefing?: string; content?: string };
          setBriefing(data.briefing ?? data.content ?? '');
        } else {
          setBriefing('Unable to generate briefing — connect the backend and refresh.');
        }
      } catch {
        setBriefing('Backend unavailable. Check NEXT_PUBLIC_BACKEND_URL and retry.');
      } finally {
        setBriefingLoading(false);
      }
    };
    fetchBriefing();
  }, []);

  // ── Live campaign polling (60s) ───────────────────────────────────────────
  useEffect(() => {
    const fetchLive = async () => {
      try {
        const res = await fetch(`${BACKEND}/api/campaign/live`);
        if (res.ok) setLiveCampaigns(await res.json() as LiveCampaign[]);
      } catch { /* non-critical — empty state shown gracefully */ }
    };
    fetchLive();
    const id = setInterval(fetchLive, CAMPAIGN_POLL_MS);
    return () => clearInterval(id);
  }, []);

  // ── Generate AI insight (gpt-oss-120b, streaming SSE) ────────────────────
  const generateInsight = useCallback(async (targetAngle?: number) => {
    const idx = targetAngle ?? angleIdx;
    setInsightLoading(true);
    setInsight('');

    try {
      const res = await withRetry(() =>
        fetch(`${BACKEND}/api/insights/generate`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({
            kpis,
            prompt: INSIGHT_ANGLES[idx],
            model:  'openai/gpt-oss-120b',
          }),
        })
      );

      if (!res.body) throw new Error('No stream body');

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let full = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter(l => l.startsWith('data: '));
        for (const line of lines) {
          const json = line.replace('data: ', '').trim();
          if (json === '[DONE]') break;
          try {
            const parsed = JSON.parse(json) as { content?: string };
            if (parsed.content) { full += parsed.content; setInsight(full); }
          } catch { /* ignore malformed SSE frames */ }
        }
      }

      if (!full) setInsight('No insight returned — try regenerating with a different angle.');
    } catch {
      setInsight('Failed to generate insight. Check backend connection and retry.');
    } finally {
      setInsightLoading(false);
    }
  }, [kpis, angleIdx]);

  /** Regenerate with the next angle in rotation */
  const regenerate = () => {
    const next = (angleIdx + 1) % INSIGHT_ANGLES.length;
    setAngleIdx(next);
    generateInsight(next);
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Night-Tactical', sans-serif" }}>
      {/* Background — same visual language as /chat */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/32.jpg')" }}
      />
      <div className="fixed inset-0 -z-10 bg-black/40" />

      {/* Sidebar icon */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#6366F1]" />
        </div>
      </div>

      {/* Scale wrapper — same approach as /chat */}
      <div
        className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}
      >
        <div className="flex flex-col w-full h-screen max-w-[1700px] mx-auto gap-5 px-8 pt-6 pb-6 pl-24">

          {/* ── Top bar ── */}
          <header className="flex items-center justify-between shrink-0" aria-label="War Room header">
            <div className="flex items-center gap-4">
              <div className="w-2 h-2 rounded-full bg-[#6366F1] animate-pulse" aria-hidden />
              <h1 className="text-xs font-black uppercase tracking-widest text-[#F1F5F9]">
                MAA War Room · Command Center
              </h1>
              {dataError && (
                <span
                  role="status"
                  className="text-[9px] font-mono text-amber-400/80 border border-amber-400/30 rounded px-2 py-0.5"
                >
                  ⚠ Showing cached data
                </span>
              )}
              {lastGood && !dataError && (
                <span className="text-[9px] font-mono text-white/25" aria-label={`Last updated at ${lastGood}`}>
                  Updated {lastGood}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {/* Connection status */}
              <div className="flex items-center gap-1.5" aria-label={`Data source: ${wsStatus}`}>
                <Radio
                  size={10}
                  className={wsStatus === 'connected' ? 'text-emerald-400' : 'text-amber-400'}
                  aria-hidden
                />
                <span className="text-[9px] font-mono text-white/30 uppercase">{wsStatus}</span>
              </div>

              {/* Mute alerts */}
              <button
                onClick={() => setAlertsMuted(v => !v)}
                aria-label={alertsMuted ? 'Unmute alerts' : 'Mute alerts'}
                aria-pressed={alertsMuted}
                className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all ${
                  alertsMuted
                    ? 'bg-white/5 border-white/15 text-white/30'
                    : 'bg-[#6366F1]/20 border-[#6366F1]/40 text-[#6366F1]'
                }`}
              >
                {alertsMuted ? <BellOff size={11} /> : <Bell size={11} />}
              </button>

              {/* Manual refresh */}
              <button
                onClick={fetchKPIs}
                aria-label="Refresh KPI data"
                className="w-7 h-7 rounded-lg bg-white/5 border border-white/15 flex items-center justify-center hover:bg-white/10 transition-all text-white/40 hover:text-white/70"
              >
                <RefreshCw size={11} />
              </button>

              {/* Executive / Tactical toggle */}
              <div
                className="flex bg-white/5 border border-white/15 rounded-lg overflow-hidden"
                role="tablist"
                aria-label="Dashboard view"
              >
                <button
                  role="tab"
                  aria-selected={view === 'executive'}
                  onClick={() => setView('executive')}
                  className={`px-3 py-1.5 text-[9px] font-mono uppercase tracking-widest transition-all ${
                    view === 'executive'
                      ? 'bg-[#6366F1]/30 text-[#C7D2FE]'
                      : 'text-white/30 hover:text-white/60'
                  }`}
                >
                  Executive
                </button>
                <button
                  role="tab"
                  aria-selected={view === 'tactical'}
                  onClick={() => setView('tactical')}
                  className={`px-3 py-1.5 text-[9px] font-mono uppercase tracking-widest transition-all ${
                    view === 'tactical'
                      ? 'bg-[#6366F1]/30 text-[#C7D2FE]'
                      : 'text-white/30 hover:text-white/60'
                  }`}
                >
                  Tactical
                </button>
              </div>
            </div>
          </header>

          {/* ── Executive Overview ── */}
          {view === 'executive' && (
            <div className="flex-1 flex gap-5 overflow-hidden min-h-0" role="tabpanel" aria-label="Executive overview">
              {/* Left column */}
              <div className="flex-1 flex flex-col gap-5 overflow-y-auto min-w-0">

                {/* ── Real Supabase Activity Counts ── */}
                <section aria-label="Activity counts from your account" className="grid grid-cols-3 gap-3 shrink-0">
                  {[
                    { label: 'Strategies Generated', value: realCounts.strategies, icon: <BarChart2 size={13} /> },
                    { label: 'Content Pieces',       value: realCounts.content,    icon: <Zap size={13} /> },
                    { label: 'Leads in CRM',         value: realCounts.leads,      icon: <Users size={13} /> },
                  ].map(({ label, value, icon }) => (
                    <div key={label} className="bg-[#6366F1]/10 border border-[#6366F1]/25 rounded-xl px-4 py-3 flex items-center gap-3">
                      <span className="text-[#6366F1]">{icon}</span>
                      <div>
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">{label}</p>
                        <p className="text-xl font-black text-[#F1F5F9]">{value.toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </section>

                {/* KPI command cards */}
                <section aria-label="KPI metrics" className="grid grid-cols-4 gap-3 shrink-0">
                  {KPI_META.map(({ key, label, icon, good }) => {
                    const kpi    = kpis[key];
                    const isUp   = kpi.delta >= 0;
                    const isGood = (good === 'up' && isUp) || (good === 'down' && !isUp);
                    const alert  = alerts.find(a => a.metric === key);
                    return (
                      <article
                        key={key}
                        aria-label={`${label}: ${fmt(key, kpi.value)}`}
                        className={`bg-white/8 backdrop-blur-md border rounded-xl p-4 flex flex-col gap-2 transition-all ${
                          alert?.severity === 'critical' ? 'border-red-500/50 bg-red-500/5'   :
                          alert?.severity === 'warning'  ? 'border-amber-400/40 bg-amber-400/5' :
                          'border-white/15'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-white/40">
                            {icon}
                            <span className="text-[9px] uppercase tracking-widest font-bold text-white/40">{label}</span>
                          </div>
                          {alert && !alertsMuted && (
                            <AlertTriangle
                              size={10}
                              aria-label={alert.message}
                              className={alert.severity === 'critical' ? 'text-red-400' : 'text-amber-400'}
                            />
                          )}
                        </div>
                        <div className="flex items-end justify-between">
                          <span className="text-xl font-black text-[#F1F5F9]">{fmt(key, kpi.value)}</span>
                          <Sparkline
                            data={kpi.trend}
                            color={isGood ? '#34d399' : '#f87171'}
                          />
                        </div>
                        <div className={`flex items-center gap-1 text-[9px] font-mono ${isGood ? 'text-emerald-400' : 'text-red-400'}`}>
                          {isUp
                            ? <TrendingUp size={9} aria-hidden />
                            : <TrendingDown size={9} aria-hidden />
                          }
                          {isUp ? '+' : ''}{kpi.delta.toFixed(1)}% vs last period
                        </div>
                      </article>
                    );
                  })}
                </section>

                {/* AI Daily Briefing — gpt-oss-120b */}
                <section
                  aria-label="AI Daily Briefing"
                  className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-5 flex flex-col gap-3 shrink-0"
                >
                  <div className="flex items-center gap-2">
                    <Brain size={14} className="text-[#6366F1]" aria-hidden />
                    <h2 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE]/80">
                      AI Daily Briefing
                    </h2>
                    <span className="text-[8px] font-mono text-white/25 border border-white/10 rounded px-1.5 py-0.5">
                      gpt-oss-120b
                    </span>
                  </div>
                  {briefingLoading ? (
                    <div className="flex items-center gap-2 text-[#C7D2FE]/40 text-xs" aria-live="polite">
                      <Loader size={12} className="animate-spin" aria-hidden /> Generating intelligence brief…
                    </div>
                  ) : (
                    <p className="text-sm text-[#C7D2FE]/80 leading-relaxed" style={{ whiteSpace: 'pre-wrap' }}>
                      {briefing || 'Connect backend to receive your AI-generated daily briefing.'}
                    </p>
                  )}
                </section>

                {/* AI Insight Engine — gpt-oss-120b streaming */}
                <section
                  aria-label="AI Insight Engine"
                  className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-5 flex flex-col gap-3 flex-1 min-h-0"
                >
                  <div className="flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                      <Zap size={14} className="text-[#6366F1]" aria-hidden />
                      <h2 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE]/80">
                        AI Insight Engine
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={regenerate}
                        disabled={insightLoading}
                        aria-label="Regenerate with a different analytical angle"
                        className="flex items-center gap-1.5 text-[9px] font-mono text-[#C7D2FE]/50 hover:text-[#C7D2FE] bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg px-3 py-1.5 transition-all disabled:opacity-40"
                      >
                        <RefreshCw size={9} /> Regenerate
                      </button>
                      <button
                        onClick={() => generateInsight()}
                        disabled={insightLoading}
                        aria-label="Generate AI insight from current KPIs"
                        className="flex items-center gap-1.5 text-[9px] font-mono text-white bg-[#6366F1] hover:bg-[#4F46E5] rounded-lg px-3 py-1.5 transition-all disabled:opacity-40"
                      >
                        {insightLoading
                          ? <Loader size={9} className="animate-spin" aria-hidden />
                          : <Brain size={9} aria-hidden />
                        }
                        Generate Insight
                      </button>
                    </div>
                  </div>

                  <p className="text-[9px] font-mono text-white/25 shrink-0">
                    Angle: {INSIGHT_ANGLES[angleIdx]}
                  </p>

                  <div className="flex-1 overflow-y-auto" aria-live="polite" aria-label="Insight output">
                    {insightLoading && !insight && (
                      <div className="flex items-center gap-2 text-[#C7D2FE]/40 text-xs">
                        <Loader size={12} className="animate-spin" aria-hidden /> Analyzing KPIs with gpt-oss-120b…
                      </div>
                    )}
                    {insight ? (
                      <p className="text-sm text-[#C7D2FE]/80 leading-relaxed" style={{ whiteSpace: 'pre-wrap' }}>
                        {insight}
                      </p>
                    ) : !insightLoading ? (
                      <p className="text-xs text-white/20 italic">
                        Click Generate Insight to receive an AI analysis of your current KPIs.
                      </p>
                    ) : null}
                  </div>
                </section>
              </div>

              {/* Right column — Alerts + sub-system status */}
              <aside
                aria-label="Alert center"
                className="w-72 shrink-0 flex flex-col bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl overflow-hidden"
              >
                <div className="p-4 border-b border-white/15 flex items-center justify-between">
                  <h2 className="text-xs font-black uppercase tracking-widest text-[#F1F5F9] flex items-center gap-2">
                    <AlertTriangle size={12} className="text-amber-400" aria-hidden /> Alert Center
                  </h2>
                  <span
                    aria-live="polite"
                    className={`text-[9px] font-mono px-2 py-0.5 rounded-full ${
                      alerts.length > 0
                        ? 'bg-amber-400/20 text-amber-400'
                        : 'bg-emerald-400/20 text-emerald-400'
                    }`}
                  >
                    {alerts.length} active
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2" role="list" aria-label="Active alerts">
                  {!alertsMuted && alerts.length > 0
                    ? alerts.map((a, i) => (
                      <div
                        key={i}
                        role="listitem"
                        aria-label={`${a.severity}: ${a.message}`}
                        className={`p-3 rounded-xl border text-xs ${
                          a.severity === 'critical'
                            ? 'bg-red-500/10 border-red-500/30'
                            : 'bg-amber-400/10 border-amber-400/30'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-1">
                          <AlertTriangle
                            size={10}
                            className={a.severity === 'critical' ? 'text-red-400' : 'text-amber-400'}
                            aria-hidden
                          />
                          <span className={`font-bold text-[10px] uppercase ${
                            a.severity === 'critical' ? 'text-red-300' : 'text-amber-300'
                          }`}>
                            {a.severity}
                          </span>
                        </div>
                        <p className="text-[#C7D2FE]/70 text-[10px] leading-relaxed">{a.message}</p>
                        <p className="text-white/30 text-[9px] mt-1 font-mono">
                          {a.score} vs {a.threshold} threshold
                        </p>
                      </div>
                    ))
                    : (
                      <div className="flex flex-col items-center justify-center h-full gap-2 py-8">
                        <div className="w-10 h-10 rounded-xl bg-emerald-400/10 border border-emerald-400/20 flex items-center justify-center">
                          <Shield size={18} className="text-emerald-400" aria-hidden />
                        </div>
                        <p className="text-[10px] text-white/30 text-center">
                          {alertsMuted ? 'Alerts muted' : 'All systems nominal'}
                        </p>
                      </div>
                    )
                  }
                </div>

                {/* Sub-system health */}
                <div className="p-4 border-t border-white/15">
                  <p className="text-[9px] uppercase tracking-widest text-white/30 font-bold mb-3">
                    System Status
                  </p>
                  <div className="space-y-2" role="list" aria-label="System status">
                    {[
                      { name: 'Brand Engine',    ok: true },
                      { name: 'Strategy Engine', ok: true },
                      { name: 'Content Engine',  ok: true },
                      { name: 'Campaign API',    ok: !dataError },
                      { name: 'Live Feed',       ok: wsStatus === 'connected' },
                    ].map(({ name, ok }) => (
                      <div key={name} role="listitem" className="flex items-center justify-between">
                        <span className="text-[9px] font-mono text-white/40">{name}</span>
                        <div
                          className={`w-1.5 h-1.5 rounded-full ${ok ? 'bg-emerald-400' : 'bg-amber-400'}`}
                          aria-label={ok ? `${name} operational` : `${name} degraded`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
          )}

          {/* ── Tactical View ── */}
          {view === 'tactical' && (
            <div className="flex-1 flex gap-5 overflow-hidden min-h-0" role="tabpanel" aria-label="Tactical view">

              {/* Live campaign table */}
              <div className="flex-1 flex flex-col bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl overflow-hidden min-w-0">
                <div className="p-4 border-b border-white/15 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <Radio size={12} className="text-emerald-400 animate-pulse" aria-hidden />
                    <h2 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE]/80">
                      Live Campaign Monitor
                    </h2>
                  </div>
                  <span className="text-[9px] font-mono text-white/25">
                    Auto-refreshes every 60s
                  </span>
                </div>

                <div className="flex-1 overflow-auto p-4" role="region" aria-label="Live campaign metrics">
                  {liveCampaigns.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
                      <BarChart2 size={32} className="text-white/20" aria-hidden />
                      <p className="text-xs text-white/30">
                        No active campaigns — connect your ad platforms via /ecosystem-connect
                      </p>
                    </div>
                  ) : (
                    <table className="w-full text-xs" aria-label="Active campaign performance">
                      <thead>
                        <tr className="text-[9px] uppercase tracking-widest text-white/30 font-bold border-b border-white/10">
                          <th scope="col" className="text-left pb-2 pr-4">Campaign</th>
                          <th scope="col" className="text-left pb-2 pr-4">Platform</th>
                          <th scope="col" className="text-right pb-2 pr-4">Impressions</th>
                          <th scope="col" className="text-right pb-2 pr-4">CTR</th>
                          <th scope="col" className="text-right pb-2 pr-4">Spend</th>
                          <th scope="col" className="text-right pb-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {liveCampaigns.map(c => (
                          <tr key={c.id} className="text-[#C7D2FE]/70 hover:bg-white/5 transition-colors">
                            <td className="py-2.5 pr-4 font-mono truncate max-w-[160px]">{c.name}</td>
                            <td className="py-2.5 pr-4">{c.platform}</td>
                            <td className="py-2.5 pr-4 text-right">{c.impressions.toLocaleString()}</td>
                            <td className="py-2.5 pr-4 text-right">{c.ctr.toFixed(2)}%</td>
                            <td className="py-2.5 pr-4 text-right">${c.spend.toLocaleString()}</td>
                            <td className="py-2.5 text-right">
                              <span className={`text-[8px] font-mono px-1.5 py-0.5 rounded-full ${
                                c.status === 'active' ? 'bg-emerald-400/20 text-emerald-400' :
                                c.status === 'paused' ? 'bg-amber-400/20 text-amber-400'    :
                                'bg-white/10 text-white/30'
                              }`}>
                                {c.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Real-time KPI strips */}
              <aside
                aria-label="Real-time KPI feed"
                className="w-72 shrink-0 flex flex-col bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl overflow-hidden"
              >
                <div className="p-4 border-b border-white/15">
                  <h2 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE]/80 flex items-center gap-2">
                    <Activity size={12} className="text-[#6366F1]" aria-hidden /> Real-Time KPIs
                  </h2>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2" role="list">
                  {KPI_META.map(({ key, label, icon, good }) => {
                    const kpi    = kpis[key];
                    const isUp   = kpi.delta >= 0;
                    const isGood = (good === 'up' && isUp) || (good === 'down' && !isUp);
                    return (
                      <div
                        key={key}
                        role="listitem"
                        aria-label={`${label}: ${fmt(key, kpi.value)}`}
                        className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-white/30" aria-hidden>{icon}</span>
                          <div>
                            <p className="text-[9px] uppercase tracking-widest text-white/40 font-bold">{label}</p>
                            <p className="text-sm font-black text-[#F1F5F9]">{fmt(key, kpi.value)}</p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <Sparkline
                            data={kpi.trend}
                            color={isGood ? '#34d399' : '#f87171'}
                            width={50}
                            height={18}
                          />
                          <span className={`text-[8px] font-mono ${isGood ? 'text-emerald-400' : 'text-red-400'}`}>
                            {isUp ? '+' : ''}{kpi.delta.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </aside>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
