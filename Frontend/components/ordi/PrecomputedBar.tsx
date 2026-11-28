// Shown above every tab: what is on the page, and why nothing can be run from it.
import React from 'react';

export const PRECOMPUTED_LABEL = 'Precomputed sample on synthetic data';
export const RUN_TOOLTIP =
  'Not available: these samples were computed in advance from synthetic data, and this page cannot run anything.';

export default function PrecomputedBar() {
  return (
    <section aria-label="About these samples" className="ordi-above mx-auto w-full max-w-5xl px-4 pb-3 pt-6">
      <div className="ordi-above flex flex-wrap items-center justify-between gap-3 rounded-maa-card border p-3">
        <p data-precomputed="" className="rounded-maa-chip border border-maa-accent-strong bg-maa-cell px-3 py-2 text-sm font-semibold">
          {PRECOMPUTED_LABEL}
        </p>
        <div className="group relative">
          {/* aria-disabled, not disabled: the button stays reachable by keyboard so its explanation can be read. */}
          <button type="button" aria-disabled="true" aria-describedby="ordi-run-why"
            className="cursor-not-allowed rounded-maa-control border border-dashed border-maa px-4 py-2 text-sm text-maa-55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
            Run Analysis
          </button>
          <p role="tooltip" id="ordi-run-why"
            className="ordi-tooltip invisible absolute left-0 top-full z-20 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-maa-chip border border-maa p-2 text-xs group-focus-within:visible group-hover:visible sm:left-auto sm:right-0">
            {RUN_TOOLTIP}
          </p>
        </div>
      </div>
    </section>
  );
}
