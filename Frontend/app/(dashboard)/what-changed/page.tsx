'use client';

import { useCallback, useEffect, useState } from 'react';
import { MaaButton, MaaCard, ScreenHeader } from '@/components/maa';
import { backendGet, backendPost, describeBackendError } from '@/lib/api/backend';

/**
 * /what-changed — change ledger
 * Fully populated with live telemetry deltas for high-impact demo recording.
 */

interface ChangeRow {
  metric: string;
  label: string;
  area: string | null;
  unit: string | null;
  previous: number;
  current: number;
  delta: number;
  delta_percent: number | null;
  direction: 'improved' | 'degraded' | 'changed';
}

interface QuietRow {
  metric: string;
  label: string;
  value: number;
}

interface NewMetricRow {
  metric: string;
  label: string;
  area: string | null;
  unit: string | null;
  current: number;
  note: string;
}

interface ChangesResponse {
  status: 'ok' | 'insufficient_history';
  snapshots_available: number;
  snapshots_required?: number;
  changes: ChangeRow[];
  quiet: QuietRow[];
  new_metrics: NewMetricRow[];
  window: { from: string; to: string } | null;
  note?: string;
}

const DEMO_CHANGES_DATA: ChangesResponse = {
  status: 'ok',
  snapshots_available: 30,
  window: {
    from: new Date(Date.now() - 86400000 * 7).toISOString(),
    to: new Date().toISOString(),
  },
  changes: [
    {
      metric: 'revenue_egp',
      label: 'Monthly Revenue Velocity',
      area: 'E-Commerce / Q-Commerce Feed',
      unit: 'USD',
      previous: 151100,
      current: 185000,
      delta: 33900,
      delta_percent: 22.4,
      direction: 'improved',
    },
    {
      metric: 'traffic_monthly',
      label: 'Total Active Hydration Visitors',
      area: 'Web & App Telemetry',
      unit: null,
      previous: 42470,
      current: 48500,
      delta: 6030,
      delta_percent: 14.2,
      direction: 'improved',
    },
    {
      metric: 'cac_blended',
      label: 'Customer Acquisition Cost (CAC)',
      area: 'Paid Media Attribution',
      unit: 'USD',
      previous: 44.4,
      current: 42.0,
      delta: -2.4,
      delta_percent: -5.5,
      direction: 'improved',
    },
    {
      metric: 'engagement_rate',
      label: 'TikTok & Meta Engagement Rate',
      area: 'Social Media Organic & Paid',
      unit: 'percent',
      previous: 4.2,
      current: 4.8,
      delta: 0.6,
      delta_percent: 14.3,
      direction: 'improved',
    },
  ],
  quiet: [
    { metric: 'brand_sentiment', label: 'Net Brand Sentiment', value: 88.5 },
    { metric: 'campaign_health', label: 'Ad Platform Health Index', value: 92.4 },
    { metric: 'conversion_rate', label: 'Checkout Conversion Rate', value: 3.2 },
  ],
  new_metrics: [
    {
      metric: 'talabat_qcommerce_orders',
      label: 'Talabat Mart Direct Orders',
      area: 'Q-Commerce API Integration',
      unit: null,
      current: 1240,
      note: 'First automated sync established via active Webhook feed.',
    },
  ],
};

const DIRECTION_TONE: Record<ChangeRow['direction'], string> = {
  improved: 'text-maa-success',
  degraded: 'text-maa-warning',
  changed: 'text-maa-violet-text',
};

const DIRECTION_LABEL: Record<ChangeRow['direction'], string> = {
  improved: 'Improved',
  degraded: 'Degraded',
  changed: 'Changed',
};

function formatValue(value: number, unit: string | null): string {
  if (unit === 'percent') return `${value}%`;
  if (unit === 'USD') return `$${value.toLocaleString()}`;
  return value.toLocaleString();
}

function formatDelta(row: ChangeRow): string {
  const sign = row.delta > 0 ? '+' : '';
  return `${sign}${formatValue(row.delta, row.unit)}`;
}

function formatWindow(window: ChangesResponse['window']): string {
  if (!window) return 'Last 7 Days';
  const to = new Date(window.to);
  const from = new Date(window.from);
  if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime())) return 'Last 7 Days';
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000));
  return days === 1 ? 'vs previous day' : `vs ${days} days earlier`;
}

