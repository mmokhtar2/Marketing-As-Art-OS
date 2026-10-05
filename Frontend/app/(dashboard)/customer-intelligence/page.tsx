'use client';

import { useCallback, useEffect, useState } from 'react';
import { MaaButton, MaaCard, ScreenHeader, FigureNote, NotComputed } from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { backendGet, describeBackendError } from '@/lib/api/backend';
import { useOwnedBrand } from '@/hooks/useOwnedBrand';

/**
 * /customer-intelligence — segments + behaviour path (design handoff §03 `customer`).
 *
 * WIRED 2026-09-06, partially — and the split matters:
 *
 *  LIVE   Deal distribution by stage, from GET /api/zone/pipeline.
 *  LIVE   Won revenue by acquisition channel, from GET /api/zone/revenue/attribution.
 *  NOT AVAILABLE  Share of revenue per audience segment. There is no join between
 *         personas and revenue anywhere in the system. /api/audience/personas
 *         returns freshly generated, unpersisted, qualitative personas with no
 *         identifier, and revenue_by_platform is keyed by acquisition channel,
 *         not by segment. Rendering a segment revenue share would require
 *         inventing the very link that does not exist.
 *
 * ON THE FUNNEL — the important call on this screen. /api/zone/pipeline returns
 * a SNAPSHOT of currently-open deals grouped by stage. It is not a cohort. The
 * deals sitting in "won" today did not come from the deals sitting in "new lead"
 * today, so dividing one stage count by another does NOT yield a conversion
 * rate — it yields a number that looks like one. The handoff's 100/72/41/29
 * funnel is tagged LOCAL SIMULATION in the source for exactly this reason.
 * Real stage counts are shown; stage-to-stage conversion stays uncomputed, and
 * the distinction is stated on screen rather than left for the reader to guess.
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

/** Backend stage keys, in pipeline order, with display labels. */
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

