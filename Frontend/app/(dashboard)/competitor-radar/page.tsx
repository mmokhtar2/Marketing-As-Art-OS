'use client';

import { stripBullet } from '@/lib/copy';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  MaaButton,
  MaaCard,
  MaaField,
  ScreenHeader,
  FigureNote,
  NotComputed,
} from '@/components/maa';
import { useUserProfile } from '@/hooks/useUserProfile';
import { backendPost, describeBackendError } from '@/lib/api/backend';
import { GenerationGuard, isAbortError } from '@/lib/api/generation';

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
  ranked_threats?: Array<{ threat?: string; severity?: string; why?: string } | string>;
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
  /** Label anchor, resolved by the de-overlap pass below. */
  labelX: number;
  labelY: number;
  labelAnchor: 'start' | 'middle' | 'end';
}

const LABEL_CHAR_W = 4.3;   // monospace advance at fontSize 8
const LABEL_LINE_H = 10;    // minimum vertical gap between two labels
const LABEL_MAX_CHARS = 18;

function shortName(name: string): string {
  return name.length > LABEL_MAX_CHARS ? `${name.slice(0, LABEL_MAX_CHARS - 1)}\u2026` : name;
}

/**
 * LABEL COLLISION (2026-09-14). The model tends to cluster brands in one
 * quadrant — which is itself a real finding, not a bug — but centred labels
 * directly above each dot then overlap into an unreadable pile. This pass
 * keeps the DOTS exactly where the coordinates put them (moving those would
 * falsify the chart) and only moves the TEXT:
 *
 *  - labels are placed left or right of their dot, whichever side has more
 *    room inside the frame, so they never run off the edge;
 *  - each label is pushed down until it clears every label already placed,
 *    so a cluster becomes a readable stack instead of a smear.
 *
 * Points are placed brand-first so the user's own label wins the best slot.
 */
function layoutLabels(points: PlottedPoint[]): PlottedPoint[] {
  const placed: PlottedPoint[] = [];

  for (const pt of points) {
    const text = shortName(pt.name);
    const width = text.length * LABEL_CHAR_W;
    const gap = pt.isBrand ? 10 : 7;

    // Prefer the side with room; fall back to the other.
    const rightFits = pt.x + gap + width <= MAP.x1;
    const anchor: 'start' | 'end' = rightFits ? 'start' : 'end';
    const labelX = rightFits ? pt.x + gap : pt.x - gap;

    // Nudge down past anything already occupying this horizontal band.
    let labelY = pt.y + 3;
    let moved = true;
    let guard = 0;
    while (moved && guard < 40) {
      moved = false;
      guard += 1;
      for (const q of placed) {
        const qWidth = shortName(q.name).length * LABEL_CHAR_W;
        const aL = anchor === 'start' ? labelX : labelX - width;
        const aR = anchor === 'start' ? labelX + width : labelX;
        const bL = q.labelAnchor === 'start' ? q.labelX : q.labelX - qWidth;
        const bR = q.labelAnchor === 'start' ? q.labelX + qWidth : q.labelX;
        const overlapX = aL < bR && bL < aR;
        if (overlapX && Math.abs(labelY - q.labelY) < LABEL_LINE_H) {
          labelY = q.labelY + LABEL_LINE_H;
          moved = true;
        }
      }
    }

    placed.push({ ...pt, labelX, labelY, labelAnchor: anchor });
  }

  return placed;
}

function buildPoints(data: SwotData | null): PlottedPoint[] {
  if (!data) return [];
  const raw: PlottedPoint[] = [];

  const push = (name: string, price: number, craft: number, isBrand: boolean) => {
    raw.push({
      name,
      x: plotX(price),
      y: plotY(craft),
      isBrand,
      labelX: 0,
      labelY: 0,
      labelAnchor: 'middle',
    });
  };

  const bp = data.brand_position;
  if (bp && validCoord(bp.price_index) && validCoord(bp.craft_index)) {
    push(bp.name || 'Your brand', bp.price_index, bp.craft_index, true);
  }

  for (const c of data.competitors || []) {
    if (!validCoord(c.price_index) || !validCoord(c.craft_index)) continue;
    push(c.name, c.price_index, c.craft_index, false);
  }

  return layoutLabels(raw);
}

