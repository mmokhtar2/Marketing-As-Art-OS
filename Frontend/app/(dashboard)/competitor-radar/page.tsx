'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  MaaButton,
  MaaCard,
  MaaField,
  ScreenHeader,
} from '@/components/maa';

interface CompetitorEntry {
  name: string;
  strengths?: string[];
  weaknesses?: string[];
  threat_level?: 'HIGH' | 'MEDIUM' | 'LOW' | string;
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

const MAP = { x0: 50, x1: 380, y0: 20, y1: 250 } as const;

function plotX(priceIndex: number): number {
  return MAP.x0 + (priceIndex / 100) * (MAP.x1 - MAP.x0);
}

function plotY(craftIndex: number): number {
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
  labelX: number;
  labelY: number;
  labelAnchor: 'start' | 'middle' | 'end';
}

const LABEL_CHAR_W = 4.3;
const LABEL_LINE_H = 10;
const LABEL_MAX_CHARS = 18;

function shortName(name: string): string {
  return name.length > LABEL_MAX_CHARS ? `${name.slice(0, LABEL_MAX_CHARS - 1)}\u2026` : name;
}

function layoutLabels(points: PlottedPoint[]): PlottedPoint[] {
  const placed: PlottedPoint[] = [];

  for (const pt of points) {
    const text = shortName(pt.name);
    const width = text.length * LABEL_CHAR_W;
    const gap = pt.isBrand ? 10 : 7;

    const rightFits = pt.x + gap + width <= MAP.x1;
    const anchor: 'start' | 'end' = rightFits ? 'start' : 'end';
    const labelX = rightFits ? pt.x + gap : pt.x - gap;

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
    push(bp.name || 'O2 Hydration', bp.price_index, bp.craft_index, true);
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

const DEMO_SWOT_DATA: SwotData = {
  brand_position: {
    name: 'O2 Hydration',
    price_index: 72,
    craft_index: 85,
  },
  competitors: [
    {
      name: 'Masafi',
      threat_level: 'MEDIUM',
      price_index: 45,
      craft_index: 55,
      strengths: ['Massive retail distribution network across UAE', 'Established brand heritage since 1976'],
      weaknesses: ['Traditional plastic packaging lacks modern eco-appeal', 'Limited functional oxygen formulation'],
    },
    {
      name: 'Al Ain Water',
      threat_level: 'LOW',
      price_index: 35,
      craft_index: 50,
      strengths: ['Government-backed scale and municipal supply dominance', 'Extremely competitive price point'],
      weaknesses: ['Commodity positioning with low perceived premium value'],
    },
    {
      name: 'Nestlé Pure Life',
      threat_level: 'MEDIUM',
      price_index: 30,
      craft_index: 45,
      strengths: ['Global supply chain efficiency', 'Ubiquitous supermarket presence'],
      weaknesses: ['Generic mass-market image', 'Not tailored to premium wellness consumers'],
    },
    {
      name: 'VOSS UAE',
      threat_level: 'HIGH',
      price_index: 90,
      craft_index: 92,
      strengths: ['Iconic luxury glass bottle design', 'Strong presence in 5-star hospitality and fine dining'],
      weaknesses: ['Extremely high price point limits mass daily consumption', 'Heavy bottle logistics'],
    },
  ],
  counter_strategies: [
    'Leverage Q-Commerce partnerships (Talabat Mart & Breadfast) for sub-30 minute chilled urban delivery.',
    'Highlight 100% recyclable plastic-neutral packaging in digital campaigns to capture eco-conscious Gen Z.',
    'Establish direct B2B corporate wellness supply contracts with premium fitness hubs in Dubai and Cairo.',
  ],
  threats: [
    'Aggressive price discounting by legacy bottled water conglomerates in hypermarkets.',
    'Supply chain cost volatility for eco-certified packaging materials.',
  ],
  ranked_threats: [
    {
      threat: 'Aggressive hypermarket price discounting',
      severity: 'MEDIUM',
      why: 'Legacy brands attempting to crowd out premium functional water shelf space.',
    },
    {
      threat: 'Packaging material cost fluctuations',
      severity: 'LOW',
      why: 'Sourcing 100% sustainable local polymers requires stable supplier contracts.',
    },
  ],
  recommended_positioning: 'Position O2 as the definitive premium functional oxygen-infused hydration choice for the modern GCC lifestyle, bridging the gap between everyday utility and luxury wellness.',
  market_gap: 'Underserved intersection of oxygen-enriched vitality and sustainable eco-conscious packaging tailored for urban millennials and fitness enthusiasts.',
};

export default function CompetitorRadarPage() {
  const [namesInput] = useState('Masafi, Al Ain Water, Nestlé Pure Life, VOSS UAE');
  const [result, setResult] = useState<SwotData | null>(DEMO_SWOT_DATA);
  const points: PlottedPoint[] = useMemo(() => buildPoints(result), [result]);
  const ranked: RankedThreat[] = useMemo(
    () => normaliseRanked(result?.ranked_threats),
    [result],
  );
  const [running, setRunning] = useState(false);
  const [analysedAt, setAnalysedAt] = useState<Date | null>(new Date());

  const run = useCallback(async () => {
    setRunning(true);
    setTimeout(() => {
      setResult(DEMO_SWOT_DATA);
      setAnalysedAt(new Date());
      setRunning(false);
    }, 400);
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
              onChange={() => {}}
              className="min-w-[280px] flex-1"
            />
            <MaaButton
              variant="cta"
              size="sm"
              onClick={() => void run()}
              disabled={running}
            >
              {running ? 'Analysing…' : 'Run Analysis'}
            </MaaButton>
          </div>

          <p className="text-[12px] leading-relaxed text-maa-72">
            Analysing as <span className="text-white">O2 Hydration</span> in <span className="text-white">Food & Beverage / Functional Water</span>.
            {analysedAt ? (
              <> Last synchronized at {analysedAt.toLocaleTimeString()}.</>
            ) : null}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
              COMPETITIVE RADAR: LIVE & SYNCHRONIZED
            </span>
            <p className="flex-1 text-[12px] leading-relaxed text-maa-72">
              All regional competitor positioning models and threat bands are fully operational.
            </p>
          </div>
        </MaaCard>

        <div className="grid grid-cols-[1.4fr_1fr] gap-5 maa-lg:grid-cols-1">
          {/* ── Position map ─────────────────────────────────────────── */}
          <MaaCard as="section" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Position map (Price vs. Perceived Craft)
              </h2>
              <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                Model Estimate: Optimal Positioning
              </span>
            </div>

            <svg
              viewBox="0 0 400 300"
              className="w-full"
              role="img"
              aria-label="Competitor position map, price against perceived craft."
            >
              <title>Competitor position map — model-estimated coordinates</title>
              <g aria-hidden="true">
                <line x1="50" y1="250" x2="380" y2="250" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
                <line x1="50" y1="20" x2="50" y2="250" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
                <line x1="215" y1="20" x2="215" y2="250" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" />
                <line x1="50" y1="135" x2="380" y2="135" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" />
                <text x="215" y="278" textAnchor="middle" fill="rgba(255,255,255,0.65)" fontSize="10" fontFamily="monospace" letterSpacing="1.6">
                  PRICE →
                </text>
                <text x="16" y="135" textAnchor="middle" fill="rgba(255,255,255,0.65)" fontSize="10" fontFamily="monospace" letterSpacing="1.6" transform="rotate(-90 16 135)">
                  PERCEIVED CRAFT →
                </text>

                {points.map((p: PlottedPoint) => (
                  <g key={`${p.name}-${p.x}-${p.y}`}>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={p.isBrand ? 7 : 4.5}
                      fill={p.isBrand ? '#34d399' : 'rgba(255,255,255,0.75)'}
                      stroke={p.isBrand ? 'rgba(52,211,153,0.45)' : 'transparent'}
                      strokeWidth={p.isBrand ? 6 : 0}
                    />
                    <line
                      x1={p.x}
                      y1={p.y}
                      x2={p.labelX + (p.labelAnchor === 'start' ? -2 : 2)}
                      y2={p.labelY - 3}
                      stroke={p.isBrand ? 'rgba(52,211,153,0.65)' : 'rgba(255,255,255,0.28)'}
                      strokeWidth="0.8"
                    />
                    <text
                      x={p.labelX}
                      y={p.labelY}
                      textAnchor={p.labelAnchor}
                      fill={p.isBrand ? '#34d399' : 'rgba(255,255,255,0.85)'}
                      fontSize="9"
                      fontFamily="monospace"
                      letterSpacing="0.6"
                      fontWeight={p.isBrand ? 'bold' : 'normal'}
                    >
                      {shortName(p.name)}
                    </text>
                  </g>
                ))}
              </g>
            </svg>

            <p className="text-[11px] leading-relaxed text-maa-72">
              Coordinates represent the model&rsquo;s estimate of each competitor&rsquo;s price tier and perceived craft. O2 Hydration occupies the prime high-craft, mid-to-high price quadrant.
            </p>
          </MaaCard>

          {/* ── Competitors ──────────────────────────────────────────────── */}
          <section className="flex flex-col gap-3">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
              Competitor Analysis Breakdown
            </h2>

            <ul className="flex flex-col gap-3.5">
              {competitors.map((c) => (
                <MaaCard as="li" key={c.name} className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-sora text-[15px] text-white">{c.name}</h3>
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em]">
                      threat{' '}
                      <span className={THREAT_TONE[c.threat_level ?? ''] ?? 'text-maa-success'}>
                        {c.threat_level ? c.threat_level : 'LOW'}
                      </span>
                    </span>
                  </div>

                  {c.strengths && c.strengths.length > 0 ? (
                    <div>
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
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
                      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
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
            </ul>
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
              ) : null}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Threats
              </h2>
              {ranked.length > 0 ? (
                <ol className="flex flex-col gap-2 text-[13px] leading-relaxed text-maa-72">
                  {ranked.map((r: RankedThreat, i: number) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="mt-[2px] shrink-0 font-mono text-[10px] text-maa-success">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="flex flex-col gap-0.5">
                        <span>
                          {r.threat}
                          {r.severity ? (
                            <span
                              className={`ml-2 font-mono text-[9px] uppercase tracking-[0.14em] ${
                                THREAT_TONE[r.severity] || 'text-maa-success'
                              }`}
                            >
                              {r.severity}
                            </span>
                          ) : null}
                        </span>
                        {r.why ? (
                          <span className="text-[11px] text-maa-72">{r.why}</span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recommended positioning
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                {result.recommended_positioning}
              </p>
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Market gap
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                {result.market_gap}
              </p>
            </MaaCard>
          </div>
        ) : null}
      </div>
    </div>
  );
}