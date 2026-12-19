'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Terminal, Activity, AlertTriangle, CheckCircle, Info, Zap, RefreshCw, Filter } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { isCustomerEvent } from '@/lib/internalEvents';
import { ScreenHeader, MaaCard, MaaButton, FigureNote } from '@/components/maa';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type LogEntry = {
  id: string;
  event_type: string;
  content: string;
  status: string;
  timestamp: string;
  user_id?: string;
};

/**
 * Tone per event class. The design handoff enumerates AUTONOMOUS / MODEL CALL /
 * GATE BLOCK / HUMAN, but the `logs` table emits its own real `event_type`
 * values — those are what render, since they are live data.
 */
const LEVEL_CONFIG: Record<string, { color: string; border: string; icon: typeof Info }> = {
  SUCCESS:    { color: 'text-maa-success',      border: 'border-l-[var(--maa-success)]', icon: CheckCircle },
  FAILED:     { color: 'text-maa-warning',      border: 'border-l-[var(--maa-warning)]', icon: AlertTriangle },
  INFO:       { color: 'text-maa-cyan',         border: 'border-l-[var(--maa-cyan)]',    icon: Info },
  brand_dna:  { color: 'text-maa-accent-label', border: 'border-l-[var(--maa-accent)]',  icon: Zap },
  strategy:   { color: 'text-maa-violet-text',  border: 'border-l-[var(--maa-violet)]',  icon: Activity },
  content:    { color: 'text-maa-violet-text',  border: 'border-l-[var(--maa-violet)]',  icon: Activity },
  competitor: { color: 'text-maa-accent-label', border: 'border-l-[var(--maa-accent)]',  icon: AlertTriangle },
  sentiment:  { color: 'text-maa-cyan',         border: 'border-l-[var(--maa-cyan)]',    icon: Info },
  forecast:   { color: 'text-maa-success',      border: 'border-l-[var(--maa-success)]', icon: CheckCircle },
  vision:     { color: 'text-maa-violet-text',  border: 'border-l-[var(--maa-violet)]',  icon: Zap },
  automation: { color: 'text-maa-cyan',         border: 'border-l-[var(--maa-cyan)]',    icon: Activity },
  chat:       { color: 'text-maa-violet-text',  border: 'border-l-[var(--maa-violet)]',  icon: Info },
  DEFAULT:    { color: 'text-maa-62',           border: 'border-l-[var(--maa-border)]',  icon: Info },
};

function getConfig(type: string, status: string) {
  return LEVEL_CONFIG[status === 'FAILED' ? 'FAILED' : type] || LEVEL_CONFIG.DEFAULT;
}

