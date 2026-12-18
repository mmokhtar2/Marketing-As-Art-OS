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
import Markdown from '@/components/Markdown';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Shield, Activity, TrendingUp, TrendingDown, AlertTriangle, Zap,
  RefreshCw, BarChart2, Users, DollarSign, Eye, Target, Loader, Brain,
  Bell, BellOff, Radio,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  ScreenHeader, MetricWall, ReasoningCardSet, MaaCard, MaaButton, FigureNote, NotComputed,
} from '@/components/maa';
import { authedFetch, getAuthHeaders } from '@/lib/api/authedFetch';
import ProfileCompletenessBanner from '@/components/ProfileCompletenessBanner';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';
const POLL_INTERVAL_MS   = 30_000;  // KPI polling interval — configurable
const CAMPAIGN_POLL_MS   = 60_000;  // Live campaign refresh interval

// ── Types ─────────────────────────────────────────────────────────────────────

type KPIKey = 'traffic' | 'engagement_rate' | 'conversions' | 'revenue'
            | 'campaign_health' | 'brand_sentiment' | 'market_opportunity' | 'cac';

/* CONTRACT UPDATE (§9): the backend no longer fabricates. Any metric it does
   not actually measure now returns value/delta/trend as null with a
   `disclosure` of "NOT COMPUTED", instead of a plausible number, a hardcoded
   delta and a six-point invented history. Nullable is the honest shape. */
type KPIEntry = {
  value: number | null;
  delta: number | null;
  trend: number[] | null;
  source?: string | null;
  disclosure?: string;
};

const KPI_KEYS: KPIKey[] = ['traffic', 'engagement_rate', 'conversions', 'revenue',
  'campaign_health', 'brand_sentiment', 'market_opportunity', 'cac'];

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
/**
 * PRODUCTION CORRECTION (2026-08-19).
 *
 * A hardcoded `FALLBACK_KPI` object used to seed this state with invented
 * business figures (revenue 54800, traffic 42300, conversions 187, cac 48 …).
 * Because it seeded `useState`, those numbers rendered on first paint and stayed
 * on screen whenever the backend was slow or unreachable — indistinguishable
 * from measured data. Verified in production: the live backend reports revenue
 * 87290, while the UI displayed 54800. That is fabricated business data and it
 * has been removed. `kpis` is now `null` until real data arrives.
 */

/**
 * Runtime guard for the GET /api/analytics/kpis payload.
 *
 * Required because /ws/kpis does NOT emit this shape (see the WebSocket effect).
 * Previously `ws.onmessage` cast every frame to KPIData and called setKpis()
 * unconditionally; a frame of any other shape wiped every KPI key and the next
 * render crashed on `kpis.revenue.value`. Nothing reaches setKpis without
 * passing this check.
 */
function isKPIData(x: unknown): x is KPIData {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return KPI_KEYS.every(k => {
    const e = o[k] as Record<string, unknown> | undefined;
    if (!e) return false;
    const okNum = (v: unknown) => v === null || typeof v === 'number';
    // `trend` may be null (no real series) but must never be a non-array truthy
    // value — that would mean an unexpected shape reached us.
    const okTrend = e.trend === null || e.trend === undefined || Array.isArray(e.trend);
    return 'value' in e && okNum(e.value) && okNum(e.delta) && okTrend;
  });
}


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
      // A metric that was never measured cannot breach a threshold. Treating
      // null as 0 would fire a false "critical" alert on every unwired KPI.
      if (value === null) return [];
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
        score:     value,   // non-null: unmeasured metrics returned early above
        threshold: cfg.warn,
        severity,
        message:   `${key.replace(/_/g, ' ')} is ${cfg.dir === 'below' ? 'below' : 'above'} safe threshold (${value} vs ${cfg.warn})`,
      }];
    });
}

/** Format KPI value for display.
 *
 * NULL-SAFETY (2026-09-20). This took `value: number` and formatted it
 * unconditionally. The backend returns null for any metric it cannot measure
 * — the §9 contract — and an unguarded .toLocaleString() on null took the
 * whole /dashboard page down with an error boundary. Same defect class here.
 * An em dash is the honest render for "no value", and it cannot crash.
 */
