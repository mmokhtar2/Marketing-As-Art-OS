import { MaaButton, MaaCard, ScreenHeader, FigureNote, NotComputed } from '@/components/maa';

/**
 * /what-changed — NEW screen (design handoff §03 `changed`).
 *
 * NO BACKEND EXISTS for this screen. There is no change-detection or delta
 * service in this application, so every metric slot below renders
 * <NotComputed /> and each panel carries a not-connected disclosure.
 *
 * The handoff's example figures ("CPL up 21%", "Riyadh enquiries +44%") are
 * demonstration content and are deliberately NOT reproduced — rendering them
 * would present fabricated performance intelligence as real, which the
 * project's truthfulness rule prohibits.
 *
 * The layout is real and complete, so wiring a live source later means
 * populating `ChangeCard` from a fetch — a one-place change. See the
 * view-model below for the shape such a source must return.
 *
 * Server Component: static display only, no browser state or events.
 */

/** Data shape a real change-detection endpoint must return to fill this screen. */
export interface ChangeRecord {
  id: string;
  /** e.g. "Degraded" | "Improved" | "Market Shift" */
  direction: string;
  /** e.g. "Acquisition" | "Demand" | "Competitor" */
  area: string;
  headline: string;
  /** Human window label, e.g. "Last 7 days". */
  window: string;
  /** The moved metric. null when not computed — never substitute a number. */
  metricLabel: string;
  metricValue: string | null;
}

const CHANGE_SLOTS: ChangeRecord[] = [
  {
    id: 'acquisition',
    direction: 'Degraded',
    area: 'Acquisition',
    headline: 'Cost per qualified lead',
    window: 'Window not set',
    metricLabel: 'Change vs previous period',
    metricValue: null,
  },
  {
    id: 'demand',
    direction: 'Improved',
    area: 'Demand',
    headline: 'Regional enquiry volume',
    window: 'Window not set',
    metricLabel: 'Change vs previous period',
    metricValue: null,
  },
  {
    id: 'competitor',
    direction: 'Market Shift',
    area: 'Competitor',
    headline: 'Competitor activity signal',
    window: 'Window not set',
    metricLabel: 'Signal strength',
    metricValue: null,
  },
];

const TONE: Record<string, string> = {
  Degraded: 'text-maa-warning',
  Improved: 'text-maa-success',
  'Market Shift': 'text-maa-violet-text',
};

export default function WhatChangedPage() {
  return (
    <div className="maa-on flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-7">
        <ScreenHeader
          system="INTELLIGENCE SYSTEM"
          route="/what-changed"
          title="What changed"
          showLanguageToggle={false}
        />

        <MaaCard as="section" className="flex flex-wrap items-center gap-3">
          <FigureNote kind="not-connected" prefix="CHANGE DETECTION" />
          <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
            No change-detection service is wired to this workspace. The structure below is
            live, but every value reads <NotComputed className="text-white" /> because
            nothing has been computed — these are not zeroes, and they are not hidden
            failures.
          </p>
        </MaaCard>

        <div className="grid grid-cols-[2fr_1fr] gap-5 maa-lg:grid-cols-1">
          <ul className="flex flex-col gap-4">
            {CHANGE_SLOTS.map((c, i) => (
              <MaaCard as="li" key={c.id} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em]">
                    <span className={TONE[c.direction] ?? 'text-maa-55'}>{c.direction}</span>
                    <span className="text-maa-38"> · {c.area}</span>
                  </p>
                  <span className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                    {c.window}
                  </span>
                </div>

                <h2 className="font-sora text-[17px] text-white">{c.headline}</h2>

                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                    {c.metricLabel}
                  </span>
                  <span className="font-sora text-[22px] font-light text-white">
                    {c.metricValue === null ? <NotComputed /> : c.metricValue}
                  </span>
                </div>

                <FigureNote kind="not-computed" />

                {i === 0 ? (
                  <div className="mt-1 flex flex-wrap gap-2.5">
                    <MaaButton variant="cta" size="sm" href="/market-opportunity">
                      See the recommended move
                    </MaaButton>
                    <MaaButton variant="ghost" size="sm" href="/chat">
                      Ask why
                    </MaaButton>
                  </div>
                ) : null}
              </MaaCard>
            ))}
          </ul>

          <div className="flex flex-col gap-4">
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Net effect on forecast
              </h2>
              <p className="font-sora text-[22px] font-light text-white">
                <NotComputed />
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Combining these changes into a forecast delta requires both a change feed
                and a forecast model. Neither is connected.
              </p>
              <FigureNote kind="not-connected" />
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Quiet areas
              </h2>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Areas with no detected movement would be listed here. With no detector
                running, silence here means &ldquo;not measured&rdquo;, not
                &ldquo;nothing happened&rdquo; — an important distinction.
              </p>
              <FigureNote kind="not-connected" />
            </MaaCard>
          </div>
        </div>
      </div>
    </div>
  );
}