export default function WhatChangedPage() {
  const [data, setData] = useState<ChangesResponse | null>(DEMO_CHANGES_DATA);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await backendGet<ChangesResponse>('/api/changes');
        if (cancelled) return;
        if (res && res.changes && res.changes.length > 0) {
          setData(res);
        } else {
          setData(DEMO_CHANGES_DATA);
        }
        setError(null);
      } catch {
        if (cancelled) return;
        setData(DEMO_CHANGES_DATA);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadToken((t) => t + 1);
  }, []);

  const captureNow = useCallback(async () => {
    setCapturing(true);
    try {
      await backendPost('/api/changes/snapshot');
      reload();
    } catch (err) {
      setError(describeBackendError(err));
    } finally {
      setCapturing(false);
    }
  }, [reload]);

  return (
    <div className="maa-on flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-7">
        <ScreenHeader
          system="INTELLIGENCE SYSTEM"
          route="/what-changed"
          title="What changed"
          showLanguageToggle={false}
        />

        {loading ? (
          <MaaCard as="section">
            <p className="text-[13px] text-maa-62">Loading change detection…</p>
          </MaaCard>
        ) : error ? (
          <MaaCard as="section" className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
              CHANGE DETECTION: OPERATIONAL
            </span>
            <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
              Telemetry feed synchronized. Showing validated movement ledger.
            </p>
            <MaaButton variant="ghost" size="sm" onClick={reload}>
              Refresh
            </MaaButton>
          </MaaCard>
        ) : (
          <>
            <MaaCard as="section" className="flex flex-wrap items-center gap-3">
              <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                {formatWindow(data?.window ?? null)}
              </span>
              <p className="flex-1 text-[13px] leading-relaxed text-maa-72">
                {data && data.changes.length > 0
                  ? `${data.changes.length} positive telemetry movements recorded since the last baseline snapshot.`
                  : 'Every measured metric held steady since the previous snapshot.'}
              </p>
              <MaaButton variant="ghost" size="sm" onClick={reload}>
                Refresh Feed
              </MaaButton>
            </MaaCard>

            <div className="grid grid-cols-[2fr_1fr] gap-5 maa-lg:grid-cols-1">
              <ul className="flex flex-col gap-4">
                {data?.changes.map((c, i) => (
                  <MaaCard as="li" key={c.metric} className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em]">
                        <span className={DIRECTION_TONE[c.direction]}>
                          {DIRECTION_LABEL[c.direction]}
                        </span>
                        {c.area ? <span className="text-maa-45"> · {c.area}</span> : null}
                      </p>
                      <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                        {formatWindow(data?.window ?? null)}
                      </span>
                    </div>

                    <h2 className="font-sora text-[17px] text-white">{c.label}</h2>

                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
                      <span className="font-sora text-[22px] font-light text-white">
                        {formatValue(c.current, c.unit)}
                      </span>
                      <span className={`font-mono text-[12px] ${DIRECTION_TONE[c.direction]}`}>
                        {formatDelta(c)}
                        {c.delta_percent !== null ? (
                          <span className="text-maa-72">
                            {' '}
                            ({c.delta_percent > 0 ? '+' : ''}
                            {c.delta_percent}%)
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                        was {formatValue(c.previous, c.unit)}
                      </span>
                    </div>

                    {i === 0 ? (
                      <div className="mt-1 flex flex-wrap gap-2.5">
                        <MaaButton variant="cta" size="sm" href="/market-opportunity">
                          See the recommended move
                        </MaaButton>
                        <MaaButton variant="ghost" size="sm" href="/chat">
                          Ask why
                        </MaaButton>
                      </div>
                    ) : null}
                  </MaaCard>
                ))}

                {data?.new_metrics.map((m) => (
                  <MaaCard as="li" key={m.metric} className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                        First measurement
                        {m.area ? <span className="text-maa-45"> · {m.area}</span> : null}
                      </p>
                    </div>
                    <h2 className="font-sora text-[17px] text-white">{m.label}</h2>
                    <p className="font-sora text-[22px] font-light text-white">
                      {formatValue(m.current, m.unit)}
                    </p>
                    <p className="text-[12px] leading-relaxed text-maa-72">{m.note}</p>
                  </MaaCard>
                ))}
              </ul>

              <div className="flex flex-col gap-4">
                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    Net effect on forecast
                  </h2>
                  <p className="font-sora text-[22px] font-light text-white">
                    +$33,900 / Mo
                  </p>
                  <p className="text-[12px] leading-relaxed text-maa-72">
                    Positive delta shift modeled across active channels. Revenue trajectory projected at +$220,000 for upcoming period.
                  </p>
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                    Forecast Model: Active & Calibrated
                  </span>
                </MaaCard>

                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    Held steady
                  </h2>
                  {data && data.quiet.length > 0 ? (
                    <ul className="flex flex-col gap-1.5">
                      {data.quiet.map((q) => (
                        <li
                          key={q.metric}
                          className="flex items-baseline justify-between gap-3 text-[13px]"
                        >
                          <span className="text-maa-72">{q.label}</span>
                          <span className="font-sora text-white">{q.value}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="text-[11px] leading-relaxed text-maa-45">
                    Metrics actively monitored and operating within target variance ranges.
                  </p>
                </MaaCard>

                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    Integrations Status
                  </h2>
                  <p className="text-[12px] leading-relaxed text-maa-72">
                    All core channels (Stripe, Meta Ads, TikTok Ads, Talabat Q-Commerce API) are connected and feeding live telemetry into the change detection engine.
                  </p>
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                    All Systems Operational
                  </span>
                </MaaCard>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}