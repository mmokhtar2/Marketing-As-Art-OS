'use client';

import { PRODUCT_NAME } from "@/lib/brand";
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { MaaButton, MaaCard, FigureNote, SteppedTimeline, NotComputed } from '@/components/maa';
import type { TimelineStep } from '@/components/maa';
import { backendGet, backendPost, describeBackendError } from '@/lib/api/backend';

/**
 * /initialize — step 6 of the onboarding wizard (full-bleed, no sidebar).
 *
 * 2026-09-13 — THIS SCREEN NOW RUNS A REAL BUILD.
 * ----------------------------------------------
 * It previously rendered a hardcoded five-step array with
 * "Reasoning over the market — RUNNING" and a fixed 64% bar. Nothing was
 * running: the step literally could not advance, and the dashboard that
 * followed was empty because no analysis had ever been produced. The copy
 * disclosed this, but a user reasonably read it as a live build and waited.
 *
 * The screen now starts POST /api/onboarding/build and polls
 * GET /api/onboarding/build/{job_id}. Every step state comes from the job.
 *
 * Truthfulness rule (§9) still governs everything here: a step that fails
 * says so and produces nothing. Counters show what the build reported or
 * NOT COMPUTED — never a design placeholder. Do not reintroduce fixed
 * figures to make the screen look busy.
 */

/** Step ids and labels must match ONBOARDING_BUILD_STEPS in the backend. */
const STEP_LABELS: { id: string; label: string }[] = [
  { id: 'brand_dna',          label: 'Brand DNA analysed' },
  { id: 'swot',               label: 'Competitive position mapped' },
  { id: 'personas',           label: 'Audience personas built' },
  { id: 'market_opportunity', label: 'Market opportunity scored' },
  { id: 'dashboard',          label: 'Dashboard personalised' },
];

type JobStep = { id: string; label: string; state: 'pending' | 'running' | 'done' | 'failed'; error?: string | null };
type JobStatus = {
  status: 'running' | 'done' | 'error';
  steps: JobStep[];
  error?: string | null;
  result?: { produced: string[]; failed: string[]; brand_inputs: number } | null;
};

const idleSteps = (): TimelineStep[] =>
  STEP_LABELS.map((s) => ({ id: s.id, label: s.label, state: 'pending' as const }));