interface RankedThreat {
  threat: string;
  severity?: string;
  why?: string;
}

/**
 * RANKED THREATS (2026-09-14). This field used to be the backend echoing the
 * "threats" array back unchanged, so the page deliberately refused to render
 * it as a ranking — a prioritisation nobody performed is a fabricated one.
 *
 * /api/swot/analyze now asks for a real ordering with a severity band and a
 * reason per entry. The guard below stays, because a model can still return
 * the input order: if the ranking is identical to the plain threats list, it
 * is treated as no ranking at all and the flat list is shown instead.
 */
function normaliseRanked(raw: SwotData['ranked_threats']): RankedThreat[] {
  if (!Array.isArray(raw)) return [];
  const out: RankedThreat[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      if (item.trim()) out.push({ threat: item.trim() });
    } else if (item && typeof item.threat === 'string' && item.threat.trim()) {
      out.push({
        threat: item.threat.trim(),
        severity: typeof item.severity === 'string' ? item.severity.toUpperCase() : undefined,
        why: typeof item.why === 'string' && item.why.trim() ? item.why.trim() : undefined,
      });
    }
  }
  return out;
}

function isRealRanking(ranked: RankedThreat[], threats?: string[]): boolean {
  if (ranked.length === 0) return false;
  // A "ranking" carrying no severity and no reason, in the same order as the
  // flat list, is the old echo behaviour wearing a new shape.
  const hasDetail = ranked.some((r) => r.severity || r.why);
  if (hasDetail) return true;
  if (!threats || threats.length !== ranked.length) return true;
  return ranked.some((r, i) => r.threat !== threats[i]);
}

