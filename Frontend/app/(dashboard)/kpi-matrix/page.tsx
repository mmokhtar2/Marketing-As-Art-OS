'use client';

import { friendlyMessage } from '@/lib/friendlyError';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Trophy, Filter } from 'lucide-react';
import {
  ScreenHeader,
  MetricWall,
  MaaCard,
  ReasoningCardSet,
  FigureNote,
  NotComputed,
  type MetricCellData,
  type ReasoningCard,
} from '@/components/maa';

interface KPICard {
  label: string;
  val: string;
  trend: string;
  up: boolean;
}

interface MatrixRow {
  source: string;
  imp: string;
  conv: string;
  spend: string;
  rev: string;
  eff: string;
}

interface KPIResponse {
  cards: KPICard[];
  matrix: MatrixRow[];
}

interface ROICard {
  campaign_id: string;
  name: string;
  platform: string;
  rank: number;
  revenue: number;
  /** Spend and ROAS are null when the campaign has no recorded budget. */
  spend?: number | null;
  roas?: number | null;
  roi_pct?: number | null;
  recommended_action: string;
}

interface FunnelChannel {
  channel: string;
  stages: Record<string, number>;
  total: number;
}

import { MAA_CONSTANTS, supabase } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';
const BACKEND_URL = MAA_CONSTANTS.BACKEND_URL;

// /api/kpi-matrix requires a valid Supabase bearer token (Backend/app/core/auth.py
// get_current_user). Pull the real session token, same pattern as campaigns/page.tsx.
async function getAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchWithRetry(url: string, options: RequestInit, retries = 3, delay = 1000): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        ...options,
        headers: { ...(await getAuthHeaders()), ...(options.headers || {}) },
      });
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      return res;
    } catch (e) {
      if (i === retries - 1) throw e;
      await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
    }
  }
  throw new Error('Max retries reached');
}

/**
 * Parse a formatted figure ("AED 12,345", "3.2x", "12%") to a number.
 * Returns null when the string carries no parseable numeric content — the
 * chart then omits that row rather than plotting a fabricated zero.
 */