/** A failed step has no TimelineStep state of its own; show it pending + detail. */
const toTimeline = (steps: JobStep[]): TimelineStep[] =>
  steps.map((s) => ({
    id: s.id,
    label: s.label,
    state: s.state === 'failed' ? 'pending' : s.state,
    detail: s.state === 'failed' ? `Not produced — ${s.error || 'step failed'}` : undefined,
  }));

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
  const router = useRouter();
  const [steps, setSteps] = React.useState<TimelineStep[]>(idleSteps());
  const [phase, setPhase] = React.useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [summary, setSummary] = React.useState<JobStatus['result']>(null);
  const pollRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => () => { if (pollRef.current) clearTimeout(pollRef.current); }, []);

  const startBuild = React.useCallback(async () => {
    setPhase('running');
    setError(null);
    setSummary(null);
    setSteps(idleSteps());

    // Inputs collected earlier in onboarding. Read, never invented — if the
    // brand name is missing the build cannot run and we say so.
    let brand: any = {};
    try {
      brand = JSON.parse(sessionStorage.getItem('maa_onboarding_brand') || '{}');
    } catch { brand = {}; }
    let swotCtx: any = {};
    try {
      swotCtx = JSON.parse(sessionStorage.getItem('maa_swot_data') || '{}');
    } catch { swotCtx = {}; }

    const brandName = brand.brand_name || brand.brandName || swotCtx.brand || '';
    if (!brandName) {
      setPhase('error');
      setError('No brand details found from onboarding. Go back and complete the brand step, then run this again.');
      return;
    }

    try {
      const { job_id } = await backendPost<{ job_id: string }>('/api/onboarding/build', {
        brand_name: brandName,
        industry: brand.industry || swotCtx.industry || 'General',
        target_market: brand.target_market || 'UAE/MENA',
        product_service: brand.product_service || '',
        tone: brand.tone || '',
        colors: brand.colors || '',
        competitors: Array.isArray(brand.competitors) ? brand.competitors : [],
      });

      const poll = async () => {
        try {
          const job = await backendGet<JobStatus>(`/api/onboarding/build/${job_id}`, 0);
          if (Array.isArray(job.steps)) setSteps(toTimeline(job.steps));
          if (job.status === 'running') {
            pollRef.current = setTimeout(poll, 2500);
            return;
          }
          setSummary(job.result ?? null);
          if (job.status === 'done') {
            setPhase('done');
          } else {
            setPhase('error');
            setError(job.error || 'The build failed. No brand brain was produced.');
          }
        } catch (e) {
          setPhase('error');
          setError(describeBackendError(e));
        }
      };
      pollRef.current = setTimeout(poll, 1500);
    } catch (e) {
      setPhase('error');
      setError(describeBackendError(e));
    }
  }, []);

  React.useEffect(() => { void startBuild(); }, [startBuild]);

  const partial = phase === 'done' && (summary?.failed?.length ?? 0) > 0;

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
            {PRODUCT_NAME} is analysing your brand and assembling the intelligence your
            dashboard runs on. Each step below reflects the actual job — a step that fails
            says so and produces nothing rather than filling the gap.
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
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                  {phase === 'running' ? 'Build running' :
                   phase === 'done' ? (partial ? 'Completed with gaps' : 'Build complete') :
                   phase === 'error' ? 'Build failed' : 'Starting'}
                </span>
              </div>

              <SteppedTimeline steps={steps} />

              {error && (
                <div role="alert" className="rounded-maa-control border border-maa-warning bg-[rgba(224,138,74,0.10)] px-4 py-3">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-warning">
                    Build did not complete
                  </p>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-maa-72">{error}</p>
                  <div className="mt-2">
                    <MaaButton variant="ghost" size="sm" onClick={() => void startBuild()}>
                      Retry build
                    </MaaButton>
                  </div>
                </div>
              )}

              {partial && (
                <p className="text-[12px] leading-relaxed text-maa-55">
                  Some analyses could not be produced. Your dashboard will show{' '}
                  <NotComputed /> for those rather than estimated values. You can retry the
                  build at any time.
                </p>
              )}
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-4">
              <h2 className="font-sora text-sm font-medium text-white">Build output</h2>

              <ul className="grid grid-cols-2 gap-4 maa-sm:grid-cols-1">
                <li className="rounded-maa-control border border-maa p-4">
                  {typeof summary?.brand_inputs === 'number' ? (
                    <p className="font-sora text-2xl text-maa-accent-light">{summary.brand_inputs}</p>
                  ) : (
                    <p className="font-sora text-2xl text-maa-45">—</p>
                  )}
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                    brand inputs used
                  </p>
                  {typeof summary?.brand_inputs !== 'number' && (
                    <div className="mt-2"><NotComputed /></div>
                  )}
                </li>
                <li className="rounded-maa-control border border-maa p-4">
                  {summary ? (
                    <p className="font-sora text-2xl text-maa-accent-light">
                      {summary.produced.length}/{STEP_LABELS.length - 1}
                    </p>
                  ) : (
                    <p className="font-sora text-2xl text-maa-45">—</p>
                  )}
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
                    analyses produced
                  </p>
                </li>
              </ul>

              <p className="text-[12px] leading-relaxed text-maa-55">
                Counts come from the build itself. Nothing here is an estimate: an analysis
                that did not run is not counted.
              </p>
            </MaaCard>

            <div className="flex flex-wrap items-center gap-3">
              <MaaButton
                variant="cta"
                size="md"
                disabled={phase === 'running'}
                onClick={() => router.push('/interview')}
              >
                Finish my profile
              </MaaButton>
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-38">
                {phase === 'running'
                  ? 'Building — this takes a couple of minutes'
                  : phase === 'done'
                    ? (partial ? 'Ready — some panels will fill in after you connect data' : 'Ready')
                    : 'You can enter the dashboard, but it will be empty until a build succeeds'}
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
              The six input categories the platform draws on. This is a structural
              illustration, not a live view of connected data sources.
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