function fmt(key: KPIKey, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '\u2014';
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
  const [kpis, setKpis]           = useState<KPIData | null>(null);
  const [alerts, setAlerts]       = useState<AlertScore[]>([]);
  const [alertsMuted, setAlertsMuted] = useState(false);
  const [insight, setInsight]     = useState('');
  const [insightLoading, setInsightLoading] = useState(false);
  const [angleIdx, setAngleIdx]   = useState(0);
  const [liveCampaigns, setLiveCampaigns] = useState<LiveCampaign[]>([]);
  const [briefing, setBriefing]   = useState('');
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingReason, setBriefingReason] = useState<string | null>(null);

  /**
   * 2026-09-13. Several panels below asserted health that nothing measured:
   * "All systems nominal" with zero connected sources, three hardcoded green
   * System-status dots, and reasoning copy describing a threshold pipeline
   * that has no values to score. An empty alert list means "nothing was
   * measured", not "everything is fine" — this distinguishes the two.
   */
  const measuredKpiCount = React.useMemo(
    () => (kpis ? Object.values(kpis).filter(
      (v: any) => v && v.value !== null && v.value !== undefined && v.value !== '',
    ).length : 0),
    [kpis],
  );
  const anyKpiMeasured = measuredKpiCount > 0;
  const [dataError, setDataError] = useState(false);
  const [lastGood, setLastGood]   = useState('');
  const [wsStatus, setWsStatus]   = useState<'connected' | 'polling' | 'error'>('polling');
  // UI-only: no approval endpoint exists on the backend (see approveDecision below).
  const [decisionApproved, setDecisionApproved] = useState(false);

  const wsRef   = useRef<WebSocket | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Load REAL counts from Supabase ──────────────────────────────────────────
  /* HOOK ORDER FIX: this state was declared BELOW the effect that sets it.
     It happened to work because effects run after the component body is
     evaluated, but the linter is right that it is a temporal-dead-zone
     accident rather than a design. Declared before its first use. */
  // null means "could not be counted", NOT zero. See the schema fix in
  // loadRealCounts: a failed query used to render as a confident 0.
  const [realCounts, setRealCounts] = useState<{ strategies: number | null; content: number | null; leads: number | null }>(
    { strategies: null, content: null, leads: null },
  );

  /**
   * Brand brain (2026-09-13).
   *
   * The onboarding build job produced brand DNA, SWOT, personas and market
   * opportunity — and nothing displayed any of it, so a user who completed
   * onboarding still saw an empty dashboard. This reads the latest build.
   * `null` means no build exists for this account: that renders an explicit
   * NOT COMPUTED with a route back to /initialize, never a placeholder.
   */
  const [brain, setBrain] = useState<any | null>(null);
  const [brainReason, setBrainReason] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authedFetch(`${BACKEND}/api/onboarding/build/latest`);
        if (!res.ok) {
          if (!cancelled) setBrainReason('Could not load your brand brain.');
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        if (data?.build) setBrain(data);
        else setBrainReason(data?.reason || 'No brand brain has been built for this account yet.');
      } catch {
        if (!cancelled) setBrainReason('Could not reach the backend.');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    async function loadRealCounts() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const uid = user.id;

        // SCHEMA FIX (2026-09-20). This filtered `leads` by user_id. The
        // `leads` table HAS NO user_id COLUMN — it is brand-scoped
        // (brand_id, user_email), the same 42703 defect documented on
        // zone_leads and zone_pipeline in main.py. PostgREST answered 400 on
        // every load, confirmed live in the browser.
        //
        // The failure was invisible: Promise.allSettled swallowed the
        // rejection and `?? 0` turned it into a zero, so the LEADS IN CRM
        // tile displayed a confident "0" for a query that never ran. A broken
        // query rendering as a measured zero is exactly what truthfulness
        // rule §9 exists to prevent.
        const email = user.email ?? '';
        const [stratRes, contentRes, leadsRes] = await Promise.allSettled([
          supabase.from('strategies').select('id', { count: 'exact', head: true }).eq('user_id', uid),
          supabase.from('content_posts').select('id', { count: 'exact', head: true }).eq('user_id', uid),
          supabase.from('leads').select('id', { count: 'exact', head: true }).eq('user_email', email),
        ]);

        // null, not 0, when a count could not be obtained — the tiles below
        // render NotComputed for null and a number for a real count, so a
        // failed query can never again be shown as "we measured zero".
        const countOf = (r: PromiseSettledResult<{ count: number | null }>): number | null =>
          r.status === 'fulfilled' && r.value.count !== null && r.value.count !== undefined
            ? r.value.count
            : null;
        const strategies = countOf(stratRes as PromiseSettledResult<{ count: number | null }>);
        const content    = countOf(contentRes as PromiseSettledResult<{ count: number | null }>);
        const leads      = countOf(leadsRes as PromiseSettledResult<{ count: number | null }>);

        // 2026-09-13: the CRM lead count used to be written into the
        // `conversions` KPI. A lead is not a conversion, and with no leads it
        // wrote 0 over a NOT CONNECTED tile — turning "we do not measure this"
        // into "we measured this and it is zero". The count already has its
        // own clearly labelled tile (LEADS IN CRM) below, so the overlay is
        // removed rather than relabelled.
        setLastGood(new Date().toLocaleTimeString('en-US', { hour12: false }));

        // Expose counts for the executive header numbers
        setRealCounts({ strategies, content, leads });
      } catch { /* silently fall back */ }
    }
    loadRealCounts();
  }, []);


  // ── Score alerts (tries backend, falls back to local) ─────────────────────
  const scoreAlerts = useCallback(async (data: KPIData) => {
    try {
      const res = await fetch(`${BACKEND}/api/metrics/score`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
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
        const res = await authedFetch(`${BACKEND}/api/analytics/kpis`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<unknown>;
      });
      // CONTRACT FIX: the isKPIData() guard was applied to the WebSocket path
      // only. The REST path cast the body straight to KPIData and called
      // setKpis(), so a 200 carrying an error envelope or a changed shape would
      // reproduce the exact original crash — every KPI key undefined, then
      // `Cannot read properties of undefined (reading 'value')` on next render.
      // The contract says EVERY setKpis() call is gated; this one now is.
      if (!isKPIData(data)) throw new Error('malformed KPI payload');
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
  //
  // PRODUCTION ROOT CAUSE (verified live on www.marketingasart.art, 2026-08-19):
  //
  //   /ws/kpis opens successfully (handshake OK, ~1.2s) and immediately emits
  //   ONE frame of this shape:
  //
  //     {"type":"kpi_update","data":{brand_id, health_score, total_events,
  //      success_events, forecast_accuracy, top_campaign_id, updated_at}}
  //
  //   That is a brand-health notification. It is NOT a KPIData payload — it
  //   carries no revenue, traffic, conversions or any other KPI value.
  //
  //   The previous handler did `setKpis(JSON.parse(e.data) as KPIData)`, which
  //   replaced the good REST payload with that envelope. Every KPI key became
  //   undefined and the next render threw:
  //
  //     TypeError: Cannot read properties of undefined (reading 'value')
  //
  //   React then tore the screen down — that is the "War Room disconnects after
  //   a few seconds and shows a reload state" report. The socket was healthy the
  //   whole time; the client was mis-reading its contract.
  //
  // The backend contract is NOT changed. /api/analytics/kpis remains the KPI
  // source of truth (verified 200, real data). The socket is used for what it
  // actually is: a change SIGNAL that triggers a re-fetch. A frame that does
  // happen to carry a full valid KPIData payload is still accepted directly.
  useEffect(() => {
    const wsUrl = BACKEND.replace(/^https?/, ws => ws === 'https' ? 'wss' : 'ws') + '/ws/kpis';

    let disposed = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const startPolling = () => {
      if (pollRef.current) return; // already polling
      pollRef.current = setInterval(fetchKPIs, POLL_INTERVAL_MS);
    };
    const stopPolling = () => {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };

    const connect = () => {
      if (disposed) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setWsStatus('polling');
        startPolling();
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setWsStatus('connected');
        // Socket is live — REST polling is redundant.
        stopPolling();
      };

      ws.onmessage = e => {
        if (disposed) return;
        let frame: unknown;
        try { frame = JSON.parse(e.data as string); }
        catch { return; }  // malformed frame — never touch state

        // Case 1: a full KPI payload (accepted only if it really is one).
        if (isKPIData(frame)) {
          setKpis(frame);
          setLastGood(new Date().toLocaleTimeString('en-US', { hour12: false }));
          setDataError(false);
          scoreAlerts(frame);
          return;
        }

        // Case 2: the shape production actually emits — a change signal.
        // Re-fetch the authoritative REST payload rather than trying to
        // reinterpret a notification as metrics.
        const env = frame as { type?: unknown };
        if (typeof env?.type === 'string') {
          fetchKPIs();
          return;
        }

        // Anything else is ignored. Unrecognised frames must never overwrite
        // known-good state — that was the original crash.
      };

      const degrade = () => {
        if (disposed) return;
        setWsStatus('polling');
        startPolling();       // fall back to REST immediately
        scheduleReconnect();  // and keep trying to restore the live socket
      };

      ws.onerror = degrade;
      ws.onclose = degrade;
    };

    // Exponential backoff, capped, so a down backend is not hammered.
    const scheduleReconnect = () => {
      if (disposed || reconnectTimer) return;
      const delay = Math.min(30_000, 2_000 * 2 ** attempt);
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    connect();

    // Initial data load — REST is the source of truth on mount.
    fetchKPIs();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      stopPolling();
    };
  }, [fetchKPIs, scoreAlerts]);

  // ── AI daily briefing at mount (gpt-oss-120b) ─────────────────────────────
  useEffect(() => {
    const fetchBriefing = async () => {
      setBriefingLoading(true);
      try {
        const res = await fetch(`${BACKEND}/api/insights/briefing`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
          // MODEL ID REMOVED (2026-09-20). The client was dictating a model id, and the
          // one it sent is DEAD: openai/gpt-oss-120b returns HTTP 410 Gone. The server already
          // chooses per-role models (MODEL_* constants) and now falls back across
          // providers; a client-supplied id bypasses that judgement and pins the
          // request to whatever was true the day this line was written. Let the server
          // choose — the same rule main.py already applies to the insight stream
          // ('server-chosen; never req.model').
          body:    JSON.stringify({}),
        });
        if (res.ok) {
          const data = await res.json() as
            { briefing?: string | null; content?: string; reason?: string };
          // 2026-09-13: the backend now returns briefing:null with a reason
          // when the model produced nothing usable (observed: a reasoning
          // model truncated mid-header and its working-out rendered here as
          // the executive decision). Never fall through to partial text.
          const text = data.briefing ?? data.content ?? null;
          setBriefing(text && text.trim() ? text : '');
          setBriefingReason(text && text.trim() ? null : (data.reason ?? 'No brief was generated.'));
        } else {
          setBriefing('');
          setBriefingReason('Unable to generate briefing — connect the backend and refresh.');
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
        const res = await authedFetch(`${BACKEND}/api/campaign/live`);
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
      const authHeaders = await getAuthHeaders();
      const res = await withRetry(() =>
        authedFetch(`${BACKEND}/api/insights/generate`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          // 2026-09-13: `model` removed. A browser does not choose which
          // model runs on our account; the route picks it server-side, and
          // filters `kpis` to the ones that actually carry a value before
          // they reach a prompt.
          body:    JSON.stringify({
            kpis,
            prompt: INSIGHT_ANGLES[idx],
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

        <ProfileCompletenessBanner />

        <ScreenHeader
          system="COMMAND"
          route="/war-room"
          title="War Room"
          status={{
            // "CACHED DATA" is only truthful if a payload was actually received
            // at some point. With kpis === null there is nothing cached, so the
            // pill must say so rather than implying stale-but-real figures.
            text: dataError
              ? (kpis ? 'CACHED DATA · BACKEND UNREACHABLE' : 'BACKEND UNREACHABLE')
              : !kpis
                ? 'CONNECTING · AWAITING DATA'
                : `${wsStatus.toUpperCase()}${lastGood ? ` · UPDATED ${lastGood}` : ''}`,
            tone: dataError || !kpis ? 'warning' : wsStatus === 'connected' ? 'success' : 'neutral',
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
                  // No payload yet -> em dash, never a placeholder figure.
                  value: kpis && kpis.revenue.value !== null
                    ? fmt('revenue', kpis.revenue.value)
                    : null,
                  valueTone: 'default',
                  caption: !kpis
                    ? 'Awaiting the analytics feed.'
                    : kpis.revenue.value === null
                      ? 'No revenue source is connected to this workspace.'
                      : kpis.revenue.delta !== null
                        ? `${kpis.revenue.delta >= 0 ? '+' : ''}${kpis.revenue.delta.toFixed(1)}% vs last period`
                        : 'No prior period to compare against.',
                  note: !kpis || dataError || kpis.revenue.value === null ? 'not-connected' : undefined,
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
                  value: realCounts.leads !== null ? realCounts.leads.toLocaleString() : null,
                  valueTone: 'accent',
                  caption: realCounts.leads !== null
                    ? 'Live count from your CRM records.'
                    : 'Lead count could not be read from the CRM.',
                  ...(realCounts.leads === null ? { note: 'not-computed' as const } : {}),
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

            {/* ── Brand brain (from the onboarding build) ── */}
            <MaaCard as="section" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                  Brand brain
                </h2>
                {brain?.brand_name && (
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                    {brain.brand_name}
                  </span>
                )}
              </div>

              {!brain ? (
                <div className="flex flex-col gap-2">
                  <FigureNote kind="not-computed" prefix="BRAND INTELLIGENCE" />
                  <p className="text-[12px] leading-relaxed text-maa-55">
                    {brainReason || 'No brand brain has been built for this account yet.'}
                  </p>
                  <a
                    href="/initialize"
                    className="maa-ghost inline-flex w-fit items-center px-3.5 py-2 font-mono text-[11px] uppercase tracking-[0.14em]"
                  >
                    Build my brand brain
                  </a>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {brain.build?.brand_dna?.positioning_statement && (
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Positioning</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-white">
                        {brain.build.brand_dna.positioning_statement}
                      </p>
                    </div>
                  )}

                  <ul className="grid grid-cols-4 gap-3.5 maa-md:grid-cols-2">
                    {[
                      { label: 'Strengths', v: brain.build?.swot?.strengths?.length },
                      { label: 'Opportunities', v: brain.build?.swot?.opportunities?.length },
                      { label: 'Personas', v: brain.build?.personas?.personas?.length },
                      { label: 'Market insights', v: brain.build?.market_opportunity?.key_insights?.length },
                    ].map(({ label, v }) => (
                      <li key={label} className="rounded-maa-control border border-maa p-3">
                        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{label}</p>
                        {typeof v === 'number' ? (
                          <p className="mt-1 font-sora text-[20px] font-light leading-none text-white">{v}</p>
                        ) : (
                          <div className="mt-1"><FigureNote kind="not-computed" /></div>
                        )}
                      </li>
                    ))}
                  </ul>

                  {Array.isArray(brain.build?.swot?.insights) && brain.build.swot.insights.length > 0 && (
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Key insights</p>
                      <ul className="mt-1.5 flex flex-col gap-1.5">
                        {/* CRASH FIX (2026-11-10): this rendered the raw array item
                            as a React child, typed as `string`. /api/swot/analyze's
                            real schema (see Backend/main.py's SWOT prompt) has always
                            returned insights as {text, source, reasoning} objects, never
                            plain strings. Every build's insights are an object, so this
                            threw React error #31 ("Objects are not valid as a React
                            child") and crashed the whole War Room page with "This page
                            couldn't load" -- it was simply unreachable before, because
                            /api/onboarding/build/latest 404'd and `brain` stayed null.
                            Fixing the 404 is what exposed it. Extract .text, and accept
                            a plain string too so a future schema change degrades rather
                            than crashes again. */}
                        {brain.build.swot.insights.slice(0, 3).map((t: unknown, i: number) => (
                          <li key={i} className="text-[12px] leading-relaxed text-maa-72">
                            - {typeof t === 'string' ? t : (t as { text?: string })?.text ?? ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
                    Built {brain.created_at ? new Date(brain.created_at).toLocaleString() : 'previously'}
                  </p>
                </div>
              )}
            </MaaCard>

            {/* ── Account activity (real Supabase counts) ── */}
            <section aria-label="Activity counts from your account">
              <h2 className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                Account activity
              </h2>
              <ul className="grid grid-cols-3 gap-3.5 maa-md:grid-cols-1">
                {[
                  // An em dash where a count could not be read. Rendering 0 for a
                  // failed query is the defect this whole block was fixed for.
                  { label: 'Strategies generated', value: realCounts.strategies ?? '\u2014', icon: <BarChart2 size={13} aria-hidden /> },
                  { label: 'Content pieces', value: realCounts.content ?? '\u2014', icon: <Zap size={13} aria-hidden /> },
                  { label: 'Leads in CRM', value: realCounts.leads ?? '\u2014', icon: <Users size={13} aria-hidden /> },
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
                  {kpis?.revenue.trend?.length ? `Last ${kpis.revenue.trend.length} periods` : 'No series'}
                </span>
              </div>
              <div className="flex items-end gap-4">
                {kpis ? (
                  <>
                    <Sparkline
                      data={kpis.revenue.trend ?? []}
                      color={(kpis.revenue.delta ?? 0) >= 0 ? '#34d399' : '#f87171'}
                      width={420}
                      height={90}
                    />
                    <span className="font-sora text-[26px] font-light leading-none text-white">
                      {kpis.revenue.value !== null ? fmt('revenue', kpis.revenue.value) : <NotComputed />}
                    </span>
                  </>
                ) : (
                  /* No sparkline is drawn without a real series — an invented
                     curve would read as an observed trend. */
                  <FigureNote kind="not-connected" prefix="REVENUE SERIES" />
                )}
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
                {/* Was a hardcoded 'gpt-oss-120b' label. The route chooses the
                    model server-side, so naming one here is a claim the screen
                    cannot verify. */}
              </div>
              {briefingLoading ? (
                <p className="flex items-center gap-2 text-[13px] text-maa-55" aria-live="polite">
                  <Loader size={12} className="animate-spin" aria-hidden /> Generating intelligence brief…
                </p>
              ) : briefing ? (
                <div className="text-[13px] leading-relaxed text-maa-72">
                  <Markdown>{briefing}</Markdown>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <FigureNote kind="not-computed" prefix="DECISION BRIEF" />
                  <p className="text-[12px] leading-relaxed text-maa-55">
                    {briefingReason || 'No brief was generated.'}
                  </p>
                </div>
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
                  // Structure stays; values read '—' until the feed delivers.
                  const kpi = kpis?.[key] ?? null;
                  const isUp = (kpi?.delta ?? 0) >= 0;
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
                          {kpi && kpi.value !== null ? fmt(key, kpi.value) : <NotComputed />}
                        </span>
                        {/* No sparkline without a real series — an invented curve
                            reads as an observed trend. */}
                        {kpi?.trend?.length ? (
                          <Sparkline data={kpi.trend} color={isGood ? '#34d399' : '#f87171'} />
                        ) : null}
                      </div>
                      {kpi && kpi.delta !== null ? (
                        <span className={`flex items-center gap-1 font-mono text-[10px] ${isGood ? 'text-maa-success' : 'text-red-400'}`}>
                          {isUp ? <TrendingUp size={9} aria-hidden /> : <TrendingDown size={9} aria-hidden />}
                          {isUp ? '+' : ''}{kpi.delta.toFixed(1)}% vs last period
                        </span>
                      ) : (
                        <FigureNote kind="not-connected" />
                      )}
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
                      <Shield
                        size={18}
                        className={anyKpiMeasured ? 'text-maa-success' : 'text-maa-45'}
                        aria-hidden
                      />
                      <p className="text-[11px] text-maa-45">
                        {alertsMuted
                          ? 'Alerts muted'
                          : anyKpiMeasured
                            ? 'No metric has crossed a threshold'
                            : 'No connected metric to monitor'}
                      </p>
                      {!alertsMuted && !anyKpiMeasured && (
                        <div className="mt-1"><FigureNote kind="not-connected" /></div>
                      )}
                    </li>
                  )}
                </ul>

                <div className="border-t border-maa pt-3">
                  <p className="mb-2.5 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">
                    System status
                  </p>
                  <ul className="flex flex-col gap-2" aria-label="System status">
                    {/* 'Brand Engine', 'Strategy Engine' and 'Content Engine'
                        were hardcoded `ok: true` — three green dots asserting
                        three subsystems are healthy, derived from nothing. A
                        status light is a claim; it now shows a state only
                        where one is actually observed, and 'not monitored'
                        where it is not. */}
                    {[
                      { name: 'Brand brain', state: brain ? 'ok' : 'none' },
                      { name: 'Backend API', state: dataError ? 'down' : 'ok' },
                      { name: 'Live feed', state: wsStatus === 'connected' ? 'ok' : 'down' },
                      { name: 'Analytics source', state: anyKpiMeasured ? 'ok' : 'none' },
                    ].map(({ name, state }) => (
                      <li key={name} className="flex items-center justify-between">
                        <span className="font-mono text-[10px] text-maa-45">{name}</span>
                        {state === 'none' ? (
                          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                            connect to see
                          </span>
                        ) : (
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              state === 'ok' ? 'bg-maa-success' : 'bg-maa-warning'
                            }`}
                            aria-label={state === 'ok' ? `${name} operational` : `${name} degraded`}
                          />
                        )}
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
                    : anyKpiMeasured
                      ? `No metric has crossed an alert threshold. The live feed is ${wsStatus}.`
                      : brain
                        ? 'Your brand brain is built, but no performance source is connected yet, so no metric is being measured.'
                        : 'Nothing is connected to this workspace yet — no brand brain and no performance source.',
                  note: anyKpiMeasured ? undefined : 'not-connected',
                },
                {
                  kicker: 'WHY IT MATTERS',
                  body: dataError
                    ? 'The analytics backend is unreachable, so the figures above are the last values received rather than current ones.'
                    : anyKpiMeasured
                      ? 'Thresholds are scored on each KPI refresh, so a flagged metric reflects the most recent data received.'
                      : 'Thresholds can only be scored against measured values. With no source connected, an empty alert list means nothing was measured — not that performance is healthy.',
                  note: dataError || !anyKpiMeasured ? 'not-connected' : undefined,
                },
                {
                  kicker: 'WHAT HAPPENS NEXT',
                  body: brain
                    ? 'Connect an ads or analytics source to start measuring performance, then generate an insight from your numbers.'
                    : 'Build your brand brain from onboarding so this dashboard has brand intelligence to reason from, then connect a performance source.',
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
                    disabled={insightLoading || !anyKpiMeasured}
                    aria-label="Regenerate with a different analytical angle"
                  >
                    <RefreshCw size={10} aria-hidden /> Regenerate
                  </MaaButton>
                  <MaaButton
                    variant="cta"
                    size="sm"
                    onClick={() => generateInsight()}
                    disabled={insightLoading || !anyKpiMeasured}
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
                    <Loader size={12} className="animate-spin" aria-hidden /> Analyzing KPIs…
                  </p>
                )}
                {insight ? (
                  <div className="text-[13px] leading-relaxed text-maa-72"><Markdown>{insight}</Markdown></div>
                ) : insightLoading ? null : anyKpiMeasured ? (
                  <p className="text-[12px] text-maa-38">
                    Click Generate insight for a written read of your connected metrics.
                  </p>
                ) : (
                  <p className="text-[12px] text-maa-55">
                    Insights are written from your own numbers.{' '}
                    <a href="/settings/integrations" className="text-maa-accent-label underline">Connect a data source</a>
                  </p>
                )}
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
                          {/* Campaign metrics are nullable; formatting null threw. */}
                          <td className="py-2.5 pr-4 text-right">{c.impressions != null ? Number(c.impressions).toLocaleString() : '\u2014'}</td>
                          <td className="py-2.5 pr-4 text-right">{c.ctr != null ? `${Number(c.ctr).toFixed(2)}%` : '\u2014'}</td>
                          <td className="py-2.5 pr-4 text-right">{c.spend != null ? `$${Number(c.spend).toLocaleString()}` : '\u2014'}</td>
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
                  const kpi = kpis?.[key] ?? null;
                  const isUp = (kpi?.delta ?? 0) >= 0;
                  const isGood = (good === 'up' && isUp) || (good === 'down' && !isUp);
                  return (
                    <li
                      key={key}
                      aria-label={`${label}: ${kpi && kpi.value !== null ? fmt(key, kpi.value) : 'nothing yet'}`}
                      className="flex items-center justify-between rounded-maa-control border border-maa p-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-maa-38" aria-hidden>{icon}</span>
                        <div>
                          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{label}</p>
                          <p className="mt-1 font-sora text-[15px] font-light leading-none text-white">
                            {kpi && kpi.value !== null ? fmt(key, kpi.value) : <NotComputed />}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {kpi?.trend?.length ? (
                          <Sparkline data={kpi.trend} color={isGood ? '#34d399' : '#f87171'} width={50} height={18} />
                        ) : null}
                        {kpi && kpi.delta !== null ? (
                          <span className={`font-mono text-[9px] ${isGood ? 'text-maa-success' : 'text-red-400'}`}>
                            {isUp ? '+' : ''}{kpi.delta.toFixed(1)}%
                          </span>
                        ) : null}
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
