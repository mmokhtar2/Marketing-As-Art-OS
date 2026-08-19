import { MaaCard, ScreenHeader, FigureNote, NotComputed } from '@/components/maa';

/**
 * /competitor-radar — NEW screen (design handoff §03 `competitor`).
 *
 * NO BACKEND EXISTS. There is no competitor-tracking or threat-scoring service.
 *
 * The handoff shows a position-map scatter with four named competitors and
 * numeric threat scores (0.41, 0.22, "THREAT"). Those are demonstration
 * content. Plotting points would assert measured competitive positions that do
 * not exist, so the scatter renders as an EMPTY but fully-labelled axis frame —
 * the chart furniture is real and ready, the data is honestly absent.
 *
 * Note: this is a different screen from the existing `/market-radar`, which is
 * left untouched.
 *
 * Server Component: static display only.
 */

/** Shape a real competitor-tracking endpoint must return. */
export interface CompetitorRecord {
  id: string;
  name: string;
  /** 0–1 threat score. null = not computed; never substitute a value. */
  threatScore: number | null;
  /** Written counter-strategy. null until a model produces one. */
  counterStrategy: string | null;
}

const COMPETITOR_SLOTS: CompetitorRecord[] = [
  { id: 'c1', name: 'Competitor 01', threatScore: null, counterStrategy: null },
  { id: 'c2', name: 'Competitor 02', threatScore: null, counterStrategy: null },
  { id: 'c3', name: 'Competitor 03', threatScore: null, counterStrategy: null },
];

export default function CompetitorRadarPage() {
  return (
    <div className="maa-on flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-7">
        <ScreenHeader
          system="COMPETITIVE INTELLIGENCE"
          route="/competitor-radar"
          title="Competitor radar"
          showLanguageToggle={false}
        />

        <MaaCard as="section" className="flex flex-wrap items-center gap-3">
          <FigureNote kind="not-connected" prefix="COMPETITOR TRACKING" />
          <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
            No competitor-tracking source is connected. The position map below is drawn
            with real axes but <strong className="text-white">no plotted points</strong> —
            an empty map, not a map showing competitors at the origin.
          </p>
        </MaaCard>

        <div className="grid grid-cols-[1.4fr_1fr] gap-5 maa-lg:grid-cols-1">
          <MaaCard as="section" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Position map
              </h2>
              <FigureNote kind="not-connected" prefix="NO POINTS PLOTTED" />
            </div>

            <svg
              viewBox="0 0 400 300"
              className="w-full"
              role="img"
              aria-label="Competitor position map, price against perceived craft. No competitors are plotted because no competitor data source is connected."
            >
              <title>Competitor position map — no data plotted</title>
              <g aria-hidden="true">
                {/* axis frame */}
                <line x1="50" y1="250" x2="380" y2="250" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
                <line x1="50" y1="20" x2="50" y2="250" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
                {/* quadrant guides */}
                <line x1="215" y1="20" x2="215" y2="250" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" />
                <line x1="50" y1="135" x2="380" y2="135" stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" />
                {/* axis labels */}
                <text x="215" y="278" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="10" fontFamily="monospace" letterSpacing="1.6">
                  PRICE →
                </text>
                <text x="16" y="135" textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="10" fontFamily="monospace" letterSpacing="1.6" transform="rotate(-90 16 135)">
                  PERCEIVED CRAFT →
                </text>
                <text x="215" y="140" textAnchor="middle" fill="rgba(255,255,255,0.28)" fontSize="11" fontFamily="monospace" letterSpacing="1.4">
                  NO DATA PLOTTED
                </text>
              </g>
            </svg>
          </MaaCard>

          <section className="flex flex-col gap-3">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
              Competitors
            </h2>
            <ul className="flex flex-col gap-3.5">
              {COMPETITOR_SLOTS.map((c) => (
                <MaaCard as="li" key={c.id} className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-sora text-[15px] text-white">{c.name}</h3>
                    <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      threat{' '}
                      <span className="text-white">
                        {c.threatScore === null ? <NotComputed /> : c.threatScore.toFixed(2)}
                      </span>
                    </span>
                  </div>
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      Counter-strategy
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-maa-72">
                      {c.counterStrategy === null ? <NotComputed /> : c.counterStrategy}
                    </p>
                  </div>
                  <FigureNote kind="not-computed" />
                </MaaCard>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
