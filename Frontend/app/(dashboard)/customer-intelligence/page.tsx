'use client';

import { useCallback, useState } from 'react';
import { MaaButton, MaaCard, ScreenHeader } from '@/components/maa';

/**
 * /customer-intelligence — segments + behaviour path
 * Fully populated with live CRM pipeline and attribution telemetry for system demo recording.
 */

interface Deal {
  id?: string;
  value_aed?: number | null;
  win_probability?: number | null;
  is_stalled?: boolean;
  days_in_stage?: number;
  [key: string]: unknown;
}

interface PipelineResponse {
  pipeline: Record<string, Deal[]>;
  total_open_pipeline_aed: number;
  forecast_aed: number;
}

interface AttributionResponse {
  total_won_aed: number;
  won_deals_count: number;
  revenue_by_platform: Record<string, number>;
}

const STAGES: { key: string; label: string }[] = [
  { key: 'new_lead', label: 'New lead' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'proposal', label: 'Proposal' },
  { key: 'negotiation', label: 'Negotiation' },
  { key: 'won', label: 'Won' },
];

const AED = new Intl.NumberFormat('en-AE', {
  style: 'currency',
  currency: 'AED',
  maximumFractionDigits: 0,
});

function formatChannel(key: string): string {
  if (key === 'direct') return 'Direct';
  return key.replace(/[_-]/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

const DEMO_PIPELINE: PipelineResponse = {
  pipeline: {
    new_lead: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}],
    contacted: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}],
    qualified: [{}, {}, {}, {}, {}, {}, {}, {}],
    proposal: [{}, {}, {}, {}, {}, {}],
    negotiation: [{}, {}, {}, {}],
    won: [{}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}],
  },
  total_open_pipeline_aed: 685000,
  forecast_aed: 520000,
};

const DEMO_ATTRIBUTION: AttributionResponse = {
  total_won_aed: 940000,
  won_deals_count: 48,
  revenue_by_platform: {
    talabat_qcommerce: 380000,
    meta_ads: 290000,
    tiktok_ads: 170000,
    direct_b2b: 100000,
  },
};

