'use client';

/**
 * /admin — operator view.
 *
 * WIRED 2026-10-02 to GET /api/admin/{metrics,users,errors,orphans}. Until then
 * this screen had no backend and rendered every figure as "not available".
 *
 * Truthfulness rules that still hold:
 *  - a field the backend returns as null is shown as not available, with the
 *    name of the source that was unavailable; it is never replaced by 0;
 *  - the screen is for operators (MAA_ADMIN_EMAILS). The backend answers 404
 *    to anyone else, and this page says so rather than showing empty tables.
 */
import React, { useEffect, useState } from 'react';
import {
  ScreenHeader,
  MetricWall,
  MaaCard,
  FigureNote,
  NotComputed,
  type MetricCellData,
} from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';
import ReviewQueue from '@/components/admin/ReviewQueue';
import BuildWorkspace from '@/components/admin/BuildWorkspace';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

interface Metrics {
  model_calls: number | null;
  atu_used: number | null;
  active_users: number | null;
  calls_by_feature: Record<string, number> | null;
  median_latency_ms: number | null;
  governed_calls: number | null;
  gate_blocks: number | null;
  calls_by_model: Record<string, number> | null;
  errors: number | null;
  critical_errors: number | null;
  unresolved_payments: number | null;
  accounts: number | null;
  accounts_by_plan: Record<string, number> | null;
  governance_mode: string;
}
interface AdminUser {
  user_id: string;
  email: string | null;
  plan: string;
  joined_at: string | null;
  atu_30d: number | null;
}
interface AdminError {
  created_at: string;
  correlation_id: string | null;
  kind: string;
  severity: string;
  message: string | null;
  path: string | null;
}
interface Orphan {
  event_id: string;
  event_type: string | null;
  reason: string | null;
  customer_email: string | null;
  created_at: string;
}

type Load = 'loading' | 'ready' | 'forbidden' | 'error';

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? null : n.toLocaleString());
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '—');

async function getJson<T>(path: string): Promise<{ status: number; body: T | null }> {
  const res = await authedFetch(`${BACKEND}${path}`, { cache: 'no-store' });
  return { status: res.status, body: res.ok ? ((await res.json()) as T) : null };
}