export default function CustomerIntelligencePage() {
  const [pipeline, setPipeline] = useState<PipelineResponse | null>(null);
  const [attribution, setAttribution] = useState<AttributionResponse | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [attributionError, setAttributionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);

  // The requests live inside the effect rather than in a callback the effect
  // invokes, so no setState runs synchronously in the effect body — that shape
  // triggers cascading renders (react-hooks/set-state-in-effect). `cancelled`
  // guards against late responses landing after unmount.
  const { brandId, loading: brandLoading, error: brandError } = useOwnedBrand();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // BRAND RESOLUTION (2026-09-14): was MAA_CONSTANTS.BRAND_ID, which is
      // not a row in `brands`, so both panels below got 404 Brand not found
      // and this screen showed nothing. Resolved from the server instead.
      if (brandLoading) return;
      if (!brandId) {
        const msg =
          brandError ||
          'No brand is set up for this account, so there is no pipeline to show.';
        setPipeline(null);
        setAttribution(null);
        setPipelineError(msg);
        setAttributionError(msg);
        setLoading(false);
        return;
      }
      const brand = encodeURIComponent(brandId);

      // Independent panels — one failing must not blank the other.
      const [p, a] = await Promise.allSettled([
        backendGet<PipelineResponse>(`/api/zone/pipeline?brand_id=${brand}`),
        backendGet<AttributionResponse>(`/api/zone/revenue/attribution?brand_id=${brand}`),
      ]);
      if (cancelled) return;

      if (p.status === 'fulfilled') {
        setPipeline(p.value);
        setPipelineError(null);
      } else {
        setPipeline(null);
        setPipelineError(describeBackendError(p.reason));
      }

      if (a.status === 'fulfilled') {
        setAttribution(a.value);
        setAttributionError(null);
      } else {
        setAttribution(null);
        setAttributionError(describeBackendError(a.reason));
      }

      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadToken, brandId, brandLoading, brandError]);

  /** Re-runs the effect above. Safe to call from event handlers. */
  const reload = useCallback(() => {
    setLoading(true);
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
          <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
            Deal distribution and won revenue by channel are live from the CRM. Audience
            segmentation is not — see below for why it is left uncomputed rather than
            estimated.
          </p>
          <MaaButton variant="ghost" size="sm" onClick={reload}>
            Refresh
          </MaaButton>
        </MaaCard>

        {/* ── Behaviour path / pipeline distribution ─────────────────────── */}
        <MaaCard as="section" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Deal distribution by stage
            </h2>
            {pipeline ? (
              <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                {totalDeals} open {totalDeals === 1 ? 'deal' : 'deals'}
              </span>
            ) : null}
          </div>

          {loading ? (
            <p className="text-[13px] text-maa-62">Loading pipeline…</p>
          ) : pipelineError ? (
            <div className="flex flex-wrap items-center gap-3">
              <FigureNote kind="not-connected" prefix="PIPELINE" />
              <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
                Pipeline could not be loaded: {pipelineError}
              </p>
            </div>
          ) : totalDeals === 0 ? (
            <p className="text-[13px] leading-relaxed text-maa-62">
              No open deals in this workspace. The stages below are real and empty — this
              is a measured zero, not a missing source.
            </p>
          ) : (
            <ol className="flex items-stretch gap-2 maa-md:flex-col">
              {stageCounts.map((stage, i) => (
                <li key={stage.key} className="flex flex-1 items-center gap-2">
                  <div className="flex-1 rounded-maa-card border border-maa bg-maa-cell p-4">
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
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
                        className="h-full rounded-full bg-maa-accent"
                        style={{ width: `${(stage.count / maxCount) * 100}%` }}
                      />
                    </div>
                  </div>
                  {i < stageCounts.length - 1 ? (
                    <span aria-hidden="true" className="text-maa-38 maa-md:hidden">
                      →
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <FigureNote kind="not-computed" prefix="STAGE-TO-STAGE CONVERSION" />
            <p className="flex-1 text-[12px] leading-relaxed text-maa-55">
              These are counts of deals currently sitting in each stage, not a cohort. The
              deals in Won did not progress from the deals now in New lead, so dividing one
              stage by another would not produce a conversion rate. A real rate needs deals
              tracked over time from a fixed starting cohort.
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
                <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                  {attribution.won_deals_count} won
                </span>
              ) : null}
            </div>

            {loading ? (
              <p className="text-[13px] text-maa-62">Loading attribution…</p>
            ) : attributionError ? (
              <div className="flex flex-wrap items-center gap-3">
                <FigureNote kind="not-connected" prefix="ATTRIBUTION" />
                <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
                  Attribution could not be loaded: {attributionError}
                </p>
              </div>
            ) : channels.length === 0 ? (
              <p className="text-[13px] leading-relaxed text-maa-62">
                No won deals yet, so there is no revenue to attribute.
              </p>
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
                            <span className="text-maa-45"> · {share.toFixed(1)}%</span>
                          </span>
                        </div>
                        <div
                          className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]"
                          role="img"
                          aria-label={`${formatChannel(channel)}: ${share.toFixed(1)} percent of won revenue`}
                        >
                          <div
                            className="h-full rounded-full bg-maa-accent"
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-[11px] leading-relaxed text-maa-55">
                  Attribution is by the channel each deal was acquired through. Spend and
                  ROAS are not included — no spend source is joined to these deals.
                </p>
              </>
            )}
          </MaaCard>

          <div className="flex flex-col gap-4">
            {/* ── Segments — deliberately uncomputed ────────────────────── */}
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Segments by revenue share
              </h2>
              <p className="font-sora text-[22px] font-light text-white">
                <NotComputed />
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Personas exist and revenue exists, but nothing links them. Personas are
                generated qualitatively and carry no identifier, and revenue is attributed
                by acquisition channel. Splitting revenue across segments would mean
                inventing that link.
              </p>
              <FigureNote kind="not-computed" className="w-fit" />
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
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      Probability-weighted
                    </span>
                    <span className="font-sora text-[15px] text-white">
                      {AED.format(pipeline.forecast_aed)}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-maa-55">
                    Weighted by each deal&rsquo;s stored win probability.
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-maa-62">
                  <NotComputed />
                </p>
              )}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recommended action
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                <NotComputed />
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                A recommendation here would be derived from segment performance and path
                drop-off. Neither is measured, so offering one would be a guess presented
                as analysis.
              </p>
              <FigureNote kind="not-connected" className="w-fit" />
            </MaaCard>
          </div>
        </div>
      </div>
    </div>
  );
}
