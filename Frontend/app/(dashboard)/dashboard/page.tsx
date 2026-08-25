'use client';

import React, { useState, useEffect } from 'react';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

interface KPIData {
  revenue?: { value: number; delta: number };
  active_campaigns?: { value: number; delta: number };
  new_leads?: { value: number; delta: number };
  roi?: { value: number; delta: number };
  [key: string]: { value: number; delta: number } | undefined;
}

interface LiveCampaign {
  id: string;
  name: string;
  status: string;
  note?: string;
}

function formatCurrency(val: number): string {
  return `AED ${(val).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function fmtDelta(delta: number, suffix = '%'): string {
  return `${delta > 0 ? '+' : ''}${delta}${suffix}`;
}

const mono: React.CSSProperties = { fontFamily: "'IBM Plex Mono', monospace" };
const sora: React.CSSProperties = { fontFamily: 'Sora, sans-serif' };

export default function Dashboard() {
  const [kpi, setKpi] = useState<KPIData | null>(null);
  const [kpiLoading, setKpiLoading] = useState(true);
  const [kpiError, setKpiError] = useState(false);

  const [liveCampaigns, setLiveCampaigns] = useState<LiveCampaign[] | null>(null);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveError, setLiveError] = useState(false);

  useEffect(() => {
    authedFetch(`${BACKEND_URL}/api/analytics/kpis`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => setKpi(data))
      .catch(() => setKpiError(true))
      .finally(() => setKpiLoading(false));

    authedFetch(`${BACKEND_URL}/api/campaign/live`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => setLiveCampaigns(Array.isArray(data) ? data : data?.campaigns ?? []))
      .catch(() => setLiveError(true))
      .finally(() => setLiveLoading(false));
  }, []);

  const tiles = [
    {
      label: 'Revenue · 30d',
      value: kpi?.revenue ? formatCurrency(kpi.revenue.value) : null,
      delta: kpi?.revenue ? fmtDelta(kpi.revenue.delta) + ' VS FORECAST' : null,
      deltaColor: '#7ce0a0',
      valueColor: '#fff',
    },
    {
      label: 'Active campaigns',
      value: kpi?.active_campaigns ? String(kpi.active_campaigns.value) : null,
      delta: kpi?.active_campaigns ? fmtDelta(kpi.active_campaigns.delta, '') + ' WoW' : null,
      deltaColor: '#7ce0a0',
      valueColor: '#fff',
    },
    {
      label: 'New leads',
      value: kpi?.new_leads ? kpi.new_leads.value.toLocaleString() : null,
      delta: kpi?.new_leads ? fmtDelta(kpi.new_leads.delta) : null,
      deltaColor: '#7ce0a0',
      valueColor: '#fff',
    },
    {
      label: 'System ROI',
      value: kpi?.roi ? `${kpi.roi.value}×` : null,
      delta: kpi?.roi ? fmtDelta(kpi.roi.delta, '×') : null,
      deltaColor: '#7ce0a0',
      valueColor: '#e8b04b',
    },
  ];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '248px 1fr', minHeight: 960, background: 'var(--maa-bg)', color: '#fff' }}>
      <div />
      <div style={{ padding: '0 32px 56px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '20px 0',
            borderBottom: '1px solid rgba(255,255,255,.07)',
          }}
        >
          <div>
            <div style={{ ...mono, fontSize: 10, fontWeight: 500, letterSpacing: '.18em', color: 'rgba(255,255,255,.4)' }}>
              COMMAND HUB · /dashboard
            </div>
            <h1 style={{ ...sora, margin: 0, marginTop: 7, fontSize: 22, fontWeight: 400, letterSpacing: '-.02em' }}>Executive dashboard</h1>
          </div>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 14px',
              border: `1px solid ${kpiError || liveError ? 'rgba(255,255,255,.16)' : 'rgba(124,224,160,.3)'}`,
              borderRadius: 8,
              ...mono,
              fontSize: 10.5,
              fontWeight: 500,
              color: kpiError || liveError ? 'rgba(255,255,255,.5)' : '#7ce0a0',
              whiteSpace: 'nowrap',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: kpiError || liveError ? 'rgba(255,255,255,.4)' : '#7ce0a0',
              }}
            />
            {/* HONESTY FIX: this was `kpiError && liveError`, so the pill still
                 claimed LIVE · CONNECTED while one of the two feeds was down —
                 e.g. KPIs failing but campaigns succeeding still showed a green
                 "connected". A status pill must never overstate the connection:
                 any failed feed downgrades it. */}
              {kpiError && liveError
                ? 'BACKEND UNREACHABLE'
                : kpiError || liveError
                  ? 'PARTIAL · SOME FEEDS UNAVAILABLE'
                  : 'LIVE · CONNECTED'}
          </span>
        </div>

        {/* KPI tiles — real data from /api/analytics/kpis, never fabricated */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4,1fr)',
            gap: 1,
            marginTop: 26,
            background: 'rgba(255,255,255,.07)',
            border: '1px solid rgba(255,255,255,.07)',
            borderRadius: 14,
            overflow: 'hidden',
          }}
        >
          {tiles.map((t, i) => (
            <div key={i} style={{ padding: 22, background: 'var(--maa-bg-cell)' }}>
              <div style={{ ...sora, fontSize: 11.5, fontWeight: 300, color: 'rgba(255,255,255,.5)' }}>{t.label}</div>
              <div style={{ ...mono, marginTop: 10, fontSize: 26, fontWeight: 400, color: t.valueColor }}>
                {kpiLoading ? '…' : t.value ?? (kpiError ? 'UNAVAILABLE' : '—')}
              </div>
              <div style={{ ...mono, marginTop: 7, fontSize: 10, fontWeight: 400, color: t.delta ? t.deltaColor : 'rgba(255,255,255,.35)' }}>
                {t.delta ?? (kpiLoading ? '' : 'NOT REPORTED')}
              </div>
            </div>
          ))}
        </div>

        {/* Live operations — real /api/campaign/live feed, honest empty/unavailable state */}
        <div
          style={{
            marginTop: 16,
            padding: 24,
            border: '1px solid rgba(255,255,255,.09)',
            borderRadius: 16,
            background: 'rgba(255,255,255,.022)',
          }}
        >
          <div style={{ ...mono, fontSize: 10.5, fontWeight: 500, letterSpacing: '.16em', color: 'rgba(255,255,255,.5)' }}>
            LIVE CAMPAIGN ACTIVITY
          </div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {liveLoading && <div style={{ ...sora, fontSize: 13, color: 'rgba(255,255,255,.4)' }}>Loading…</div>}
            {!liveLoading && liveError && (
              <div style={{ ...sora, fontSize: 13, color: 'rgba(255,255,255,.4)' }}>
                NOT CONNECTED · backend feed unavailable
              </div>
            )}
            {!liveLoading && !liveError && (liveCampaigns?.length ?? 0) === 0 && (
              <div style={{ ...sora, fontSize: 13, color: 'rgba(255,255,255,.4)' }}>No live campaigns reported.</div>
            )}
            {!liveLoading &&
              !liveError &&
              liveCampaigns?.map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 16px',
                    background: 'rgba(255,255,255,.03)',
                    border: '1px solid rgba(255,255,255,.08)',
                    borderRadius: 10,
                  }}
                >
                  <div>
                    <div style={{ ...sora, fontSize: 13, fontWeight: 500 }}>{c.name}</div>
                    {c.note && <div style={{ ...sora, marginTop: 4, fontSize: 11.5, color: 'rgba(255,255,255,.45)' }}>{c.note}</div>}
                  </div>
                  <span style={{ ...mono, fontSize: 10, color: '#7ce0a0' }}>{c.status?.toUpperCase()}</span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
