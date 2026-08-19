import * as React from 'react';
import { MaaButton, MaaCard, FigureNote, SteppedTimeline, NotComputed } from '@/components/maa';
import type { TimelineStep } from '@/components/maa';

/**
 * /initialize — step 6 of the onboarding wizard (full-bleed, no sidebar).
 *
 * TRUTHFULNESS NOTE (SCREEN_EXTRACTION.md §03, §08, §10)
 * ------------------------------------------------------
 * Every value on this screen is demonstration content carried over from the
 * design handoff. There is NO backend behind any of it: no build job, no
 * progress stream, no ingestion counters, no model invocation. The design
 * dramatises "brand brain construction"; the application does not perform it.
 *
 * So this screen deliberately does NOT present itself as live build progress.
 * The step states, the 64%, the two input counts and the model line each
 * render beside a FigureNote so a reader can never mistake them for measured
 * state. Do not remove those chips to make the screen "look finished" — that
 * is precisely the case the project's truthfulness rule exists to prevent.
 * No numbers beyond those in the source spec have been invented here.
 */

export const metadata = {
  title: 'Initialising your brand brain · Marketing As Art',
};

/** Demonstration sequence from the design. Not a live job state machine. */
const STEPS: TimelineStep[] = [
  {
    id: 'data-structured',
    label: 'Data structured',
    detail: 'Design-stage state. Not produced by a running process.',
    state: 'done',
  },
  {
    id: 'signals-ingested',
    label: 'Signals ingested',
    detail: 'Design-stage state. Not produced by a running process.',
    state: 'done',
  },
  {
    id: 'reasoning',
    label: 'Reasoning over the market',
    detail: 'Progress value below is fixed demonstration content — it does not advance.',
    state: 'running',
    progressPercent: 64,
  },
  {
    id: 'insights',
    label: 'First insights formed',
    state: 'pending',
  },
  {
    id: 'personalised',
    label: 'Dashboard personalised',
    state: 'pending',
  },
];

/** Figures quoted verbatim from the design source. None are computed. */
const FIGURES = [
  { value: '42', unit: 'brand inputs' },
  { value: '18,402', unit: 'events' },
];

/** Hub-and-spoke node labels from the design. */
const NODES = [
  { label: 'Commerce', x: 250, y: 46 },
  { label: 'Campaigns', x: 430, y: 150 },
  { label: 'Behaviour', x: 430, y: 350 },
  { label: 'Competitors', x: 250, y: 454 },
  { label: 'Voice of Customer', x: 70, y: 350 },
  { label: 'Market', x: 70, y: 150 },
];

const CENTER = { x: 250, y: 250 };

/**
 * Animation is expressed purely as CSS keyframes (no setInterval / rAF), so
 * the global `prefers-reduced-motion: reduce` rule in globals.css — which
 * clamps every animation to 0.01ms — disables all of it automatically.
 */
const SVG_ANIMATION_CSS = `
@keyframes maa-init-halo { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes maa-init-converge { from { stroke-dashoffset: 220; } to { stroke-dashoffset: 0; } }
@keyframes maa-init-breathe { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.9; } }
.maa-init-halo {
  transform-origin: 250px 250px;
  animation: maa-init-halo 42s linear infinite;
}
.maa-init-spoke {
  stroke-dasharray: 220;
  animation: maa-init-converge 3.6s ease-in-out infinite;
}
.maa-init-node-glow { animation: maa-init-breathe 4.5s ease-in-out infinite; }
`;