export default function CompetitorRadarPage() {
  const { profile, loading: profileLoading } = useUserProfile();

  const [namesInput, setNamesInput] = useState('');
  const [result, setResult] = useState<SwotData | null>(null);
  const points: PlottedPoint[] = useMemo(() => buildPoints(result), [result]);
  const ranked: RankedThreat[] = useMemo(
    () => normaliseRanked(result?.ranked_threats),
    [result],
  );
  const rankedIsReal = useMemo(
    () => isRealRanking(ranked, result?.threats),
    [ranked, result],
  );
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [analysedAt, setAnalysedAt] = useState<Date | null>(null);
  const [cachedFrom, setCachedFrom] = useState<string | null>(null);
  // Guards against a double-click firing two concurrent analyses, and lets
  // the in-flight request be cancelled (Round 2 remediation, Part C4).
  const guardRef = useRef(new GenerationGuard());

  const competitorNames = namesInput
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);

  const run = useCallback(async () => {
    if (competitorNames.length === 0) return;
    const signal = guardRef.current.start();
    if (!signal) return; // an analysis is already running — ignore the extra click
    setRunning(true);
    setError(null);
    try {
      const res = await backendPost<SwotResponse>('/api/swot/analyze', {
        brand_name: profile.brand_name || 'My Brand',
        industry: profile.industry || 'General',
        competitors: competitorNames.map((name) => ({ name })),
        // W3 root cause of "Brand not found": this used to send
        // MAA_CONSTANTS.BRAND_ID, one UUID baked into the bundle, which no
        // real user owns, so the ownership lookup answered 404 for everyone.
        // No id is sent now: the server resolves the caller's own brand.
      }, 1, signal);
      const data = res.data ?? null;
      setResult(data);
      // A kept previous result is shown with its own date, never as a run made now.
      const cached = (data as { cached_from?: string } | null)?.cached_from ?? null;
      setCachedFrom(cached);
      setAnalysedAt(cached ? null : new Date());
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      // Technical detail stays in the console; the panel shows one friendly line.
      console.error('[competitor-radar] analysis failed:', describeBackendError(err));
      setError('failed');
      // a result already on screen stays (never blank); the backend also keeps the last valid analysis
    } finally {
      guardRef.current.finish();
      setRunning(false);
    }
  }, [competitorNames, profile.brand_name, profile.industry]);

  const cancelRun = useCallback(() => {
    guardRef.current.cancel();
    setRunning(false);
  }, []);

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
            {running ? (
              <MaaButton variant="ghost" size="sm" onClick={cancelRun}>
                Cancel
              </MaaButton>
            ) : null}
          </div>

          <p className="text-[12px] leading-relaxed text-maa-55">
            Analysing as{' '}
            <span className="text-white">{profile.brand_name || 'unnamed brand'}</span> in{' '}
            <span className="text-white">{profile.industry || 'an unspecified industry'}</span>.
            {analysedAt ? (
              <> Last run {analysedAt.toLocaleTimeString()}.</>
            ) : null}
          </p>
          {cachedFrom ? (
            <p role="status" data-testid="cached-from" className="text-[12px] leading-relaxed text-maa-72">
              Cached from {new Date(cachedFrom).toLocaleDateString()}: the new run did not finish.{' '}
              <button type="button" onClick={run} disabled={running} className="underline">Re-run</button>
            </p>
          ) : null}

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
          <MaaCard as="section" role="alert" aria-live="assertive" className="flex flex-wrap items-center gap-3">
            <FigureNote kind="not-computed" prefix="ANALYSIS FAILED" />
            <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
              We couldn&apos;t load the competitor assessment. Try again.
            </p>
            <MaaButton variant="ghost" size="sm" onClick={() => void run()}>
              Retry
            </MaaButton>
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
                      <line
                        x1={p.x}
                        y1={p.y}
                        x2={p.labelX + (p.labelAnchor === 'start' ? -2 : 2)}
                        y2={p.labelY - 3}
                        stroke={p.isBrand ? 'rgba(232,176,75,0.45)' : 'rgba(255,255,255,0.18)'}
                        strokeWidth="0.6"
                      />
                      <text
                        x={p.labelX}
                        y={p.labelY}
                        textAnchor={p.labelAnchor}
                        fill={p.isBrand ? 'var(--maa-accent, #E8B04B)' : 'rgba(255,255,255,0.62)'}
                        fontSize="8"
                        fontFamily="monospace"
                        letterSpacing="0.6"
                      >
                        {shortName(p.name)}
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
                            <li key={i}>{stripBullet(s)}</li>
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
                            <li key={i}>{stripBullet(w)}</li>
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
              {ranked.length > 0 && rankedIsReal ? (
                <>
                  <ol className="flex flex-col gap-2 text-[13px] leading-relaxed text-maa-72">
                    {ranked.map((r: RankedThreat, i: number) => (
                      <li key={i} className="flex gap-2.5">
                        <span className="mt-[2px] shrink-0 font-mono text-[10px] text-maa-accent-label">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="flex flex-col gap-0.5">
                          <span>
                            {r.threat}
                            {r.severity ? (
                              <span
                                className={`ml-2 font-mono text-[9px] uppercase tracking-[0.14em] ${
                                  THREAT_TONE[r.severity] || 'text-maa-55'
                                }`}
                              >
                                {r.severity}
                              </span>
                            ) : null}
                          </span>
                          {r.why ? (
                            <span className="text-[11px] text-maa-55">{r.why}</span>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <p className="text-[11px] leading-relaxed text-maa-55">
                    Ordered most dangerous first. The ranking, the severity bands and the
                    reasons are the model&rsquo;s judgement from this analysis &mdash; no
                    incident data, market data or historical outcome was measured to
                    produce them.
                  </p>
                </>
              ) : result.threats && result.threats.length > 0 ? (
                <>
                  <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[13px] leading-relaxed text-maa-72">
                    {result.threats.map((t: string, i: number) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                  <p className="text-[11px] leading-relaxed text-maa-55">
                    Listed as returned. This run produced no distinct prioritisation, so
                    the threats are shown in the order given rather than presented as a
                    ranking that was never performed.
                  </p>
                </>
              ) : (
                <p className="text-[13px] text-maa-72">
                  <NotComputed />
                </p>
              )}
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
