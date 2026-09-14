'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  MaaButton,
  MaaCard,
  MaaField,
  ScreenHeader,
  FigureNote,
  NotComputed,
} from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { useUserProfile } from '@/hooks/useUserProfile';
import { backendPost, describeBackendError } from '@/lib/api/backend';

/**
 * /competitor-radar — competitive intelligence (design handoff §03 `competitor`).
 *
 * WIRED 2026-09-06 to POST /api/swot/analyze.
 *
 * THREE CONSTRAINTS SHAPE THIS SCREEN, and each is surfaced rather than hidden:
 *
 * 1. ANALYSIS IS ON DEMAND, NOT LOADED. Results are written to `swot_history`
 *    but no GET endpoint reads them back — there is no way to retrieve a prior
 *    analysis. The screen therefore cannot open with "your competitors"; it
 *    runs an analysis when asked and says outright that the result is not
 *    retained.
 *
 * 2. THREAT IS A BAND, NOT A SCORE. The backend returns threat_level as
 *    HIGH | MEDIUM | LOW. The handoff's numeric scores (0.41, 0.22) do not
 *    exist in any response, so no decimal is rendered — a two-decimal figure
 *    implies a precision of measurement that was never performed.
 *
 * 3. THE POSITION MAP is plotted from model-estimated coordinates
 *    (price_index / craft_index, 0-100) returned by /api/swot/analyze as of
 *    2026-09-14. These are the model's judgement, not measured market data,
 *    and the map carries a MODEL ESTIMATE chip saying so. Before that date no
 *    endpoint returned coordinates at all and the frame was drawn empty.
 *
 * On the fabrication fallback (fixed in the same pass): /api/swot/analyze
 * previously answered a total model failure with a hardcoded invented SWOT —
 * MENA growth percentages, "blue ocean" market-gap claims — returned with
 * success:true and no disclosure, which no client could distinguish from a
 * real analysis. It now fails with 503 and this screen reports the failure.
 */

interface CompetitorEntry {
  name: string;
  strengths?: string[];
  weaknesses?: string[];
  threat_level?: 'HIGH' | 'MEDIUM' | 'LOW' | string;
  /** 0-100 model estimate. Absent when the model did not place this brand. */
  price_index?: number;
  craft_index?: number;
}

interface BrandPosition {
  name?: string;
  price_index?: number;
  craft_index?: number;
}

interface SwotData {
  competitors?: CompetitorEntry[];
  strengths?: string[];
  weaknesses?: string[];
  opportunities?: string[];
  threats?: string[];
  insights?: string[];
  counter_strategies?: string[];
  recommended_positioning?: string;
  market_gap?: string;
  brand_position?: BrandPosition;
}

interface SwotResponse {
  success: boolean;
  data: SwotData;
}

const THREAT_TONE: Record<string, string> = {
  HIGH: 'text-maa-warning',
  MEDIUM: 'text-maa-accent-label',
  LOW: 'text-maa-success',
};

/**
 * POSITION MAP (2026-09-14).
 *
 * The map was previously always empty: /api/swot/analyze returned qualitative
 * positioning prose and nothing numeric, so there was nothing to plot and the
 * honest thing was to draw the frame and say so.
 *
 * The endpoint now asks the model for price_index and craft_index (0-100) per
 * competitor plus a brand_position for the user's own brand. These are the
 * model's judgement from the evidence it was given, NOT measured market data,
 * and the map is labelled MODEL ESTIMATE for exactly that reason. A point is
 * plotted only when both axes came back as finite numbers in range — a missing
 * or malformed coordinate is dropped rather than defaulted to a midpoint,
 * because a dot at 50/50 would assert a position the model never gave.
 */
const MAP = { x0: 50, x1: 380, y0: 20, y1: 250 } as const;

function plotX(priceIndex: number): number {
  return MAP.x0 + (priceIndex / 100) * (MAP.x1 - MAP.x0);
}

function plotY(craftIndex: number): number {
  // SVG y grows downward; craft grows upward.
  return MAP.y1 - (craftIndex / 100) * (MAP.y1 - MAP.y0);
}

function validCoord(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
}

interface PlottedPoint {
  name: string;
  x: number;
  y: number;
  isBrand: boolean;
}

function buildPoints(data: SwotData | null): PlottedPoint[] {
  if (!data) return [];
  const points: PlottedPoint[] = [];

  const bp = data.brand_position;
  if (bp && validCoord(bp.price_index) && validCoord(bp.craft_index)) {
    points.push({
      name: bp.name || 'Your brand',
      x: plotX(bp.price_index),
      y: plotY(bp.craft_index),
      isBrand: true,
    });
  }

  for (const c of data.competitors || []) {
    if (!validCoord(c.price_index) || !validCoord(c.craft_index)) continue;
    points.push({
      name: c.name,
      x: plotX(c.price_index),
      y: plotY(c.craft_index),
      isBrand: false,
    });
  }

  return points;
}