function parseFigure(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = String(raw).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

export default function KPIMatrix() {
  const [timeframe, setTimeframe] = useState<'Daily' | 'Weekly' | 'Monthly'>('Daily');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [cards, setCards] = useState<KPICard[]>([]);

  const [roiCards, setRoiCards] = useState<ROICard[]>([]);
  const [roiNote, setRoiNote] = useState<string | null>(null);
  const [funnel, setFunnel] = useState<FunnelChannel[]>([]);
  const [funnelNote, setFunnelNote] = useState<string | null>(null);
  const [unattributedLeads, setUnattributedLeads] = useState<number>(0);

  const [matrixData, setMatrixData] = useState<MatrixRow[]>([]);

  const loadKPIData = useCallback(async (selectedTimeframe: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchWithRetry(`${BACKEND_URL}/api/kpi-matrix?timeframe=${selectedTimeframe.toLowerCase()}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      const data: KPIResponse = await response.json();

      if (data.cards?.length) setCards(data.cards);
      if (data.matrix?.length) setMatrixData(data.matrix);
    } catch (err) {
      setError(friendlyMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKPIData(timeframe);
  }, [timeframe, loadKPIData]);

  // NOTE: /api/analytics/roi-cards and /api/analytics/funnel do not exist in
  // Backend/main.py (grep confirms no matching @app route) — these calls always
  // 404 and roiCards/funnel stay empty, which just hides the two optional
  // sections below (they only render when length > 0). DECISION REQUIRED:
  // build real endpoints for ranked ROI cards / per-channel funnel, or remove
  // the dead UI sections — not done here since it needs new backend logic.
  useEffect(() => {
    authedFetch(`${BACKEND_URL}/api/analytics/roi-cards`).then(r => r.ok ? r.json() : { cards: [] })
      .then(d => { setRoiCards(d.cards || []); setRoiNote(d.note ?? null); })
      .catch(() => { setRoiCards([]); setRoiNote(null); });
    authedFetch(`${BACKEND_URL}/api/analytics/funnel`).then(r => r.ok ? r.json() : { funnel: [] })
      .then(d => {
        setFunnel(d.funnel || []);
        setFunnelNote(d.note ?? null);
        setUnattributedLeads(Number(d.unattributed_leads ?? 0));
      })
      .catch(() => { setFunnel([]); setFunnelNote(null); setUnattributedLeads(0); });
  }, []);

  // ── Derived, real-data-only view models ───────────────────────────────────
  // The handoff shows an eight-cell metric wall. We render the cells the
  // backend actually returned — no padding with invented metrics.
  const metricCells: MetricCellData[] = useMemo(
    () =>
      cards.map(card => ({
        label: card.label,
        value: card.val ?? null,
        valueTone: card.up ? ('success' as const) : ('warning' as const),
        caption: card.trend ? `${card.up ? '▲' : '▼'} ${card.trend}` : undefined,
      })),
    [cards],
  );

  // Revenue-vs-efficiency divergence, computed from the real matrix rows.
  const divergence = useMemo(() => {
    const rows = matrixData
      .map(r => ({ source: r.source, rev: parseFigure(r.rev), eff: parseFigure(r.eff) }))
      .filter((r): r is { source: string; rev: number; eff: number } => r.rev !== null && r.eff !== null);
    if (rows.length === 0) return null;
    const maxRev = Math.max(...rows.map(r => r.rev), 0) || 1;
    const maxEff = Math.max(...rows.map(r => r.eff), 0) || 1;
    const scored = rows.map(r => ({
      ...r,
      revPct: (r.rev / maxRev) * 100,
      effPct: (r.eff / maxEff) * 100,
    }));
    // The annotated marker: the source where revenue share and efficiency
    // share pull apart the most.
    const marker = scored.reduce((a, b) =>
      Math.abs(b.revPct - b.effPct) > Math.abs(a.revPct - a.effPct) ? b : a,
    );
    return { rows: scored, marker };
  }, [matrixData]);

  // "The one number this month" — highest revenue-attribution source.
  const oneNumber = useMemo(() => {
    const rows = matrixData
      .map(r => ({ source: r.source, rev: parseFigure(r.rev), raw: r.rev }))
      .filter((r): r is { source: string; rev: number; raw: string } => r.rev !== null);
    if (rows.length === 0) return null;
    return rows.reduce((a, b) => (b.rev > a.rev ? b : a));
  }, [matrixData]);

  const reasoningCards: ReasoningCard[] = useMemo(() => {
    const moved: ReasoningCard = divergence
      ? {
          kicker: 'WHAT MOVED EACH METRIC',
          body: `${divergence.marker.source} shows the widest gap between revenue attribution and efficiency across the ${matrixData.length} platform sources returned for this ${timeframe.toLowerCase()} window. Every figure on this screen is read straight from /api/kpi-matrix.`,
        }
      : {
          kicker: 'WHAT MOVED EACH METRIC',
          body: 'No attribution rows were returned for this window, so no per-metric movement can be attributed yet.',
          note: 'not-computed',
        };

    const recommend: ReasoningCard = roiCards.length
      ? {
          kicker: 'WHAT WE RECOMMEND',
          body: roiCards
            .slice(0, 3)
            .map(c => `#${c.rank} ${c.name}: ${c.recommended_action}`)
            .join(' · '),
        }
      : {
          kicker: 'WHAT WE RECOMMEND',
          body: 'Ranked recommendations come from the ROI action-card service, which is not wired to a backend route in this build. No recommendation is generated in its place.',
          note: 'not-connected',
        };

    return [moved, recommend];
  }, [divergence, matrixData.length, timeframe, roiCards]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="ANALYTICS SYSTEM"
          route="/kpi-matrix"
          title="KPI Matrix"
          status={
            loading
              ? { text: 'LOADING', tone: 'warning' }
              : error
                ? { text: 'Unavailable', tone: 'warning' }
                : { text: `${matrixData.length} SOURCES · ${cards.length} METRICS`, tone: 'success' }
          }
        />

        {/* ── Timeframe control ── */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Reporting timeframe"
            className="inline-flex items-center rounded-maa-chip border border-maa p-0.5"
          >
            {(['Daily', 'Weekly', 'Monthly'] as const).map(tf => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                aria-pressed={timeframe === tf}
                className={`maa-focus rounded-[6px] px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                  timeframe === tf
                    ? 'bg-[rgba(232,176,75,0.16)] text-maa-accent-label'
                    : 'text-maa-45 hover:text-maa-72'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
            Deep-core performance attribution
          </p>
        </div>

        {error ? (
          <p role="alert" className="font-mono text-[11px] text-maa-warning">
            {error}
          </p>
        ) : null}

        {/* ── Metric wall ── */}
        {metricCells.length > 0 ? (
          <div className={`transition-opacity duration-300 ${loading ? 'opacity-50' : 'opacity-100'}`}>
            <MetricWall cells={metricCells} columns={4} />
          </div>
        ) : !loading ? (
          <MaaCard className="text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-maa-45">
              {error ? `KPI data could not be loaded. ${error}` : 'No KPI data recorded yet'}
            </p>
          </MaaCard>
        ) : null}

        {/* ── The one number this month ── */}
        <MaaCard highlighted className="flex flex-col gap-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            The one number this month
          </p>
          {oneNumber ? (
            <>
              <p className="font-sora text-[34px] font-light leading-none text-white">
                {oneNumber.raw}
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Highest revenue attribution this {timeframe.toLowerCase()} window — {oneNumber.source}.
              </p>
            </>
          ) : (
            <>
              <p className="font-sora text-[34px] font-light leading-none text-white">
                <NotComputed />
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                No attribution rows returned, so there is no single headline number to show.
              </p>
              <FigureNote kind="not-computed" className="self-start" />
            </>
          )}
        </MaaCard>

        {/* ── Revenue vs efficiency divergence ── */}
        <MaaCard className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Revenue vs efficiency divergence
            </p>
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
              Bars normalised to the highest value in each series
            </p>
          </div>

          {divergence ? (
            <ul className="flex flex-col gap-3.5">
              {divergence.rows.map(row => {
                const isMarker = row.source === divergence.marker.source;
                return (
                  <li key={row.source} className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className={`font-sora text-[13px] ${isMarker ? 'text-maa-accent-label' : 'text-maa-72'}`}>
                        {row.source}
                        {isMarker ? (
                          <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                            ◂ widest divergence
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono text-[10px] text-maa-45">
                        {Math.round(row.revPct)}% rev · {Math.round(row.effPct)}% eff
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]">
                        <div
                          className="h-full rounded-full bg-maa-accent"
                          style={{ width: `${Math.max(0, Math.min(100, row.revPct))}%` }}
                        />
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]">
                        <div
                          className="h-full rounded-full bg-maa-cyan"
                          style={{ width: `${Math.max(0, Math.min(100, row.effPct))}%` }}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-start gap-2.5 py-4">
              <p className="text-[12px] text-maa-55">
                No numeric revenue/efficiency pairs available to plot.
              </p>
              <FigureNote kind="not-computed" />
            </div>
          )}
        </MaaCard>

        {/* ── Detailed attribution matrix ── */}
        <MaaCard className={`flex flex-col gap-4 transition-opacity duration-300 ${loading ? 'opacity-50' : 'opacity-100'}`}>
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            Attribution matrix
          </p>
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Platform source</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Impressions</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Conversions</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Spend</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Rev attribution</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 text-right font-medium">Efficiency</th>
                </tr>
              </thead>
              <tbody className="font-mono text-[12px]">
                {!loading && matrixData.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-maa-38">
                      {error ? `KPI data could not be loaded. ${error}` : 'Nothing to show yet. Connect a data source.'}
                    </td>
                  </tr>
                )}
                {matrixData.map((row, i) => (
                  <tr key={i} className="border-t border-maa transition-colors hover:bg-maa-cell">
                    <td className="px-3 py-3.5 font-sora text-[13px] text-white">{row.source}</td>
                    <td className="px-3 py-3.5 text-maa-62">{row.imp}</td>
                    <td className="px-3 py-3.5 text-maa-62">{row.conv}</td>
                    <td className="px-3 py-3.5 text-maa-62">{row.spend}</td>
                    <td className="px-3 py-3.5 text-maa-accent-label">{row.rev}</td>
                    <td className="px-3 py-3.5 text-right text-maa-cyan">{row.eff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </MaaCard>

        {/* ── What moved each metric / what we recommend ── */}
        <ReasoningCardSet cards={reasoningCards} />

        {/* Day 4.2: RANKED ROI ACTION CARDS */}
        {roiCards.length > 0 && (
          <MaaCard className="flex flex-col gap-4">
            <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              <Trophy size={13} aria-hidden="true" /> Ranked ROI action cards
            </p>
            <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-3 lg:grid-cols-5">
              {roiCards.map((c) => (
                <li key={c.campaign_id} className="rounded-maa-control border border-maa bg-maa-cell p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] text-maa-accent-label">#{c.rank}</span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">{c.platform}</span>
                  </div>
                  <p className="mb-1 truncate font-sora text-[13px] text-white">{c.name}</p>
                  {/*
                    TRUTHFULNESS FIX (2026-09-16). This showed revenue ALONE on
                    a card headed "Ranked ROI". A campaign that spent 30,000 to
                    make 21,000 therefore rendered as a confident "AED 21,000"
                    next to the words "losing money on every unit of spend" —
                    a correct number under a label that implies the opposite,
                    which §9 counts as a violation just as much as a wrong one.
                    Revenue is not ROI. Show what the ranking is actually made
                    of: spend, revenue and the resulting ROAS.
                  */}
                  <dl className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <div className="flex items-baseline gap-1">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-maa-45">Rev</dt>
                      <dd className="font-mono text-[11px] text-maa-cyan">AED {Number(c.revenue).toLocaleString()}</dd>
                    </div>
                    <div className="flex items-baseline gap-1">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-maa-45">Spend</dt>
                      <dd className="font-mono text-[11px] text-maa-62">
                        {c.spend != null && c.spend > 0 ? `AED ${Number(c.spend).toLocaleString()}` : '—'}
                      </dd>
                    </div>
                  </dl>
                  {c.roas != null ? (
                    <p className={`mb-2 font-mono text-[11px] ${Number(c.roas) >= 1 ? 'text-maa-accent-label' : 'text-maa-warning'}`}>
                      {Number(c.roas).toFixed(2)}x ROAS
                      {c.roi_pct != null && (
                        <span className="text-maa-55">
                          {' · '}{Number(c.roi_pct) >= 0 ? '+' : ''}{Number(c.roi_pct).toFixed(0)}% ROI
                        </span>
                      )}
                    </p>
                  ) : (
                    // Not a zero and not a low score — genuinely not computable.
                    // Saying so beats printing a number that does not exist.
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-maa-45">
                      ROI not computable
                    </p>
                  )}
                  <p className="text-[11px] leading-snug text-maa-55">{c.recommended_action}</p>
                </li>
              ))}
            </ul>
            {roiNote && (
              <p className="text-[11px] leading-snug text-maa-55">{roiNote}</p>
            )}
          </MaaCard>
        )}

        {/* Day 4.2: FUNNEL PER CHANNEL */}
        {funnel.length > 0 && (
          <MaaCard className="flex flex-col gap-4">
            <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              <Filter size={13} aria-hidden="true" /> Funnel per channel
            </p>
            <ul className="flex flex-col gap-3">
              {funnel.map((f) => (
                <li key={f.channel} className="flex items-center gap-3">
                  <span className="w-28 shrink-0 truncate font-mono text-[10px] uppercase tracking-[0.14em] text-maa-62">{f.channel}</span>
                  {/*
                    READABILITY FIX (2026-09-16). The stage name lived only in a
                    `title` tooltip, so the row rendered as "META 4 2 1 1 8" —
                    five bare numbers with nothing saying which stage each one
                    was. A funnel whose stages are unlabelled is not a funnel.
                    The label is now on the bar itself.
                  */}
                  <div className="flex flex-1 gap-1">
                    {Object.entries(f.stages).map(([stage, count]) => (
                      <div key={stage} className="flex-1 rounded-[4px] bg-[rgba(232,176,75,0.14)] px-1 py-1 text-center">
                        <span className="block truncate font-mono text-[8px] uppercase tracking-[0.1em] text-maa-45">{stage}</span>
                        <span className="font-mono text-[11px] text-maa-accent-label">{count}</span>
                      </div>
                    ))}
                  </div>
                  <div className="w-14 shrink-0 text-right">
                    <span className="block font-mono text-[8px] uppercase tracking-[0.1em] text-maa-45">Total</span>
                    <span className="font-mono text-[11px] text-white">{f.total}</span>
                  </div>
                </li>
              ))}
            </ul>
            {/*
              The backend counts leads with no source field separately rather
              than attributing them to "direct". That distinction is the whole
              point, so it has to be visible — the UI was discarding it.
            */}
            {(funnelNote || unattributedLeads > 0) && (
              <p className="text-[11px] leading-snug text-maa-55">
                {funnelNote ?? `${unattributedLeads} lead(s) carry no source field and are not attributed to a channel.`}
              </p>
            )}
          </MaaCard>
        )}

      </div>
    </div>
  );
}
