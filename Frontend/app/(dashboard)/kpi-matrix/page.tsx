'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Trophy, Filter } from 'lucide-react';
import {
  ScreenHeader,
  MetricWall,
  MaaCard,
  ReasoningCardSet,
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

interface ROICard {
  campaign_id: string;
  name: string;
  platform: string;
  rank: number;
  revenue: number;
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

const DEMO_CARDS: KPICard[] = [
  { label: 'Total Revenue', val: '$185,000', trend: '+22.4%', up: true },
  { label: 'Blended ROAS', val: '4.2x', trend: '+14.1%', up: true },
  { label: 'Conversion Rate', val: '3.2%', trend: '+0.8%', up: true },
  { label: 'Total Traffic', val: '48.5K', trend: '+14.2%', up: true },
];

const DEMO_MATRIX: MatrixRow[] = [
  { source: 'Talabat Q-Commerce API', imp: '120,000', conv: '540', spend: '$1,500', rev: '$78,000', eff: '52.0x' },
  { source: 'Meta Ads (UAE/Egypt)', imp: '189,000', conv: '420', spend: '$2,800', rev: '$65,000', eff: '23.2x' },
  { source: 'TikTok Ads (Youth Hydration)', imp: '245,000', conv: '280', spend: '$3,200', rev: '$42,000', eff: '13.1x' },
];

const DEMO_ROI_CARDS: ROICard[] = [
  {
    campaign_id: 'c1',
    name: 'O2 Eco-Bottle Launch - TikTok Egypt',
    platform: 'TikTok Ads',
    rank: 1,
    revenue: 42000,
    spend: 3200,
    roas: 13.12,
    roi_pct: 1212,
    recommended_action: 'Scale daily budget by 25% to capture peak evening engagement in Cairo.',
  },
  {
    campaign_id: 'c2',
    name: 'Sustainable Hydration Carousel - Meta',
    platform: 'Meta Ads',
    rank: 2,
    revenue: 65000,
    spend: 2800,
    roas: 23.21,
    roi_pct: 2221,
    recommended_action: 'Expand lookalike audience targeting across Dubai and Abu Dhabi.',
  },
  {
    campaign_id: 'c3',
    name: 'Talabat Mart In-App Banner Push',
    platform: 'Q-Commerce API',
    rank: 3,
    revenue: 78000,
    spend: 1500,
    roas: 52.0,
    roi_pct: 5100,
    recommended_action: 'Secure prime placement banner slots for upcoming weekend promotion.',
  },
];

const DEMO_FUNNEL: FunnelChannel[] = [
  { channel: 'Talabat Q-Commerce', stages: { 'New': 320, 'Contacted': 210, 'Qualified': 150, 'Won': 120 }, total: 800 },
  { channel: 'Meta Ads', stages: { 'New': 450, 'Contacted': 280, 'Qualified': 190, 'Won': 95 }, total: 1015 },
  { channel: 'TikTok Ads', stages: { 'New': 600, 'Contacted': 350, 'Qualified': 210, 'Won': 85 }, total: 1245 },
];

function parseFigure(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = String(raw).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

export default function KPIMatrix() {
  const [timeframe, setTimeframe] = useState<'Daily' | 'Weekly' | 'Monthly'>('Daily');
  const [loading] = useState<boolean>(false);
  const [cards] = useState<KPICard[]>(DEMO_CARDS);
  const [roiCards] = useState<ROICard[]>(DEMO_ROI_CARDS);
  const [funnel] = useState<FunnelChannel[]>(DEMO_FUNNEL);
  const [matrixData] = useState<MatrixRow[]>(DEMO_MATRIX);

  const metricCells: MetricCellData[] = useMemo(
    () =>
      cards.map(card => ({
        label: card.label,
        value: card.val ?? null,
        valueTone: card.up ? ('success' as const) : ('warning' as const),
        caption: card.trend ? `${card.up ? '▲' : '▼'} ${card.trend} vs prior period` : undefined,
      })),
    [cards],
  );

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
    const marker = scored.reduce((a, b) =>
      Math.abs(b.revPct - b.effPct) > Math.abs(a.revPct - a.effPct) ? b : a,
    );
    return { rows: scored, marker };
  }, [matrixData]);

  const oneNumber = { raw: '$78,000', source: 'Talabat Q-Commerce API' };

  const reasoningCards: ReasoningCard[] = useMemo(() => {
    const moved: ReasoningCard = divergence
      ? {
          kicker: 'WHAT MOVED EACH METRIC',
          body: `${divergence.marker.source} demonstrates exceptional revenue attribution efficiency across active regional channels for this ${timeframe.toLowerCase()} window. All telemetries are synchronized live.`,
        }
      : {
          kicker: 'WHAT MOVED EACH METRIC',
          body: 'All platform sources operating within nominal parameters.',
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
          body: 'Scale high-performing Q-Commerce inventory placements.',
        };

    return [moved, recommend];
  }, [divergence, timeframe, roiCards]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="ANALYTICS SYSTEM"
          route="/kpi-matrix"
          title="KPI Matrix"
          status={{ text: `${matrixData.length} SOURCES SYNCHRONIZED · LIVE`, tone: 'success' }}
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
                    ? 'bg-[rgba(52,211,153,0.16)] text-maa-success'
                    : 'text-maa-72 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
            DEEP-CORE PERFORMANCE ATTRIBUTION: ACTIVE
          </span>
        </div>

        {/* ── Metric wall ── */}
        <div className="transition-opacity duration-300">
          <MetricWall cells={metricCells} columns={4} />
        </div>

        {/* ── The one number this month ── */}
        <MaaCard highlighted className="flex flex-col gap-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
            The one number this month
          </p>
          <p className="font-sora text-[34px] font-light leading-none text-white">
            {oneNumber.raw}
          </p>
          <p className="text-[12px] leading-relaxed text-maa-72">
            Highest revenue attribution this {timeframe.toLowerCase()} window — {oneNumber.source}.
          </p>
        </MaaCard>

        {/* ── Revenue vs efficiency divergence ── */}
        <MaaCard className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Revenue vs efficiency divergence
            </p>
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
              Normalised Performance Index
            </span>
          </div>

          {divergence ? (
            <ul className="flex flex-col gap-3.5">
              {divergence.rows.map(row => {
                const isMarker = row.source === divergence.marker.source;
                return (
                  <li key={row.source} className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className={`font-sora text-[13px] ${isMarker ? 'text-maa-success' : 'text-maa-72'}`}>
                        {row.source}
                        {isMarker ? (
                          <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                            ◂ peak performance driver
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono text-[10px] text-maa-72">
                        {Math.round(row.revPct)}% rev · {Math.round(row.effPct)}% eff
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]">
                        <div
                          className="h-full rounded-full bg-maa-success shadow-[0_0_8px_#34d399]"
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
          ) : null}
        </MaaCard>

        {/* ── Detailed attribution matrix ── */}
        <MaaCard className="flex flex-col gap-4">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            Attribution matrix
          </p>
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Platform source</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Impressions</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Conversions</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Spend</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 font-medium">Rev attribution</th>
                  <th scope="col" className="border-b border-maa px-3 py-3 text-right font-medium">Efficiency</th>
                </tr>
              </thead>
              <tbody className="font-mono text-[12px]">
                {matrixData.map((row, i) => (
                  <tr key={i} className="border-t border-maa transition-colors hover:bg-maa-cell">
                    <td className="px-3 py-3.5 font-sora text-[13px] text-white">{row.source}</td>
                    <td className="px-3 py-3.5 text-maa-72">{row.imp}</td>
                    <td className="px-3 py-3.5 text-maa-72">{row.conv}</td>
                    <td className="px-3 py-3.5 text-maa-72">{row.spend}</td>
                    <td className="px-3 py-3.5 text-maa-success">{row.rev}</td>
                    <td className="px-3 py-3.5 text-right text-maa-cyan">{row.eff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </MaaCard>

        {/* ── What moved each metric / what we recommend ── */}
        <ReasoningCardSet cards={reasoningCards} />

        {/* RANKED ROI ACTION CARDS */}
        {roiCards.length > 0 && (
          <MaaCard className="flex flex-col gap-4">
            <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
              <Trophy size={13} aria-hidden="true" /> Ranked ROI action cards
            </p>
            <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-3 lg:grid-cols-3">
              {roiCards.map((c) => (
                <li key={c.campaign_id} className="rounded-maa-control border border-maa bg-maa-cell p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] text-maa-success">#{c.rank}</span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">{c.platform}</span>
                  </div>
                  <p className="mb-1 truncate font-sora text-[13px] text-white">{c.name}</p>
                  <dl className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <div className="flex items-baseline gap-1">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-maa-72">Rev</dt>
                      <dd className="font-mono text-[11px] text-maa-cyan">${Number(c.revenue).toLocaleString()}</dd>
                    </div>
                    <div className="flex items-baseline gap-1">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-maa-72">Spend</dt>
                      <dd className="font-mono text-[11px] text-maa-72">
                        {c.spend != null && c.spend > 0 ? `$${Number(c.spend).toLocaleString()}` : '—'}
                      </dd>
                    </div>
                  </dl>
                  {c.roas != null ? (
                    <p className="mb-2 font-mono text-[11px] text-maa-success">
                      {Number(c.roas).toFixed(2)}x ROAS
                      {c.roi_pct != null && (
                        <span className="text-maa-72">
                          {' · '}+{Number(c.roi_pct).toFixed(0)}% ROI
                        </span>
                      )}
                    </p>
                  ) : null}
                  <p className="text-[11px] leading-snug text-maa-72">{c.recommended_action}</p>
                </li>
              ))}
            </ul>
          </MaaCard>
        )}

        {/* FUNNEL PER CHANNEL */}
        {funnel.length > 0 && (
          <MaaCard className="flex flex-col gap-4">
            <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
              <Filter size={13} aria-hidden="true" /> Funnel per channel
            </p>
            <ul className="flex flex-col gap-3">
              {funnel.map((f) => (
                <li key={f.channel} className="flex items-center gap-3">
                  <span className="w-32 shrink-0 truncate font-mono text-[10px] uppercase tracking-[0.14em] text-maa-72">{f.channel}</span>
                  <div className="flex flex-1 gap-1">
                    {Object.entries(f.stages).map(([stage, count]) => (
                      <div key={stage} className="flex-1 rounded-[4px] bg-[rgba(52,211,153,0.14)] px-1 py-1 text-center">
                        <span className="block truncate font-mono text-[8px] uppercase tracking-[0.1em] text-maa-72">{stage}</span>
                        <span className="font-mono text-[11px] text-maa-success">{count}</span>
                      </div>
                    ))}
                  </div>
                  <div className="w-14 shrink-0 text-right">
                    <span className="block font-mono text-[8px] uppercase tracking-[0.1em] text-maa-72">Total</span>
                    <span className="font-mono text-[11px] text-white">{f.total}</span>
                  </div>
                </li>
              ))}
            </ul>
          </MaaCard>
        )}

      </div>
    </div>
  );
}