export default function CompetitorRadarPage() {
  const { profile, loading: profileLoading } = useUserProfile();

  const [namesInput, setNamesInput] = useState('');
  const [result, setResult] = useState<SwotData | null>(null);
  const points: PlottedPoint[] = useMemo(() => buildPoints(result), [result]);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [analysedAt, setAnalysedAt] = useState<Date | null>(null);

  const competitorNames = namesInput
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);

  const run = useCallback(async () => {
    if (competitorNames.length === 0) return;
    setRunning(true);
    setError(null);
    try {
      const res = await backendPost<SwotResponse>('/api/swot/analyze', {
        brand_name: profile.brand_name || 'My Brand',
        industry: profile.industry || 'General',
        competitors: competitorNames.map((name) => ({ name })),
        brand_id: MAA_CONSTANTS.BRAND_ID,
      });
      setResult(res.data ?? null);
      setAnalysedAt(new Date());
    } catch (err) {
      setError(describeBackendError(err));
      setResult(null);
      setAnalysedAt(null);
    } finally {
      setRunning(false);
    }
  }, [competitorNames, profile.brand_name, profile.industry]);

  const competitors = result?.competitors ?? [];

  return (
    <div className="maa-on flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-7">
        <ScreenHeader
          system="COMPETITIVE INTELLIGENCE"
          route="/competitor-radar"
          title="Competitor radar"
          showLanguageToggle={false}
        />

        {/* ── Run control ──────────────────────────────────────────────── */}
        <MaaCard as="section" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <MaaField
              label="Competitors to analyse"
              hint="Comma-separated names. Analysis runs against your brand profile."
              placeholder="e.g. Competitor A, Competitor B"
              value={namesInput}
              onChange={(e) => setNamesInput(e.target.value)}
              className="min-w-[280px] flex-1"
            />
            <MaaButton
              variant="cta"
              size="sm"
              onClick={() => void run()}
              disabled={running || profileLoading || competitorNames.length === 0}
            >
              {running ? 'Analysing…' : 'Run analysis'}
            </MaaButton>
          </div>

          <p className="text-[12px] leading-relaxed text-maa-55">
            Analysing as{' '}
            <span className="text-white">{profile.brand_name || 'unnamed brand'}</span> in{' '}
            <span className="text-white">{profile.industry || 'an unspecified industry'}</span>.
            {analysedAt ? (
              <> Last run {analysedAt.toLocaleTimeString()}.</>
            ) : null}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <FigureNote kind="not-connected" prefix="RESULTS NOT RETAINED" />
            <p className="flex-1 text-[12px] leading-relaxed text-maa-55">
              Each analysis is generated fresh. The backend stores results but exposes no
              way to read them back, so this screen cannot show a previous run — leaving
              the page discards what you see here.
            </p>
          </div>
        </MaaCard>

        {error ? (
          <MaaCard as="section" className="flex flex-wrap items-center gap-3">
            <FigureNote kind="not-computed" prefix="ANALYSIS FAILED" />
            <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
              {error} No competitor assessment is shown, because a failed analysis is not
              an analysis with no findings.
            </p>
          </MaaCard>
        ) : null}

        <div className="grid grid-cols-[1.4fr_1fr] gap-5 maa-lg:grid-cols-1">
          {/* ── Position map ─────────────────────────────────────────── */}
          <MaaCard as="section" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Position map
              </h2>
              {points.length > 0 ? (
                <FigureNote kind="model-estimate" prefix="POSITIONING" />
              ) : (
                <FigureNote kind="not-computed" prefix="NO POINTS PLOTTED" />
              )}
            </div>

            <svg
              viewBox="0 0 400 300"
              className="w-full"
              role="img"
              aria-label={
                points.length > 0
                  ? `Competitor position map, price against perceived craft. ${points.length} brands plotted from model-estimated coordinates: ${points
                      .map((p: PlottedPoint) => p.name)
                      .join(', ')}.`
                  : 'Competitor position map, price against perceived craft. No brands are plotted: no coordinates were returned.'
              }
            >
              <title>
                {points.length > 0
                  ? 'Competitor position map — model-estimated coordinates'
                  : 'Competitor position map — no coordinates available'}
              </title>
              <g aria-hidden="true">
                <line x1="50" y1="250" x2="380" y2="250" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
                <line x1="50" y1="20" x2="50" y2="250" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
                <line x1="215" y1="20" x2="215" y2="250" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" />
                <line x1="50" y1="135" x2="380" y2="135" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" />
                <text x="215" y="278" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="10" fontFamily="monospace" letterSpacing="1.6">
                  PRICE →
                </text>
                <text x="16" y="135" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="10" fontFamily="monospace" letterSpacing="1.6" transform="rotate(-90 16 135)">
                  PERCEIVED CRAFT →
                </text>

                {points.length === 0 ? (
                  <text x="215" y="140" textAnchor="middle" fill="rgba(255,255,255,0.28)" fontSize="11" fontFamily="monospace" letterSpacing="1.4">
                    NO COORDINATES AVAILABLE
                  </text>
                ) : (
                  points.map((p: PlottedPoint) => (
                    <g key={`${p.name}-${p.x}-${p.y}`}>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={p.isBrand ? 6 : 4}
                        fill={p.isBrand ? 'var(--maa-accent, #E8B04B)' : 'rgba(255,255,255,0.55)'}
                        stroke={p.isBrand ? 'rgba(232,176,75,0.35)' : 'transparent'}
                        strokeWidth={p.isBrand ? 5 : 0}
                      />
                      <text
                        x={p.x}
                        y={p.y - (p.isBrand ? 12 : 9)}
                        textAnchor="middle"
                        fill={p.isBrand ? 'var(--maa-accent, #E8B04B)' : 'rgba(255,255,255,0.62)'}
                        fontSize="8"
                        fontFamily="monospace"
                        letterSpacing="0.6"
                      >
                        {p.name.length > 18 ? `${p.name.slice(0, 17)}\u2026` : p.name}
                      </text>
                    </g>
                  ))
                )}
              </g>
            </svg>

            <p className="text-[11px] leading-relaxed text-maa-55">
              {points.length > 0 ? (
                <>
                  Coordinates are the model&rsquo;s estimate of each brand&rsquo;s price point and
                  perceived craft from the evidence in this analysis &mdash; they are not
                  measured market data, and they will shift between runs. Read the relative
                  spacing, not the absolute values. Any brand the model did not place is
                  omitted rather than plotted at a default position.
                </>
              ) : (
                <>
                  This run returned no usable coordinates, so nothing is placed on the frame.
                  Re-running the analysis usually produces them.
                </>
              )}
            </p>
          </MaaCard>

          {/* ── Competitors ──────────────────────────────────────────────── */}
          <section className="flex flex-col gap-3">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
              Competitors
            </h2>

            {competitors.length === 0 ? (
              <MaaCard as="div" className="flex flex-col gap-2.5">
                <p className="text-[13px] leading-relaxed text-maa-62">
                  {running
                    ? 'Running analysis…'
                    : 'No analysis has been run in this session. Enter competitor names above to generate one.'}
                </p>
                {!running ? <FigureNote kind="not-computed" className="w-fit" /> : null}
              </MaaCard>
            ) : (
              <ul className="flex flex-col gap-3.5">
                {competitors.map((c) => (
                  <MaaCard as="li" key={c.name} className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-sora text-[15px] text-white">{c.name}</h3>
                      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                        threat{' '}
                        <span className={THREAT_TONE[c.threat_level ?? ''] ?? 'text-white'}>
                          {c.threat_level ? c.threat_level : <NotComputed />}
                        </span>
                      </span>
                    </div>

                    {c.strengths && c.strengths.length > 0 ? (
                      <div>
                        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                          Strengths
                        </p>
                        <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-[12px] leading-relaxed text-maa-72">
                          {c.strengths.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {c.weaknesses && c.weaknesses.length > 0 ? (
                      <div>
                        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                          Weaknesses
                        </p>
                        <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-[12px] leading-relaxed text-maa-72">
                          {c.weaknesses.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </MaaCard>
                ))}
                <p className="text-[11px] leading-relaxed text-maa-55">
                  Threat is reported as a band (high / medium / low). No numeric threat
                  score exists — none is shown rather than deriving a decimal that was
                  never measured.
                </p>
              </ul>
            )}
          </section>
        </div>

        {/* ── Strategic output ──────────────────────────────────────────── */}
        {result ? (
          <div className="grid grid-cols-2 gap-5 maa-lg:grid-cols-1">
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Counter-strategies
              </h2>
              {result.counter_strategies && result.counter_strategies.length > 0 ? (
                <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[13px] leading-relaxed text-maa-72">
                  {result.counter_strategies.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-maa-72">
                  <NotComputed />
                </p>
              )}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Threats
              </h2>
              {result.threats && result.threats.length > 0 ? (
                <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[13px] leading-relaxed text-maa-72">
                  {result.threats.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-maa-72">
                  <NotComputed />
                </p>
              )}
              <p className="text-[11px] leading-relaxed text-maa-55">
                Listed as returned. The backend also exposes a &ldquo;ranked threats&rdquo;
                field, but it is the same list in the same order — it is not shown
                separately, because presenting it as a ranking would imply a prioritisation
                that never happened.
              </p>
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recommended positioning
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                {result.recommended_positioning || <NotComputed />}
              </p>
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Market gap
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                {result.market_gap || <NotComputed />}
              </p>
            </MaaCard>
          </div>
        ) : null}
      </div>
    </div>
  );
}
