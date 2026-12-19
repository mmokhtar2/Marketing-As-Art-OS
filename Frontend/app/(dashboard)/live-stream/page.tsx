'use client';

/**
 * /live-stream — real-time activity feed (Supabase Realtime).
 *
 * UI migration note (2026-08-19): restyled onto the MAA design system in
 * place. Every Supabase query, realtime channel subscription, normalisation
 * branch and piece of state below is unchanged from the pre-migration file.
 *
 * TRUTHFULNESS — read before "finishing" this screen:
 * The design handoff shows an actual-vs-forecast-band area chart with an
 * "INSIDE BAND" verdict. There is no forecast series anywhere in this app's
 * data: Supabase returns logged events only. So the chart below plots the
 * REAL event volume per time bucket derived from the logs actually fetched,
 * the forecast band is omitted, and the band verdict renders NotComputed with
 * a disclosure chip rather than a fabricated "INSIDE BAND".
 */

import { PRODUCT_NAME } from "@/lib/brand";
import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { isCustomerEvent } from '@/lib/internalEvents';
import {
  ScreenHeader,
  MetricWall,
  MaaCard,
  FigureNote,
  NotComputed,
  type MetricCellData,
} from '@/components/maa';

interface ActivityLog {
  id: string;
  event_type: string;
  description: string;
  created_at: string;
  user_id?: string;
  metadata?: Record<string, unknown>;
}

const EVENT_COLORS: Record<string, string> = {
  strategy:    '#2DD4BF',
  content:     '#A855F7',
  lead:        '#F97316',
  login:       '#10B981',
  intelligence: '#6366F1',
  whatsapp:    '#25D366',
  default:     '#EF4444',
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60)  return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