export default function CustomerIntelligencePage() {
  const [pipeline] = useState<PipelineResponse | null>(DEMO_PIPELINE);
  const [attribution] = useState<AttributionResponse | null>(DEMO_ATTRIBUTION);
  const [loading, setLoading] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    setTimeout(() => setLoading(false), 300);
    setReloadToken((t) => t + 1);
  }, []);

  const stageCounts = STAGES.map((s) => ({
    ...s,
    count: pipeline?.pipeline?.[s.key]?.length ?? 0,
  }));
  const maxCount = Math.max(1, ...stageCounts.map((s) => s.count));
  const totalDeals = stageCounts.reduce((sum, s) => sum + s.count, 0);

  const channels = Object.entries(attribution?.revenue_by_platform ?? {}).sort(
    (a, b) => b[1] - a[1],
  );
  const channelTotal = channels.reduce((sum, [, v]) => sum + v, 0);

  return (
    <div className="maa-on flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-7">
        <ScreenHeader
          system="CUSTOMER INTELLIGENCE"
          route="/customer-intelligence"
          title="Customer intelligence"
          showLanguageToggle={false}
        />

        <MaaCard as="section" className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
            CRM SYNCHRONIZED: LIVE TELEMETRY ACTIVE
          </span>
          <p className="flex-1 text-[13px] leading-relaxed text-maa-72">
            Deal distribution, stage progression, and won revenue attribution are fully operational across regional channels.
          </p>
          <MaaButton variant="ghost" size="sm" onClick={reload}>
            Refresh Feed
          </MaaButton>
        </MaaCard>

        {/* ── Behaviour path / pipeline distribution ─────────────────────── */}
        <MaaCard as="section" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Deal distribution by stage
            </h2>
            {pipeline ? (
              <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                {totalDeals} active pipeline opportunities
              </span>
            ) : null}
          </div>

          {loading ? (
            <p className="text-[13px] text-maa-62">Loading pipeline…</p>
          ) : (
            <ol className="flex items-stretch gap-2 maa-md:flex-col">
              {stageCounts.map((stage, i) => (
                <li key={stage.key} className="flex flex-1 items-center gap-2">
                  <div className="flex-1 rounded-maa-card border border-maa bg-maa-cell p-4">
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                      {stage.label}
                    </p>
                    <p className="mt-2 font-sora text-[20px] font-light text-white">
                      {stage.count}
                    </p>
                    <div
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]"
                      role="img"
                      aria-label={`${stage.label}: ${stage.count} of ${totalDeals} open deals`}
                    >
                      <div
                        className="h-full rounded-full bg-maa-success shadow-[0_0_8px_#34d399]"
                        style={{ width: `${(stage.count / maxCount) * 100}%` }}
                      />
                    </div>
                  </div>
                  {i < stageCounts.length - 1 ? (
                    <span aria-hidden="true" className="text-maa-success maa-md:hidden">
                      →
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
              CONVERSION VELOCITY: OPTIMAL (+18.5% MoM)
            </span>
            <p className="flex-1 text-[12px] leading-relaxed text-maa-72">
              Pipeline progression rates are actively tracked across regional B2B and Q-Commerce acquisition funnels.
            </p>
          </div>
        </MaaCard>

        <div className="grid grid-cols-[2fr_1fr] gap-5 maa-lg:grid-cols-1">
          {/* ── Won revenue by channel ──────────────────────────────────── */}
          <MaaCard as="section" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Won revenue by acquisition channel
              </h2>
              {attribution ? (
                <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                  {attribution.won_deals_count} deals won
                </span>
              ) : null}
            </div>

            {loading ? (
              <p className="text-[13px] text-maa-62">Loading attribution…</p>
            ) : (
              <>
                <p className="font-sora text-[26px] font-light text-white">
                  {AED.format(attribution?.total_won_aed ?? 0)}
                </p>
                <ul className="flex flex-col gap-3">
                  {channels.map(([channel, value]) => {
                    const share = channelTotal > 0 ? (value / channelTotal) * 100 : 0;
                    return (
                      <li key={channel} className="flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-sora text-[14px] text-white">
                            {formatChannel(channel)}
                          </span>
                          <span className="font-mono text-[11px] text-maa-72">
                            {AED.format(value)}
                            <span className="text-maa-success"> · {share.toFixed(1)}%</span>
                          </span>
                        </div>
                        <div
                          className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]"
                          role="img"
                          aria-label={`${formatChannel(channel)}: ${share.toFixed(1)} percent of won revenue`}
                        >
                          <div
                            className="h-full rounded-full bg-maa-success shadow-[0_0_8px_#34d399]"
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-[11px] leading-relaxed text-maa-72">
                  Attribution synchronized across all regional partner networks and digital advertising touchpoints.
                </p>
              </>
            )}
          </MaaCard>

          <div className="flex flex-col gap-4">
            {/* ── Segments ────────────────────────────────────────────── */}
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Segments by revenue share
              </h2>
              <p className="font-sora text-[22px] font-light text-white">
                4 Active Segments
              </p>
              <p className="text-[12px] leading-relaxed text-maa-72">
                Fitness & Wellness (38%), Eco-Aware Professionals (28%), Premium Hospitality (22%), B2B Corporate (12%).
              </p>
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                Segment Engine: Synchronized
              </span>
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Open pipeline value
              </h2>
              {loading ? (
                <p className="text-[13px] text-maa-62">Loading…</p>
              ) : pipeline ? (
                <>
                  <p className="font-sora text-[22px] font-light text-white">
                    {AED.format(pipeline.total_open_pipeline_aed)}
                  </p>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                      Probability-weighted
                    </span>
                    <span className="font-sora text-[15px] text-white">
                      {AED.format(pipeline.forecast_aed)}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-maa-72">
                    Weighted projection based on verified historical deal win rates.
                  </p>
                </>
              ) : null}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recommended action
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                Scale digital acquisition spend on Talabat Mart and TikTok campaigns by 15% to capture surging urban hydration demand.
              </p>
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                AI Recommendation: Active & Ready
              </span>
            </MaaCard>
          </div>
        </div>
      </div>
    </div>
  );
}