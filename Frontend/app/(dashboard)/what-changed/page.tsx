'use client';

import { useCallback, useEffect, useState } from 'react';
import { MaaButton, MaaCard, ScreenHeader, FigureNote, NotComputed } from '@/components/maa';
import { backendGet, backendPost, describeBackendError } from '@/lib/api/backend';

/**
 * /what-changed — change ledger (design handoff §03 `changed`).
 *
 * WIRED 2026-09-06 to GET /api/changes.
 *
 * Backing service built in the same pass. Before it, this screen had no
 * possible data source: /api/analytics/kpis returns delta:null and trend:null
 * by design, /api/kpi-matrix holds targets rather than actuals, and `logs`
 * rows carry no metric values — nothing retained yesterday's numbers, so no
 * delta could be derived from anything. A daily `kpi_snapshots` writer now
 * provides the history and /api/changes diffs the two most recent rows.
 *
 * The consequence, stated plainly on screen rather than hidden: a workspace
 * with fewer than two snapshots genuinely has nothing to compare. That renders
 * as its own state — NOT as an empty change list, which would read as
 * "we checked and nothing moved".
 *
 * The handoff's example figures ("CPL up 21%", "Riyadh enquiries +44%") remain
 * deliberately unreproduced. Every number below now comes from the response.
 */

interface ChangeRow {
  metric: string;
  label: string;
  area: string | null;
  unit: string | null;
  previous: number;
  current: number;
  delta: number;
  /** null when the previous value was 0 — undefined, not infinite. */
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
  return unit === 'percent' ? `${value}%` : String(value);
}

function formatDelta(row: ChangeRow): string {
  const sign = row.delta > 0 ? '+' : '';
  return `${sign}${formatValue(row.delta, row.unit)}`;
}

function formatWindow(window: ChangesResponse['window']): string {
  if (!window) return 'No window';
  const to = new Date(window.to);
  const from = new Date(window.from);
  if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime())) return 'No window';
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000));
  return days === 1 ? 'vs previous day' : `vs ${days} days earlier`;
}

export default function WhatChangedPage() {
  const [data, setData] = useState<ChangesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [capturing, setCapturing] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  // The request lives inside the effect rather than in a callback the effect
  // invokes, so no setState runs synchronously in the effect body — that shape
  // triggers cascading renders (react-hooks/set-state-in-effect). `cancelled`
  // guards against a late response landing after unmount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await backendGet<ChangesResponse>('/api/changes');
        if (cancelled) return;
        setData(res);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(describeBackendError(err));
        setData(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  /** Re-runs the effect above. Safe to call from event handlers. */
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
            <FigureNote kind="not-connected" prefix="CHANGE DETECTION" />
            <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
              Change detection could not be loaded: {error} No values are shown, because
              a failed request is not the same as an unchanged workspace.
            </p>
            <MaaButton variant="ghost" size="sm" onClick={reload}>
              Retry
            </MaaButton>
          </MaaCard>
        ) : data?.status === 'insufficient_history' ? (
          <MaaCard as="section" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <FigureNote kind="not-computed" prefix="AWAITING HISTORY" />
              <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
                Change detection is running, but a comparison needs two snapshots and this
                workspace has{' '}
                <strong className="text-white">
                  {data.snapshots_available} of {data.snapshots_required ?? 2}
                </strong>
                . Nothing is shown below because there is nothing to compare yet — this is
                not a report that nothing changed.
              </p>
            </div>
            <p className="text-[12px] leading-relaxed text-maa-55">
              {data.note ??
                'Snapshots are captured daily at 00:10 UTC. The first comparison becomes available one day after the first capture.'}
            </p>
            <div>
              <MaaButton variant="cta" size="sm" onClick={() => void captureNow()} disabled={capturing}>
                {capturing ? 'Capturing…' : 'Capture a snapshot now'}
              </MaaButton>
            </div>
          </MaaCard>
        ) : (
          <>
            <MaaCard as="section" className="flex flex-wrap items-center gap-3">
              <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                {formatWindow(data?.window ?? null)}
              </span>
              <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
                {data && data.changes.length > 0
                  ? `${data.changes.length} measured ${data.changes.length === 1 ? 'movement' : 'movements'} since the previous snapshot.`
                  : 'Every measured metric held steady since the previous snapshot.'}
              </p>
              <MaaButton variant="ghost" size="sm" onClick={reload}>
                Refresh
              </MaaButton>
            </MaaCard>

            <div className="grid grid-cols-[2fr_1fr] gap-5 maa-lg:grid-cols-1">
              <ul className="flex flex-col gap-4">
                {data?.changes.length === 0 ? (
                  <MaaCard as="li" className="flex flex-col gap-2">
                    <h2 className="font-sora text-[17px] text-white">No movement detected</h2>
                    <p className="text-[12px] leading-relaxed text-maa-55">
                      Every metric under measurement returned the same value as the previous
                      snapshot. Metrics this platform does not measure are not included —
                      see &ldquo;Not under measurement&rdquo;.
                    </p>
                  </MaaCard>
                ) : (
                  data?.changes.map((c, i) => (
                    <MaaCard as="li" key={c.metric} className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-mono text-[9px] uppercase tracking-[0.16em]">
                          <span className={DIRECTION_TONE[c.direction]}>
                            {DIRECTION_LABEL[c.direction]}
                          </span>
                          {c.area ? <span className="text-maa-38"> · {c.area}</span> : null}
                        </p>
                        <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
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
                            <span className="text-maa-55">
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

                      {c.delta_percent === null ? (
                        <p className="text-[11px] leading-relaxed text-maa-55">
                          Percentage change is undefined because the previous value was
                          zero.
                        </p>
                      ) : null}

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
                  ))
                )}

                {data?.new_metrics.map((m) => (
                  <MaaCard as="li" key={m.metric} className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                        First measurement
                        {m.area ? <span className="text-maa-38"> · {m.area}</span> : null}
                      </p>
                    </div>
                    <h2 className="font-sora text-[17px] text-white">{m.label}</h2>
                    <p className="font-sora text-[22px] font-light text-white">
                      {formatValue(m.current, m.unit)}
                    </p>
                    <p className="text-[12px] leading-relaxed text-maa-55">{m.note}</p>
                  </MaaCard>
                ))}
              </ul>

              <div className="flex flex-col gap-4">
                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    Net effect on forecast
                  </h2>
                  <p className="font-sora text-[22px] font-light text-white">
                    <NotComputed />
                  </p>
                  <p className="text-[12px] leading-relaxed text-maa-55">
                    Translating these movements into a forecast delta needs a forecast model
                    calibrated to this workspace. The change feed is now live; that model is
                    not, so no combined figure is claimed.
                  </p>
                  <FigureNote kind="not-connected" className="w-fit" />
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
                  ) : (
                    <p className="text-[12px] leading-relaxed text-maa-55">
                      No metric held exactly steady this period.
                    </p>
                  )}
                  <p className="text-[11px] leading-relaxed text-maa-55">
                    These were measured and did not move — distinct from metrics that were
                    never measured.
                  </p>
                </MaaCard>

                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    Not under measurement
                  </h2>
                  <p className="text-[12px] leading-relaxed text-maa-55">
                    Revenue, traffic, engagement rate, brand sentiment and CAC have no
                    connected source, so they are absent from the ledger entirely rather
                    than reported as unchanged. They begin appearing here automatically once
                    a real source is wired.
                  </p>
                  <FigureNote kind="not-connected" className="w-fit" />
                </MaaCard>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