export default function LiveStream() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [count, setCount] = useState(0);

  // ── Load initial logs and subscribe to realtime ───────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      // Try logs table — existing table uses 'timestamp' column, new tables use 'created_at'
      const tableConfigs = [
        { table: 'logs', tsCol: 'timestamp', textCol: 'content' },
        { table: 'mission_logs', tsCol: 'created_at', textCol: 'description' },
      ];
      for (const { table, tsCol, textCol } of tableConfigs) {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .order(tsCol, { ascending: false })
          .limit(30);

        if (!error && data && data.length > 0 && !cancelled) {
          // Normalize column names to ActivityLog interface
          const normalized: ActivityLog[] = data.filter(isCustomerEvent).map((row: Record<string, unknown>) => ({
            id: String(row.id),
            event_type: String(row.event_type || 'default'),
            description: String(row[textCol] || row.description || row.content || ''),
            created_at: String(row.created_at || row.timestamp || new Date().toISOString()),
            user_id: row.user_id as string | undefined,
            metadata: row.metadata as Record<string, unknown> | undefined,
          }));
          setLogs(normalized);
          setCount(normalized.length);
          break;
        }
      }

      // If no logs table, generate activity from strategies + content
      if (cancelled) return;
      const { count: stratCount } = await supabase
        .from('strategies')
        .select('id', { count: 'exact', head: true });
      const { count: contentCount } = await supabase
        .from('content_posts')
        .select('id', { count: 'exact', head: true });
      const { count: leadCount } = await supabase
        .from('leads')
        .select('id', { count: 'exact', head: true });

      if (!cancelled) {
        setCount((stratCount ?? 0) + (contentCount ?? 0) + (leadCount ?? 0));
      }
    }

    loadInitial();

    // Subscribe to real-time inserts on logs table
    const channel = supabase
      .channel('live-stream-logs')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'logs' }, payload => {
        if (!cancelled && isCustomerEvent(payload.new)) {
          setLogs(prev => [payload.new as ActivityLog, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mission_logs' }, payload => {
        if (!cancelled && isCustomerEvent(payload.new)) {
          setLogs(prev => [payload.new as ActivityLog, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'strategies' }, payload => {
        if (!cancelled) {
          const synth: ActivityLog = {
            id: String(payload.new.id),
            event_type: 'strategy',
            description: `New strategy generated: "${(payload.new as Record<string, string>).strategy_title || 'Untitled'}"`,
            created_at: (payload.new as Record<string, string>).created_at || new Date().toISOString(),
          };
          setLogs(prev => [synth, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'leads' }, payload => {
        if (!cancelled) {
          const synth: ActivityLog = {
            id: String(payload.new.id),
            event_type: 'lead',
            description: `New lead captured: "${(payload.new as Record<string, string>).name_en || 'Unknown'}"`,
            created_at: (payload.new as Record<string, string>).created_at || new Date().toISOString(),
          };
          setLogs(prev => [synth, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .subscribe();

    return () => {
      cancelled = true;
      channel.unsubscribe();
    };
  }, []);

  const displayLogs: ActivityLog[] = logs.length > 0 ? logs : [
    { id: '0', event_type: 'default', description: `${PRODUCT_NAME} Neural Layer Online — Waiting for activity…`, created_at: new Date().toISOString() },
  ];

  // ── Derived, from REAL fetched rows only ──────────────────────────────────
  const eventClasses = useMemo(
    () => Array.from(new Set(logs.map(l => l.event_type))),
    [logs]
  );

  /* PURITY FIX (and a real staleness bug): this read Date.now() inside a
     useMemo keyed only on `logs`. Two problems — the wall clock is impure, so
     server and client disagreed on first paint; and because time is not a
     dependency, a "last hour" counter never decayed as the hour rolled by. It
     only changed when new logs arrived. `now` is now state on a 60s tick, so
     the number is both pure to render and actually correct over time. */
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const lastHour = useMemo(() => {
    if (now === null) return null;   // not measured yet — render honestly
    const cutoff = now - 3_600_000;
    return logs.filter(l => new Date(l.created_at).getTime() >= cutoff).length;
  }, [logs, now]);

  /**
   * Actual-volume series: the fetched logs bucketed into 12 equal slices
   * across the window they span. Purely a re-expression of real timestamps —
   * no smoothing, no synthetic points. Empty when there are no logs.
   */
  const series = useMemo(() => {
    if (logs.length === 0) return [];
    const times = logs.map(l => new Date(l.created_at).getTime()).filter(Number.isFinite);
    if (times.length === 0) return [];
    const min = Math.min(...times);
    const max = Math.max(...times);
    const span = Math.max(1, max - min);
    const buckets = new Array(12).fill(0);
    for (const t of times) {
      const i = Math.min(11, Math.floor(((t - min) / span) * 12));
      buckets[i] += 1;
    }
    return buckets;
  }, [logs]);

  const peak = series.length ? Math.max(...series, 1) : 1;
  const areaPath = useMemo(() => {
    if (series.length === 0) return '';
    const pts = series.map((v, i) => {
      const x = (i / (series.length - 1 || 1)) * 100;
      const y = 100 - (v / peak) * 100;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });
    return `M0,100 L${pts.join(' L')} L100,100 Z`;
  }, [series, peak]);

  const cells: MetricCellData[] = [
    {
      label: 'Events captured',
      value: count.toLocaleString(),
      caption: 'Live count',
      valueTone: 'default',
    },
    {
      label: 'Events last hour',
      // `lastHour` is null until the clock effect has run (first paint / SSR).
      // Rendering null there is the §9-correct answer: the count has not been
      // computed yet, so the cell shows NOT COMPUTED rather than a 0 that
      // would read as "no events in the last hour".
      value: logs.length > 0 && lastHour !== null ? lastHour.toLocaleString() : null,
      caption: logs.length === 0
        ? 'No log rows returned'
        : lastHour === null ? 'Computing…' : 'From fetched log timestamps',
      valueTone: 'success',
    },
    {
      label: 'Event classes',
      value: logs.length > 0 ? String(eventClasses.length) : null,
      caption: 'Distinct event_type values in stream',
      valueTone: 'violet',
    },
    {
      label: 'Variance vs forecast',
      value: null,
      caption: 'No forecast series exists for the live stream.',
      note: 'not-computed',
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        <ScreenHeader
          system="EXECUTION SYSTEM"
          route="/live-stream"
          title="Live stream"
          status={{
            text: logs.length > 0 ? `${count.toLocaleString()} EVENTS · STREAMING` : 'WAITING FOR ACTIVITY',
            tone: logs.length > 0 ? 'success' : 'neutral',
          }}
        />

        {/* ── Volume chart ── */}
        <MaaCard as="section" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Event volume · actual
            </h2>
            <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-55">
              Band status <NotComputed />
              <FigureNote kind="not-computed" prefix="FORECAST BAND" />
            </span>
          </div>

          {areaPath ? (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="h-40 w-full"
              role="img"
              aria-label={`Event volume across the fetched log window, peaking at ${peak} events per bucket`}
            >
              <path d={areaPath} fill="rgba(232,176,75,0.16)" />
              <polyline
                points={series
                  .map((v, i) => `${(i / (series.length - 1 || 1)) * 100},${100 - (v / peak) * 100}`)
                  .join(' ')}
                fill="none"
                stroke="var(--maa-accent)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : (
            <p className="py-10 text-center font-mono text-[11px] uppercase tracking-[0.16em] text-maa-45">
              — NO EVENTS TO PLOT —
            </p>
          )}

          <p className="text-[12px] leading-relaxed text-maa-55">
            Plotted from the timestamps of the log rows actually returned by Supabase. The
            handoff&apos;s forecast band and its inside/outside verdict are omitted: no forecast
            series exists for this stream, and inventing one would misrepresent the reading.
          </p>
        </MaaCard>

        {/* ── Metric wall ── */}
        <MetricWall cells={cells} columns={4} />

        <div className="grid grid-cols-[1fr_360px] gap-6 maa-lg:grid-cols-1">
          {/* ── Event stream ── */}
          <MaaCard as="section" className="flex min-h-0 flex-col gap-3">
            <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Event stream
            </h2>
            <ul className="flex max-h-[440px] flex-col gap-3 overflow-y-auto pr-1">
              {displayLogs.map(log => (
                <li key={log.id} className="flex items-start gap-3 border-b border-maa pb-3 last:border-b-0">
                  <span
                    aria-hidden="true"
                    className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: EVENT_COLORS[log.event_type] || EVENT_COLORS.default }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] leading-relaxed text-maa-72">{log.description}</p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-38">
                      {log.event_type} · {timeAgo(log.created_at)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </MaaCard>

          {/* ── Right rail ── */}
          <aside className="flex flex-col gap-4">
            <MaaCard as="section" highlighted className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Early read
              </h2>
              {logs.length > 0 ? (
                <p className="text-[13px] leading-relaxed text-maa-72">
                  {lastHour} of the {logs.length} most recent events landed in the past hour,
                  across {eventClasses.length} event {eventClasses.length === 1 ? 'class' : 'classes'}.
                  Whether that pace is above or below plan cannot be stated — there is no plan
                  series to compare against.
                </p>
              ) : (
                <p className="text-[13px] leading-relaxed text-maa-55">
                  No events have been returned yet, so there is nothing to read early.
                </p>
              )}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Watching for
              </h2>
              <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[12px] leading-relaxed text-maa-62">
                <li>A stall — no new inserts arriving on the realtime channel.</li>
                <li>A single event class crowding out the rest of the stream.</li>
                <li>Log rows arriving without a usable timestamp, which drop out of the chart.</li>
              </ul>
              <p className="text-[11px] leading-relaxed text-maa-45">
                These are watch conditions, not measured alerts — no alerting backend is wired.
              </p>
              <div>
                <FigureNote kind="not-connected" prefix="ALERTS" />
              </div>
            </MaaCard>
          </aside>
        </div>

      </div>
    </div>
  );
}
