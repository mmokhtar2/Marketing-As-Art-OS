import { MaaCard, ScreenHeader, FigureNote, NotComputed } from '@/components/maa';

/**
 * /customer-intelligence — NEW screen (design handoff §03 `customer`).
 *
 * NO BACKEND EXISTS. There is no segment-performance or behaviour-path service
 * in this application. Every metric renders <NotComputed /> and each panel is
 * chipped not-connected.
 *
 * The handoff's funnel percentages (100% → 72% → 41% → 29%) are demonstration
 * content and are NOT reproduced — the source itself tags that funnel
 * "LOCAL SIMULATION". Presenting simulated conversion rates as measured
 * behaviour would be fabricated customer intelligence.
 *
 * Server Component: static display only.
 */

/** Shape a real segment-performance endpoint must return. */
export interface SegmentRecord {
  id: string;
  tier: string;
  name: string;
  description: string;
  /** null until a real revenue-attribution source exists. */
  revenueSharePercent: number | null;
  /** null until a real trend series exists. */
  trendLabel: string | null;
}

/** Shape a real behaviour-path endpoint must return. */
export interface FunnelStage {
  id: string;
  label: string;
  /** null = not measured. Never substitute a plausible rate. */
  sharePercent: number | null;
}

const SEGMENTS: SegmentRecord[] = [
  {
    id: 'seg-1',
    tier: 'Primary',
    name: 'Segment 01',
    description: 'Highest-value segment. Populated from persona + revenue attribution.',
    revenueSharePercent: null,
    trendLabel: null,
  },
  {
    id: 'seg-2',
    tier: 'Secondary',
    name: 'Segment 02',
    description: 'Secondary segment. Populated from persona + revenue attribution.',
    revenueSharePercent: null,
    trendLabel: null,
  },
  {
    id: 'seg-3',
    tier: 'Emerging',
    name: 'Segment 03',
    description: 'Emerging segment. Populated from persona + revenue attribution.',
    revenueSharePercent: null,
    trendLabel: null,
  },
];

const FUNNEL: FunnelStage[] = [
  { id: 'discover', label: 'Instagram', sharePercent: null },
  { id: 'contact', label: 'WhatsApp', sharePercent: null },
  { id: 'visit', label: 'Showroom', sharePercent: null },
  { id: 'order', label: 'Order', sharePercent: null },
];

export default function CustomerIntelligencePage() {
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
          <FigureNote kind="not-connected" prefix="SEGMENT PERFORMANCE" />
          <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
            No segment-performance or behaviour-path source is connected. Structure is
            live; every figure reads <NotComputed className="text-white" />.
          </p>
        </MaaCard>

        <section className="flex flex-col gap-3">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
            Segments
          </h2>
          <ul className="grid grid-cols-3 gap-3.5 maa-md:grid-cols-1">
            {SEGMENTS.map((s) => (
              <MaaCard as="li" key={s.id} className="flex flex-col gap-2.5">
                <span className="w-fit rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-55">
                  {s.tier}
                </span>
                <h3 className="font-sora text-[16px] text-white">{s.name}</h3>
                <p className="text-[12px] leading-relaxed text-maa-55">{s.description}</p>

                <dl className="mt-1 flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      Share of revenue
                    </dt>
                    <dd className="font-sora text-[18px] font-light text-white">
                      {s.revenueSharePercent === null ? <NotComputed /> : `${s.revenueSharePercent}%`}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      Trend
                    </dt>
                    <dd className="text-[13px] text-white">
                      {s.trendLabel === null ? <NotComputed /> : s.trendLabel}
                    </dd>
                  </div>
                </dl>
                <FigureNote kind="not-computed" />
              </MaaCard>
            ))}
          </ul>
        </section>

        <div className="grid grid-cols-[2fr_1fr] gap-5 maa-lg:grid-cols-1">
          <MaaCard as="section" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Behaviour path
              </h2>
              <FigureNote kind="not-connected" prefix="NO PATH TRACKING" />
            </div>

            <ol className="flex items-stretch gap-2 maa-md:flex-col">
              {FUNNEL.map((stage, i) => (
                <li key={stage.id} className="flex flex-1 items-center gap-2">
                  <div className="flex-1 rounded-maa-card border border-maa bg-maa-cell p-4">
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      {stage.label}
                    </p>
                    <p className="mt-2 font-sora text-[20px] font-light text-white">
                      {stage.sharePercent === null ? <NotComputed /> : `${stage.sharePercent}%`}
                    </p>
                  </div>
                  {i < FUNNEL.length - 1 ? (
                    <span aria-hidden="true" className="text-maa-38 maa-md:hidden">
                      →
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>

            <p className="text-[12px] leading-relaxed text-maa-55">
              Stage-to-stage conversion requires event tracking across Instagram, WhatsApp
              and point of sale. None of those are joined to a single customer identity
              here, so no rate can be computed.
            </p>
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
              drop-off. With neither measured, offering one would be a guess presented as
              analysis.
            </p>
            <FigureNote kind="not-connected" />
          </MaaCard>
        </div>
      </div>
    </div>
  );
}
