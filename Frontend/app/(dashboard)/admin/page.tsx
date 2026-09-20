'use client';

import React from 'react';
import {
  ScreenHeader,
  MetricWall,
  MaaCard,
  FigureNote,
  NotComputed,
  type MetricCellData,
} from '@/components/maa';

// Truthfulness fix (2026-08-16): this page previously displayed fabricated
// system stats (Active Users: 1,284, API Calls: 84.2M, etc.) and a fabricated
// user table (Alpha_User_01, Dev_Root, ...) with zero backend wiring — these
// numbers were invented UI placeholders presented as live system state.
// No `/api/admin/*` metrics endpoint exists in the backend
// (checked Backend/main.py's full route table — confirmed absent), so this
// cannot be honestly wired without first defining and implementing that
// endpoint (a real backend/product decision, not something to invent here).
// Per the "no fabricated data disguised as live" rule, this now shows an
// explicit NOT CONNECTED state instead of fake numbers.
//
// UI migration note (2026-08-19): restyled onto the MAA design system and
// extended toward the /admin handoff (metric wall, model utilisation, health
// and residency notes). The extension is *structural only*. This screen still
// has no metrics backend, so every figure the handoff shows — model call
// counts, median latency, gate blocks, cache hit rate, token expiry dates —
// renders NotComputed with a disclosure chip. Do not fill these in with
// plausible values; wire `/api/admin/*` first, then replace the nulls.
const ADMIN_METRICS_CONNECTED = false;

/**
 * Model names are real: these are the model IDs this frontend actually sends
 * in its generation requests (grep `model:` across app/). The *call counts*
 * are not — nothing meters them client-side and no admin endpoint reports
 * them — so each row renders an empty utilisation track and NotComputed.
 */
// MODEL LIST CORRECTED (2026-09-20) — from live probes, not from memory.
// Three of the four ids here were dead:
//   meta/llama-3.1-70b-instruct  410 Gone
//   deepseek-ai/deepseek-v3.2    404 — never existed
//   openai/gpt-oss-120b          410 Gone on NVIDIA (alive on Groq)
// An admin screen listing retired models as the active roster is worse than
// showing nothing: it is a confident answer that is wrong.
//
// This stays a hardcoded list only because no admin endpoint reports the live
// roster yet. GET /api/providers/probe does report it, per provider, measured.
// Wiring this list to that endpoint is the real fix.
const MODELS = [
  'nvidia/nemotron-3-super-120b-a12b',
  'mistralai/mistral-nemotron',
  'z-ai/glm-5.3',
  'groq: openai/gpt-oss-20b (backup)',
];

const CELLS: MetricCellData[] = [
  { label: 'Model calls · 24h', value: null, caption: 'No admin metrics endpoint', note: 'not-connected' },
  { label: 'Median latency', value: null, caption: 'No admin metrics endpoint', note: 'not-connected' },
  { label: 'Gate blocks', value: null, caption: 'No admin metrics endpoint', note: 'not-connected' },
  { label: 'Cache hit rate', value: null, caption: 'Never computed — no cache instrumentation', note: 'not-computed' },
];

export default function AdminPanel() {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        <ScreenHeader
          system="CONTROL LAYER"
          route="/admin"
          title="Admin nexus"
          status={
            ADMIN_METRICS_CONNECTED
              ? { text: 'METRICS LIVE', tone: 'success' }
              : { text: 'NOT CONNECTED', tone: 'warning' }
          }
        />

        {!ADMIN_METRICS_CONNECTED && (
          <p
            role="status"
            className="rounded-maa-control border border-maa-accent bg-[rgba(232,176,75,0.08)] px-4 py-3 text-[12px] leading-relaxed text-maa-accent-label"
          >
            NOT CONNECTED · No admin metrics backend exists yet. Every figure on this screen is
            shown as not computed until an authenticated `/api/admin/*` endpoint is implemented
            and wired.
          </p>
        )}

        <MetricWall cells={CELLS} columns={4} />

        <div className="grid grid-cols-[1fr_360px] gap-6 maa-lg:grid-cols-1">
          {/* ── Model utilisation ── */}
          <MaaCard as="section" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Model utilisation
              </h2>
              <FigureNote kind="not-computed" prefix="CALL COUNTS" />
            </div>

            <ul className="flex flex-col gap-3.5">
              {MODELS.map(model => (
                <li key={model} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-mono text-[11px] text-maa-72">{model}</span>
                    <span className="font-mono text-[11px] text-maa-45">
                      <NotComputed /> calls
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]"
                    aria-hidden="true"
                  />
                </li>
              ))}
            </ul>

            <p className="text-[12px] leading-relaxed text-maa-55">
              These are the model IDs the application actually requests. Utilisation tracks are
              intentionally empty: no metering exists on either side of the call, so any bar
              length drawn here would be decoration presented as measurement.
            </p>
          </MaaCard>

          {/* ── Right rail ── */}
          <aside className="flex flex-col gap-4">
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Integration health
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                The handoff surfaces a token-expiry warning here. The app has no integration
                health or credential-expiry endpoint, so no connector state — healthy, degraded
                or expiring — can be reported.
              </p>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-maa-45">
                Tokens expiring: <NotComputed />
              </p>
              <div>
                <FigureNote kind="not-connected" prefix="INTEGRATION HEALTH" />
              </div>
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Data residency
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                Workspace data is isolated per brand workspace, and the platform is operated for
                the UAE region. This is a stated deployment posture, not a value read back from
                infrastructure at runtime.
              </p>
              <div>
                <FigureNote kind="not-connected" prefix="REGION READBACK" />
              </div>
            </MaaCard>
          </aside>
        </div>

        {/* ── User entitlements ── */}
        <MaaCard as="section" className="flex flex-col gap-3">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            User entitlements
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <caption className="sr-only">User entitlements — not connected to a backend</caption>
              <thead>
                <tr className="border-b border-maa">
                  {['Identity', 'Access level', 'Join date', 'API status'].map(h => (
                    <th
                      key={h}
                      scope="col"
                      className="px-3 py-2.5 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-8 text-center font-mono text-[11px] uppercase tracking-[0.16em] text-maa-45"
                  >
                    NOT CONNECTED · No user entitlements backend exists yet
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </MaaCard>

      </div>
    </div>
  );
}