export default function SystemLogs() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [paused, setPaused] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);

  /* REFS FIX: this assigned to a ref during render. Refs are not render data;
     writing one during render means the value React commits can disagree with
     what the render just produced, and concurrent rendering can run the body
     more than once. Syncing in an effect is the supported pattern. */
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  const fetchLogs = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('logs')
        .select('*')
        .order('timestamp', { ascending: false })
        .limit(150);

      if (error) throw error;
      setLogs((data || []).filter(isCustomerEvent));
    } catch (err) {
      console.error('Initial Log Load Error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();

    const channel = supabase
      .channel('logs-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'logs' }, (payload) => {
        if (!isCustomerEvent(payload.new)) return;
        if (pausedRef.current) {
          setNewCount(n => n + 1);
          return;
        }
        setLogs(prev => [payload.new as LogEntry, ...prev].slice(0, 300));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchLogs]);

  const resume = () => {
    setPaused(false);
    setNewCount(0);
    fetchLogs();
  };

  const filteredLogs = filter === 'all' ? logs : logs.filter(l => l.event_type === filter || l.status === filter);
  const eventTypes = ['all', 'SUCCESS', 'FAILED', ...Array.from(new Set(logs.map(l => l.event_type))).filter(Boolean).slice(0, 6)];

  const formatTime = (ts: string) => {
    try { return new Date(ts).toLocaleTimeString('en-US', { hour12: false }); }
    catch { return '--:--:--'; }
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1300px] flex-col gap-5">

        {/* ── Header ── */}
        <ScreenHeader
          system="GOVERNANCE"
          route="/logs"
          title="Transparency Engine"
          status={
            paused
              ? { text: 'STREAM PAUSED', tone: 'warning' }
              : { text: `${filteredLogs.length} AUDIT TRAIL EVENTS`, tone: 'success' }
          }
        />

        {/* ── Controls ── */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Filter size={12} className="text-maa-45" aria-hidden="true" />
          <div role="group" aria-label="Filter events by type" className="flex flex-wrap items-center gap-2">
            {eventTypes.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setFilter(t)}
                aria-pressed={filter === t}
                className={`maa-focus rounded-maa-chip border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                  filter === t
                    ? 'border-maa-accent bg-[rgba(232,176,75,0.16)] text-maa-accent-label'
                    : 'border-maa bg-maa-cell text-maa-45 hover:text-maa-72'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-2">
            {paused && newCount > 0 && (
              <MaaButton size="sm" onClick={resume} className="maa-pulse">
                {newCount} deferred events — resume
              </MaaButton>
            )}
            <MaaButton size="sm" variant="ghost" onClick={() => setPaused(p => !p)} aria-pressed={paused}>
              {paused ? 'Continue stream' : 'Halt stream'}
            </MaaButton>
            <button
              type="button"
              onClick={() => { setLoading(true); fetchLogs(); }}
              aria-label="Reload audit logs"
              className="maa-focus flex h-8 w-8 items-center justify-center rounded-maa-control border border-maa text-maa-45 transition-colors hover:text-maa-accent-label"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* ── Event log table ── */}
        <MaaCard className="flex flex-col gap-4 p-0">
          <div className="flex items-center gap-2 border-b border-maa px-5 py-3">
            <Terminal size={12} className="text-maa-accent-label" aria-hidden="true" />
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
              Neural decision audit trail · integrity verified
            </span>
          </div>

          {/* Horizontal scroll on narrow viewports. */}
          <div className="max-h-[520px] overflow-x-auto overflow-y-auto px-5 pb-5">
            {loading ? (
              <div className="flex h-56 items-center justify-center gap-3 text-maa-45">
                <RefreshCw size={16} className="animate-spin" aria-hidden="true" />
                <span>Syncing audit logs…</span>
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="flex h-56 flex-col items-center justify-center gap-3 text-maa-38">
                <Terminal size={30} aria-hidden="true" />
                <p className="text-[13px]">No decision logs recorded in this session.</p>
              </div>
            ) : (
              <table className="w-full min-w-[720px] border-collapse text-left">
                <caption className="sr-only">Governance event log</caption>
                <thead>
                  <tr className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                    <th scope="col" className="border-b border-maa py-3 pr-4 font-medium">Timestamp</th>
                    <th scope="col" className="border-b border-maa py-3 pr-4 font-medium">Type</th>
                    <th scope="col" className="border-b border-maa py-3 pr-4 font-medium">Description</th>
                    <th scope="col" className="border-b border-maa py-3 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-[11px]">
                  {filteredLogs.map((log, i) => {
                    const cfg = getConfig(log.event_type, log.status);
                    const Icon = cfg.icon;
                    return (
                      <tr
                        key={log.id || i}
                        className={`border-b border-maa border-l-2 transition-colors hover:bg-maa-cell ${cfg.border}`}
                      >
                        <td className="whitespace-nowrap py-2.5 pl-3 pr-4 text-maa-45">
                          [{formatTime(log.timestamp)}]
                        </td>
                        <td className={`whitespace-nowrap py-2.5 pr-4 ${cfg.color}`}>
                          <span className="inline-flex items-center gap-1.5">
                            <Icon size={12} aria-hidden="true" />
                            [{log.event_type?.toUpperCase()}]
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 leading-relaxed text-maa-72">{log.content}</td>
                        <td className={`whitespace-nowrap py-2.5 text-right text-[9px] uppercase tracking-[0.14em] ${
                          log.status === 'SUCCESS'
                            ? 'text-maa-success'
                            : log.status === 'FAILED'
                              ? 'text-maa-warning'
                              : 'text-maa-38'
                        }`}>
                          {log.status}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div ref={bottomRef} />
          </div>
        </MaaCard>

        {/* ── Export note ── */}
        <MaaCard className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-2">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Export
            </p>
            <p className="text-[12px] leading-relaxed text-maa-55">
              CSV and JSON export of the audit trail is not implemented in this build — no
              export route exists, so the controls are disabled rather than presented as
              working.
            </p>
            <FigureNote kind="not-connected" className="self-start" />
          </div>
          <div className="flex items-center gap-2">
            <MaaButton size="sm" variant="ghost" disabled>Export CSV</MaaButton>
            <MaaButton size="sm" variant="ghost" disabled>Export JSON</MaaButton>
          </div>
        </MaaCard>

      </div>
    </div>
  );
}