export default function InitializePage() {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-maa-bg text-white">
      {/* Ambient wash + grid texture (decorative) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage:
            'radial-gradient(60% 45% at 18% 12%, rgba(232,176,75,0.16), transparent 70%), radial-gradient(55% 45% at 84% 8%, rgba(139,92,246,0.14), transparent 72%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      <style dangerouslySetInnerHTML={{ __html: SVG_ANIMATION_CSS }} />

      <main className="maa-on relative z-10 mx-auto w-full max-w-[1400px] px-8 py-14 maa-md:px-5 maa-sm:px-4 maa-sm:py-10">
        <header className="mb-10 max-w-[720px]">
          <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-maa-45">
            Onboarding · Step 6 of 6
          </p>
          <h1 className="mt-3 font-sora text-3xl font-semibold tracking-wide text-white maa-sm:text-2xl">
            Building your brand brain
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-maa-62">
            This screen previews how Marketing As Art will assemble your brand intelligence.
            Nothing on this page is connected to a running build yet — every state and figure
            below is demonstration content from the design, shown so you can see the shape of
            the finished experience.
          </p>
        </header>

        {/* 2-column, collapsing to 1 column on mobile */}
        <div className="grid grid-cols-2 items-start gap-8 maa-lg:grid-cols-1">

          {/* LEFT — progress list + figures + CTA */}
          <div className="flex flex-col gap-6">
            <MaaCard as="section" className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-sora text-sm font-medium text-white">
                  Construction sequence
                </h2>
                <FigureNote kind="not-connected" prefix="ALL STEP STATES + 64%" />
              </div>

              <p className="text-[12px] leading-relaxed text-maa-55">
                These five states — including the running step and its 64% bar — are fixed
                design content. They do not reflect a real job, do not advance over time,
                and are not read from any service.
              </p>

              <SteppedTimeline steps={STEPS} />
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-sora text-sm font-medium text-white">
                  Figures shown in the design
                </h2>
                <FigureNote kind="not-connected" prefix="ALL FIGURES ON THIS ROW" />
              </div>

              <ul className="grid grid-cols-2 gap-4 maa-sm:grid-cols-1">
                {FIGURES.map((f) => (
                  <li key={f.unit} className="rounded-maa-control border border-maa p-4">
                    <p className="font-sora text-2xl text-maa-accent-light">{f.value}</p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                      {f.unit}
                    </p>
                  </li>
                ))}
              </ul>

              <p className="text-[12px] leading-relaxed text-maa-55">
                Placeholder counts from the design source. No ingestion has run, so the real
                values are <NotComputed />.
              </p>

              <div className="flex flex-col gap-2 rounded-maa-control border border-maa p-4">
                <FigureNote kind="not-connected" prefix="MODEL LINE" className="self-start" />
                <p className="font-mono text-[11px] leading-relaxed text-maa-62">
                  <span className="text-maa-cyan">deepseek-v4-pro</span> comparing three
                  competitors across eight dimensions
                </p>
                <p className="text-[12px] leading-relaxed text-maa-55">
                  Copy from the design. No model has been invoked from this screen and no
                  comparison has been produced.
                </p>
              </div>
            </MaaCard>

            <div className="flex flex-wrap items-center gap-3">
              <MaaButton variant="cta" size="md" href="/war-room">
                Enter my intelligence dashboard
              </MaaButton>
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-38">
                Available now — no build to wait for
              </span>
            </div>
          </div>

          {/* RIGHT — Brand Brain diagram */}
          <MaaCard as="section" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-sora text-sm font-medium text-white">Brand brain</h2>
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                Illustrative diagram
              </span>
            </div>

            <BrandBrainDiagram />

            <p className="text-[12px] leading-relaxed text-maa-55">
              An illustration of the six input categories the platform is designed to draw
              on. It depicts intended structure, not connected data sources.
            </p>
          </MaaCard>
        </div>
      </main>
    </div>
  );
}

function BrandBrainDiagram() {
  return (
    <svg
      viewBox="0 0 500 500"
      role="img"
      aria-label="Brand brain diagram: six input categories — Commerce, Campaigns, Behaviour, Competitors, Voice of Customer and Market — arranged in a ring with lines converging on a central Brand Brain node."
      className="h-auto w-full"
    >
      <title>
        Brand brain: six category nodes converging on a central brand brain node
      </title>

      <g aria-hidden="true">
        {/* slow-spinning halo */}
        <g className="maa-init-halo">
          <circle
            cx={250}
            cy={250}
            r={170}
            fill="none"
            stroke="rgba(232,176,75,0.28)"
            strokeWidth={1}
            strokeDasharray="6 14"
          />
          <circle
            cx={250}
            cy={250}
            r={205}
            fill="none"
            stroke="rgba(139,92,246,0.22)"
            strokeWidth={1}
            strokeDasharray="2 22"
          />
        </g>

        {/* spokes */}
        {NODES.map((n, i) => (
          <line
            key={`spoke-${n.label}`}
            x1={n.x}
            y1={n.y}
            x2={CENTER.x}
            y2={CENTER.y}
            stroke="rgba(232,176,75,0.35)"
            strokeWidth={1}
            className="maa-init-spoke"
            style={{ animationDelay: `${i * 0.45}s` }}
          />
        ))}

        {/* category nodes */}
        {NODES.map((n, i) => (
          <g key={n.label}>
            <circle
              cx={n.x}
              cy={n.y}
              r={16}
              fill="rgba(255,255,255,0.03)"
              stroke="rgba(232,176,75,0.5)"
              strokeWidth={1}
            />
            <circle
              cx={n.x}
              cy={n.y}
              r={4}
              fill="rgba(232,176,75,0.9)"
              className="maa-init-node-glow"
              style={{ animationDelay: `${i * 0.6}s` }}
            />
            <text
              x={n.x}
              y={n.y + 34}
              textAnchor="middle"
              fill="rgba(255,255,255,0.62)"
              fontSize={12}
              fontFamily="var(--font-sora), sans-serif"
            >
              {n.label}
            </text>
          </g>
        ))}

        {/* central node */}
        <circle
          cx={CENTER.x}
          cy={CENTER.y}
          r={58}
          fill="rgba(232,176,75,0.06)"
          stroke="rgba(232,176,75,0.75)"
          strokeWidth={1.5}
        />
        <text
          x={CENTER.x}
          y={CENTER.y - 4}
          textAnchor="middle"
          fill="rgba(255,255,255,0.92)"
          fontSize={15}
          letterSpacing="2"
          fontFamily="var(--font-sora), sans-serif"
        >
          BRAND
        </text>
        <text
          x={CENTER.x}
          y={CENTER.y + 18}
          textAnchor="middle"
          fill="rgba(255,255,255,0.92)"
          fontSize={15}
          letterSpacing="2"
          fontFamily="var(--font-sora), sans-serif"
        >
          BRAIN
        </text>
      </g>
    </svg>
  );
}
