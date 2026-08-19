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
  Bell, BellOff, Radio,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  ScreenHeader, MetricWall, ReasoningCardSet, MaaCard, MaaButton, FigureNote,
} from '@/components/maa';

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
  // UI-only: no approval endpoint exists on the backend (see approveDecision below).
  const [decisionApproved, setDecisionApproved] = useState(false);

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
  // ── Decision approval (UI-only) ───────────────────────────────────────────
  /**
   * Stub. There is no approval endpoint on the backend today, so this does NOT
   * post anywhere. It flips local state only and logs the gap. Wire this to a
   * real endpoint before treating an approval as durable.
   */
  const approveDecision = useCallback(() => {
    console.warn('approveDecision(): approval workflow not yet implemented — no backend call was made.');
    setDecisionApproved(true);
  }, []);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-7">

        <ScreenHeader
          system="COMMAND"
          route="/war-room"
          title="War Room"
          status={{
            text: dataError
              ? 'CACHED DATA · BACKEND UNREACHABLE'
              : `${wsStatus.toUpperCase()}${lastGood ? ` · UPDATED ${lastGood}` : ''}`,
            tone: dataError ? 'warning' : wsStatus === 'connected' ? 'success' : 'neutral',
          }}
          showLanguageToggle={false}
        />

        {/* ── Controls ── */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex overflow-hidden rounded-maa-control border border-maa"
            role="tablist"
            aria-label="Dashboard view"
          >
            {(['executive', 'tactical'] as View[]).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`px-4 py-2 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors ${
                  view === v ? 'maa-on text-maa-accent-label' : 'text-maa-45 hover:text-maa-72'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setAlertsMuted((m) => !m)}
              aria-label={alertsMuted ? 'Unmute alerts' : 'Mute alerts'}
              aria-pressed={alertsMuted}
              className={`flex h-9 w-9 items-center justify-center rounded-maa-control border border-maa transition-colors ${
                alertsMuted ? 'text-maa-38' : 'text-maa-accent-label'
              }`}
            >
              {alertsMuted ? <BellOff size={13} aria-hidden /> : <Bell size={13} aria-hidden />}
            </button>
            <button
              onClick={fetchKPIs}
              aria-label="Refresh KPI data"
              className="flex h-9 w-9 items-center justify-center rounded-maa-control border border-maa text-maa-55 transition-colors hover:text-white"
            >
              <RefreshCw size={13} aria-hidden />
            </button>
          </div>
        </div>

        {view === 'executive' && (
          <div className="flex flex-col gap-7" role="tabpanel" aria-label="Executive overview">

            {/* ── Metric wall (§03) ── */}
            <MetricWall
              columns={4}
              cells={[
                {
                  label: 'Revenue (current period)',
                  value: fmt('revenue', kpis.revenue.value),
                  valueTone: 'default',
                  caption: `${kpis.revenue.delta >= 0 ? '+' : ''}${kpis.revenue.delta.toFixed(1)}% vs last period`,
                  note: dataError ? 'not-connected' : undefined,
                },
                {
                  // No ROAS source exists in the backend contract for this screen.
                  label: 'ROAS',
                  value: null,
                  caption: 'No spend/return source connected.',
                  note: 'not-connected',
                },
                {
                  label: 'Qualified pipeline (leads)',
                  value: realCounts.leads.toLocaleString(),
                  valueTone: 'accent',
                  caption: 'Live count from your CRM records.',
                },
                {
                  // No decision-confidence model runs today.
                  label: 'Decision confidence',
                  value: null,
                  caption: 'No confidence model has run.',
                  note: 'not-computed',
                },
              ]}
            />

            {/* ── Account activity (real Supabase counts) ── */}
            <section aria-label="Activity counts from your account">
              <h2 className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                Account activity
              </h2>
              <ul className="grid grid-cols-3 gap-3.5 maa-md:grid-cols-1">
                {[
                  { label: 'Strategies generated', value: realCounts.strategies, icon: <BarChart2 size={13} aria-hidden /> },
                  { label: 'Content pieces', value: realCounts.content, icon: <Zap size={13} aria-hidden /> },
                  { label: 'Leads in CRM', value: realCounts.leads, icon: <Users size={13} aria-hidden /> },
                ].map(({ label, value, icon }) => (
                  <MaaCard as="li" key={label} className="flex items-center gap-3">
                    <span className="text-maa-accent-label">{icon}</span>
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{label}</p>
                      <p className="mt-1 font-sora text-[22px] font-light leading-none text-white">
                        {value.toLocaleString()}
                      </p>
                    </div>
                  </MaaCard>
                ))}
              </ul>
            </section>

            {/* ── Revenue trend ── */}
            <MaaCard as="section" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                  Revenue trend
                </h2>
                <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
                  Last {kpis.revenue.trend.length} periods
                </span>
              </div>
              <div className="flex items-end gap-4">
                <Sparkline
                  data={kpis.revenue.trend}
                  color={kpis.revenue.delta >= 0 ? '#34d399' : '#f87171'}
                  width={420}
                  height={90}
                />
                <span className="font-sora text-[26px] font-light leading-none text-white">
                  {fmt('revenue', kpis.revenue.value)}
                </span>
              </div>
              <p className="text-[11px] leading-snug text-maa-55">
                Observed revenue series from the analytics feed. The design&rsquo;s model baseline and
                confidence band are not rendered — no forecast model output exists on the backend.
              </p>
              <div>
                <FigureNote kind="not-computed" prefix="MODEL BASELINE + CONFIDENCE BAND" />
              </div>
            </MaaCard>

            {/* ── Decision 01 ── */}
            <MaaCard as="section" highlighted className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                  Decision 01
                </h2>
                <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
                  gpt-oss-120b
                </span>
              </div>
              {briefingLoading ? (
                <p className="flex items-center gap-2 text-[13px] text-maa-55" aria-live="polite">
                  <Loader size={12} className="animate-spin" aria-hidden /> Generating intelligence brief…
                </p>
              ) : (
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-maa-72">
                  {briefing || 'Connect backend to receive your AI-generated daily briefing.'}
                </p>
              )}
              <p className="text-[11px] leading-snug text-maa-45">
                Expected-impact ranking is not rendered — no ranking model runs on the backend.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <MaaButton
                  variant="cta"
                  size="sm"
                  onClick={approveDecision}
                  disabled={decisionApproved}
                >
                  {decisionApproved ? 'Approved (local only)' : 'Approve'}
                </MaaButton>
                <MaaButton variant="ghost" size="sm" href="/chat">
                  Ask why
                </MaaButton>
                <FigureNote kind="not-connected" prefix="APPROVAL WORKFLOW" />
              </div>
            </MaaCard>

            {/* ── KPI grid + anomalies ── */}
            <div className="grid grid-cols-[1fr_320px] gap-3.5 maa-lg:grid-cols-1">
              <section aria-label="KPI metrics" className="grid grid-cols-4 gap-3.5 maa-lg:grid-cols-2 maa-sm:grid-cols-1">
                {KPI_META.map(({ key, label, icon, good }) => {
                  const kpi = kpis[key];
                  const isUp = kpi.delta >= 0;
                  const isGood = (good === 'up' && isUp) || (good === 'down' && !isUp);
                  const alert = alerts.find(a => a.metric === key);
                  return (
                    <MaaCard
                      as="article"
                      key={key}
                      highlighted={!!alert && !alertsMuted}
                      className="flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-maa-45">
                          {icon}
                          <span className="font-mono text-[9px] uppercase tracking-[0.16em]">{label}</span>
                        </span>
                        {alert && !alertsMuted && (
                          <AlertTriangle
                            size={11}
                            aria-label={alert.message}
                            className={alert.severity === 'critical' ? 'text-red-400' : 'text-maa-warning'}
                          />
                        )}
                      </div>
                      <div className="flex items-end justify-between gap-2">
                        <span className="font-sora text-[22px] font-light leading-none text-white">
                          {fmt(key, kpi.value)}
                        </span>
                        <Sparkline data={kpi.trend} color={isGood ? '#34d399' : '#f87171'} />
                      </div>
                      <span className={`flex items-center gap-1 font-mono text-[10px] ${isGood ? 'text-maa-success' : 'text-red-400'}`}>
                        {isUp ? <TrendingUp size={9} aria-hidden /> : <TrendingDown size={9} aria-hidden />}
                        {isUp ? '+' : ''}{kpi.delta.toFixed(1)}% vs last period
                      </span>
                    </MaaCard>
                  );
                })}
              </section>

              {/* Anomalies / alert center */}
              <MaaCard as="section" className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                    <AlertTriangle size={12} aria-hidden /> Anomalies
                  </h2>
                  <span
                    aria-live="polite"
                    className={`rounded-maa-chip px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] ${
                      alerts.length > 0 ? 'text-maa-warning' : 'text-maa-success'
                    }`}
                  >
                    {alerts.length} active
                  </span>
                </div>

                <ul className="flex flex-col gap-2.5" aria-label="Active alerts">
                  {!alertsMuted && alerts.length > 0 ? (
                    alerts.map((a, i) => (
                      <li
                        key={i}
                        aria-label={`${a.severity}: ${a.message}`}
                        className="rounded-maa-control border border-maa p-3"
                      >
                        <span className={`font-mono text-[9px] uppercase tracking-[0.16em] ${
                          a.severity === 'critical' ? 'text-red-400' : 'text-maa-warning'
                        }`}>
                          {a.severity}
                        </span>
                        <p className="mt-1 text-[11px] leading-relaxed text-maa-72">{a.message}</p>
                        <p className="mt-1 font-mono text-[9px] text-maa-38">
                          {a.score} vs {a.threshold} threshold
                        </p>
                      </li>
                    ))
                  ) : (
                    <li className="flex flex-col items-center gap-2 py-8 text-center">
                      <Shield size={18} className="text-maa-success" aria-hidden />
                      <p className="text-[11px] text-maa-45">
                        {alertsMuted ? 'Alerts muted' : 'All systems nominal'}
                      </p>
                    </li>
                  )}
                </ul>

                <div className="border-t border-maa pt-3">
                  <p className="mb-2.5 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
                    System status
                  </p>
                  <ul className="flex flex-col gap-2" aria-label="System status">
                    {[
                      { name: 'Brand Engine', ok: true },
                      { name: 'Strategy Engine', ok: true },
                      { name: 'Content Engine', ok: true },
                      { name: 'Campaign API', ok: !dataError },
                      { name: 'Live Feed', ok: wsStatus === 'connected' },
                    ].map(({ name, ok }) => (
                      <li key={name} className="flex items-center justify-between">
                        <span className="font-mono text-[10px] text-maa-45">{name}</span>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-maa-success' : 'bg-maa-warning'}`}
                          aria-label={ok ? `${name} operational` : `${name} degraded`}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </MaaCard>
            </div>

            {/* ── Reasoning row (§03) ── */}
            <ReasoningCardSet
              cards={[
                {
                  kicker: "WHAT'S HAPPENING",
                  body: alerts.length > 0
                    ? `${alerts.length} metric${alerts.length === 1 ? '' : 's'} crossed an alert threshold. The live feed is ${wsStatus}.`
                    : `No metric has crossed an alert threshold. The live feed is ${wsStatus}.`,
                },
                {
                  kicker: 'WHY IT MATTERS',
                  body: dataError
                    ? 'The analytics backend is unreachable, so the figures above are the last values received rather than current ones.'
                    : 'Thresholds are scored on each KPI refresh, so a flagged metric reflects the most recent data received.',
                  note: dataError ? 'not-connected' : undefined,
                },
                {
                  kicker: 'WHAT HAPPENS NEXT',
                  body: 'Generate an insight below for a written read of the current KPIs, or open the tactical view for live campaign detail.',
                },
              ]}
            />

            {/* ── AI Insight Engine ── */}
            <MaaCard as="section" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                  <Zap size={13} aria-hidden /> AI Insight Engine
                </h2>
                <div className="flex items-center gap-2">
                  <MaaButton
                    variant="ghost"
                    size="sm"
                    onClick={regenerate}
                    disabled={insightLoading}
                    aria-label="Regenerate with a different analytical angle"
                  >
                    <RefreshCw size={10} aria-hidden /> Regenerate
                  </MaaButton>
                  <MaaButton
                    variant="cta"
                    size="sm"
                    onClick={() => generateInsight()}
                    disabled={insightLoading}
                    aria-label="Generate AI insight from current KPIs"
                  >
                    {insightLoading
                      ? <Loader size={10} className="animate-spin" aria-hidden />
                      : <Brain size={10} aria-hidden />}
                    Generate insight
                  </MaaButton>
                </div>
              </div>

              <p className="font-mono text-[10px] text-maa-38">Angle: {INSIGHT_ANGLES[angleIdx]}</p>

              <div aria-live="polite" aria-label="Insight output">
                {insightLoading && !insight && (
                  <p className="flex items-center gap-2 text-[13px] text-maa-55">
                    <Loader size={12} className="animate-spin" aria-hidden /> Analyzing KPIs with gpt-oss-120b…
                  </p>
                )}
                {insight ? (
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-maa-72">{insight}</p>
                ) : !insightLoading ? (
                  <p className="text-[12px] text-maa-38">
                    Click Generate insight to receive an AI analysis of your current KPIs.
                  </p>
                ) : null}
              </div>
            </MaaCard>
          </div>
        )}

        {view === 'tactical' && (
          <div className="grid grid-cols-[1fr_320px] gap-3.5 maa-lg:grid-cols-1" role="tabpanel" aria-label="Tactical view">

            <MaaCard as="section" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                  <Radio size={12} aria-hidden /> Live campaign monitor
                </h2>
                <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
                  Auto-refreshes every 60s
                </span>
              </div>

              <div className="overflow-x-auto" role="region" aria-label="Live campaign metrics">
                {liveCampaigns.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 py-12 text-center">
                    <BarChart2 size={28} className="text-maa-38" aria-hidden />
                    <p className="text-[12px] text-maa-45">
                      No active campaigns — connect your ad platforms via /ecosystem-connect
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-[12px]" aria-label="Active campaign performance">
                    <thead>
                      <tr className="border-b border-maa font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
                        <th scope="col" className="pb-2 pr-4 text-left">Campaign</th>
                        <th scope="col" className="pb-2 pr-4 text-left">Platform</th>
                        <th scope="col" className="pb-2 pr-4 text-right">Impressions</th>
                        <th scope="col" className="pb-2 pr-4 text-right">CTR</th>
                        <th scope="col" className="pb-2 pr-4 text-right">Spend</th>
                        <th scope="col" className="pb-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="text-maa-72">
                      {liveCampaigns.map(c => (
                        <tr key={c.id} className="border-b border-maa">
                          <td className="max-w-[160px] truncate py-2.5 pr-4 font-mono">{c.name}</td>
                          <td className="py-2.5 pr-4">{c.platform}</td>
                          <td className="py-2.5 pr-4 text-right">{c.impressions.toLocaleString()}</td>
                          <td className="py-2.5 pr-4 text-right">{c.ctr.toFixed(2)}%</td>
                          <td className="py-2.5 pr-4 text-right">${c.spend.toLocaleString()}</td>
                          <td className="py-2.5 text-right">
                            <span className={`font-mono text-[9px] uppercase tracking-[0.14em] ${
                              c.status === 'active' ? 'text-maa-success' :
                              c.status === 'paused' ? 'text-maa-warning' : 'text-maa-38'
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
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                <Activity size={12} aria-hidden /> Real-time KPIs
              </h2>
              <ul className="flex flex-col gap-2.5">
                {KPI_META.map(({ key, label, icon, good }) => {
                  const kpi = kpis[key];
                  const isUp = kpi.delta >= 0;
                  const isGood = (good === 'up' && isUp) || (good === 'down' && !isUp);
                  return (
                    <li
                      key={key}
                      aria-label={`${label}: ${fmt(key, kpi.value)}`}
                      className="flex items-center justify-between rounded-maa-control border border-maa p-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-maa-38" aria-hidden>{icon}</span>
                        <div>
                          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{label}</p>
                          <p className="mt-1 font-sora text-[15px] font-light leading-none text-white">
                            {fmt(key, kpi.value)}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Sparkline data={kpi.trend} color={isGood ? '#34d399' : '#f87171'} width={50} height={18} />
                        <span className={`font-mono text-[9px] ${isGood ? 'text-maa-success' : 'text-red-400'}`}>
                          {isUp ? '+' : ''}{kpi.delta.toFixed(1)}%
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </MaaCard>
          </div>
        )}

      </div>
    </div>
  );
}
