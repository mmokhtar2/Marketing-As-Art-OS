import * as React from 'react';

/**
 * PipelineStrip — the fixed 5-stage conceptual rail (§02).
 *
 * DATA → SIGNAL → INSIGHT → RECOMMENDATION → DECISION, shown on `intel`,
 * `strategy` and `oppdetail`. Stages already reached render in amber with a
 * connected line; stages not reached render dim.
 *
 * §02 flags "BACKEND CONTRACT REQUIRED" for what field actually drives which
 * stage is reached — so `reachedThrough` is a plain prop here and screens pass
 * a literal until a real pipeline-state contract exists. It is deliberately
 * not defaulted to "all reached", which would imply a live pipeline.
 */
export const PIPELINE_STAGES = [
  'DATA',
  'SIGNAL',
  'INSIGHT',
  'RECOMMENDATION',
  'DECISION',
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export function PipelineStrip({
  reachedThrough,
  className = '',
}: {
  /** Inclusive — the last stage considered reached. */
  reachedThrough: PipelineStage;
  className?: string;
}) {
  const reachedIndex = PIPELINE_STAGES.indexOf(reachedThrough);

  return (
    <ol
      className={`flex flex-wrap items-center gap-x-2 gap-y-2 ${className}`}
      aria-label="Processing pipeline stage"
    >
      {PIPELINE_STAGES.map((stage, i) => {
        const reached = i <= reachedIndex;
        return (
          <li key={stage} className="flex items-center gap-2">
            <span
              className={`font-mono text-[9px] uppercase tracking-[0.16em] ${
                reached ? 'text-maa-accent-label' : 'text-maa-38'
              }`}
            >
              {stage}
            </span>
            {reached && i === reachedIndex ? (
              <span className="sr-only">(current stage)</span>
            ) : null}
            {i < PIPELINE_STAGES.length - 1 ? (
              <span
                aria-hidden="true"
                className={`h-px w-6 maa-sm:w-3 ${
                  i < reachedIndex ? 'bg-maa-accent' : 'bg-[var(--maa-border)]'
                }`}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