export default function AdminPanel() {
  const [load, setLoad] = useState<Load>('loading');
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [errors, setErrors] = useState<AdminError[]>([]);
  const [orphans, setOrphans] = useState<Orphan[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const m = await getJson<Metrics>('/api/admin/metrics');
        if (cancelled) return;
        if (m.status === 404 || m.status === 401) {
          setLoad('forbidden');
          return;
        }
        if (!m.body) {
          setLoad('error');
          return;
        }
        setMetrics(m.body);
        const [u, e, o] = await Promise.all([
          getJson<{ users: AdminUser[] }>('/api/admin/users'),
          getJson<{ errors: AdminError[] }>('/api/admin/errors?limit=25'),
          getJson<{ orphans: Orphan[] }>('/api/admin/orphans'),
        ]);
        if (cancelled) return;
        setUsers(u.body?.users ?? []);
        setErrors(e.body?.errors ?? []);
        setOrphans(o.body?.orphans ?? []);
        setLoad('ready');
      } catch {
        if (!cancelled) setLoad('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const cell = (label: string, value: number | null | undefined, caption: string, tone?: MetricCellData['valueTone']): MetricCellData => ({
    label,
    value: fmt(value),
    caption: value === null || value === undefined ? 'Source unavailable' : caption,
    valueTone: tone,
    note: value === null || value === undefined ? 'not-computed' : undefined,
  });

  const cells: MetricCellData[] = [
    cell('Model calls · 24h', metrics?.model_calls, `${fmt(metrics?.atu_used) ?? '—'} ATU`),
    cell('Active accounts · 24h', metrics?.active_users, `of ${fmt(metrics?.accounts) ?? '—'} total`),
    cell('Median latency', metrics?.median_latency_ms, 'ms, governed calls'),
    cell('Gate blocks · 24h', metrics?.gate_blocks, `mode: ${metrics?.governance_mode ?? '—'}`),
    cell('Errors · 24h', metrics?.errors, `${fmt(metrics?.critical_errors) ?? '—'} critical`, metrics?.critical_errors ? 'warning' : 'default'),
    cell('Unattributed payments', metrics?.unresolved_payments, 'need manual resolution', metrics?.unresolved_payments ? 'warning' : 'success'),
  ];

  const models = Object.entries(metrics?.calls_by_model ?? {}).sort((a, b) => b[1] - a[1]);
  const maxCalls = models.length ? models[0][1] : 0;
  const plans = Object.entries(metrics?.accounts_by_plan ?? {});

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
        <ScreenHeader
          system="CONTROL LAYER"
          route="/admin"
          title="Admin nexus"
          status={
            load === 'ready'
              ? { text: 'METRICS LIVE · LAST 24H', tone: 'success' }
              : load === 'loading'
                ? { text: 'LOADING', tone: 'warning' }
                : { text: load === 'forbidden' ? 'OPERATORS ONLY' : 'NOT AVAILABLE', tone: 'warning' }
          }
        />

        {load === 'forbidden' ? (
          <p role="status" className="rounded-maa-control border border-maa-accent bg-[rgba(232,176,75,0.08)] px-4 py-3 text-[12px] leading-relaxed text-maa-accent-label">
            This screen is available to platform operators only.
          </p>
        ) : null}
        {load === 'error' ? (
          <p role="alert" className="rounded-maa-control border border-maa-accent bg-[rgba(232,176,75,0.08)] px-4 py-3 text-[12px] leading-relaxed text-maa-accent-label">
            The admin metrics could not be loaded. Nothing below is shown rather than showing stale or estimated figures.
          </p>
        ) : null}

        {/* T03: accounts waiting for approval come first: they are the founder's queue. */}
        {load === 'ready' ? <ReviewQueue /> : null}

        {load === 'ready' || load === 'loading' ? <MetricWall cells={cells} columns={3} /> : null}

        {load === 'ready' ? (
          <>
            <div className="grid grid-cols-[1fr_360px] gap-6 maa-lg:grid-cols-1">
              <MaaCard as="section" className="flex flex-col gap-4">
                <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  Model utilisation · governed calls, 24h
                </h2>
                {models.length ? (
                  <ul className="flex flex-col gap-3.5">
                    {models.map(([model, calls]) => (
                      <li key={model} className="flex flex-col gap-1.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="font-mono text-[11px] text-maa-72">{model}</span>
                          <span className="font-mono text-[11px] text-maa-45">{calls.toLocaleString()} calls</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]" aria-hidden="true">
                          <div className="h-full rounded-full bg-[var(--maa-accent)]" style={{ width: `${maxCalls ? (calls / maxCalls) * 100 : 0}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12px] leading-relaxed text-maa-55">
                    <NotComputed /> — no governed model calls were traced in the last 24 hours
                    {metrics?.calls_by_model === null ? ', or the trace table is unavailable' : ''}.
                  </p>
                )}
              </MaaCard>

              <aside className="flex flex-col gap-4">
                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Accounts by plan</h2>
                  {plans.length ? (
                    <ul className="flex flex-col gap-1.5">
                      {plans.map(([plan, n]) => (
                        <li key={plan} className="flex items-baseline justify-between text-[12px] text-maa-72">
                          <span className="capitalize">{plan.replace('_', ' ')}</span>
                          <span className="font-mono text-maa-55">{n.toLocaleString()}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[12px] text-maa-55"><NotComputed /></p>
                  )}
                </MaaCard>

                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Payments needing attention</h2>
                  {orphans.length ? (
                    <ul className="flex flex-col gap-2">
                      {orphans.map((o) => (
                        <li key={o.event_id} className="text-[12px] leading-relaxed text-maa-72">
                          <span className="font-mono text-maa-accent-label">{day(o.created_at)}</span>{' '}
                          {o.customer_email ?? 'unknown customer'} · {o.reason}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[12px] leading-relaxed text-maa-55">Every received payment is attributed to an account.</p>
                  )}
                </MaaCard>

                <MaaCard as="section" className="flex flex-col gap-2.5">
                  <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Data residency</h2>
                  <p className="text-[12px] leading-relaxed text-maa-72">
                    Stated deployment posture, not a value read back from infrastructure at runtime.
                  </p>
                  <div><FigureNote kind="not-connected" prefix="REGION READBACK" /></div>
                </MaaCard>
              </aside>
            </div>

            <MaaCard as="section" className="flex flex-col gap-3">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Accounts</h2>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">Accounts with plan and 30-day usage</caption>
                  <thead>
                    <tr className="border-b border-maa">
                      {['Email', 'Plan', 'Joined', 'ATU · 30 days', 'Workspace'].map((h) => (
                        <th key={h} scope="col" className="px-3 py-2.5 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {users.length ? users.map((u) => (
                      <tr key={u.user_id} className="border-b border-maa">
                        <td className="px-3 py-2.5 text-[12px] text-maa-72">{u.email ?? '—'}</td>
                        <td className="px-3 py-2.5 text-[12px] capitalize text-maa-72">{u.plan.replace('_', ' ')}</td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-maa-55">{day(u.joined_at)}</td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-maa-55">{u.atu_30d === null ? '—' : u.atu_30d.toLocaleString()}</td>
                        <td className="px-3 py-2.5 align-top"><BuildWorkspace userId={u.user_id} /></td>
                      </tr>
                    )) : (
                      <tr><td colSpan={5} className="px-3 py-8 text-center font-mono text-[11px] uppercase tracking-[0.16em] text-maa-45">No accounts returned</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-3">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Recent errors</h2>
              {errors.length ? (
                <ul className="flex flex-col gap-2">
                  {errors.map((e, i) => (
                    <li key={`${e.correlation_id ?? i}`} className="text-[12px] leading-relaxed text-maa-72">
                      <span className="font-mono text-maa-45">{e.created_at.slice(0, 16).replace('T', ' ')}</span>{' '}
                      <span className={e.severity === 'critical' ? 'text-maa-warning' : 'text-maa-accent-label'}>{e.kind}</span>{' '}
                      {e.message} <span className="font-mono text-maa-38">{e.correlation_id ? `· ref ${e.correlation_id}` : ''}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] leading-relaxed text-maa-55">No errors recorded.</p>
              )}
            </MaaCard>
          </>
        ) : null}
      </div>
    </div>
  );
}
