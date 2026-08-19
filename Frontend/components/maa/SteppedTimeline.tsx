import * as React from 'react';

/**
 * SteppedTimeline — the vertical stepper with a connecting line.
 *
 * §02 identifies this as one visual pattern serving two logical purposes:
 *   • `initialize` — a linear onboarding progress tracker
 *   • `strategy`   — a causal reasoning trace
 * The extraction explicitly recommends a single component parameterised by
 * content rather than two near-duplicates, which is what this is.
 *
 * Rendered as a real ordered list so the sequence is conveyed to assistive
 * tech, not just implied by vertical position.
 */
export type StepState = 'done' | 'running' | 'pending';

export interface TimelineStep {
  id: string;
  label: string;
  detail?: string;
  state: StepState;
  /** 0–100. Only meaningful while `state === 'running'`. */
  progressPercent?: number;
}

const DOT: Record<StepState, string> = {
  done: 'bg-maa-success border-maa-success',
  running: 'bg-maa-accent border-maa-accent maa-pulse',
  pending: 'bg-transparent border-[var(--maa-border-strong)]',
};

const LABEL: Record<StepState, string> = {
  done: 'text-white',
  running: 'text-maa-accent-label',
  pending: 'text-maa-45',
};

const STATE_TEXT: Record<StepState, string> = {
  done: 'DONE',
  running: 'RUNNING',
  pending: 'PENDING',
};

export function SteppedTimeline({
  steps,
  className = '',
}: {
  steps: TimelineStep[];
  className?: string;
}) {
  return (
    <ol className={`relative flex flex-col ${className}`}>
      {steps.map((step, i) => {
        const isLast = i === steps.length - 1;
        return (
          <li key={step.id} className="relative flex gap-4 pb-6 last:pb-0">
            {/* connecting line */}
            {!isLast ? (
              <span
                aria-hidden="true"
                className="absolute left-[5px] top-3 h-full w-px bg-[var(--maa-border)]"
              />
            ) : null}

            <span
              aria-hidden="true"
              className={`relative z-10 mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border ${DOT[step.state]}`}
            />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className={`font-sora text-sm ${LABEL[step.state]}`}>{step.label}</p>
                <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                  {STATE_TEXT[step.state]}
                </span>
              </div>

              {step.detail ? (
                <p className="mt-1 text-[12px] leading-relaxed text-maa-55">{step.detail}</p>
              ) : null}

              {step.state === 'running' && typeof step.progressPercent === 'number' ? (
                <div
                  className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]"
                  role="progressbar"
                  aria-valuenow={step.progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${step.label} progress`}
                >
                  <div
                    className="maa-fill h-full rounded-full bg-maa-accent"
                    style={{ width: `${step.progressPercent}%` }}
                  />
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
