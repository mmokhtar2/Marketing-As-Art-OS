import * as React from 'react';

/**
 * FigureNote — the "this number is not real" disclosure chip.
 *
 * This is NOT decorative. The design source self-flags unbacked values with
 * `maa-figure-note` chips reading NOT CONNECTED / LOCAL DEMO / LOCAL
 * SIMULATION / FORECAST INPUT / NOT AVAILABLE, and SCREEN_EXTRACTION.md §08
 * and §10 both state explicitly that this disclosure must be carried into
 * production rather than silently dropped — the project's own truthfulness
 * rule prohibits fabricated performance figures reaching production UI
 * unlabelled.
 *
 * Practical rule for screen authors: if a value on screen is not sourced from
 * a live backend response, it renders next to one of these. If you find
 * yourself wanting to remove the chip to make a screen "look finished",
 * that's exactly the case the rule exists to prevent.
 */
export type FigureNoteKind =
  | 'not-connected'
  | 'local-demo'
  | 'local-simulation'
  | 'forecast-input'
  | 'not-computed'
  | 'model-estimate';

const LABELS: Record<FigureNoteKind, string> = {
  'not-connected': 'NOT CONNECTED',
  'local-demo': 'LOCAL DEMO',
  'local-simulation': 'LOCAL SIMULATION',
  'forecast-input': 'FORECAST INPUT',
  'not-computed': 'NOT AVAILABLE',
  'model-estimate': 'MODEL ESTIMATE',
};

/** Longer text for assistive tech — the chip alone is terse out of context. */
const DESCRIPTIONS: Record<FigureNoteKind, string> = {
  'not-connected': 'This value is not connected to a live data source.',
  'local-demo': 'This value is local demonstration data, not real.',
  'local-simulation': 'This value is a local simulation, not a real result.',
  'forecast-input': 'This value is a forecast input, not a measured result.',
  'not-computed': 'This value is not available: nothing has measured or computed it yet.',
  'model-estimate': 'This value is the model\u2019s judgement from the evidence given, not a measurement.',
};

export interface FigureNoteProps {
  kind: FigureNoteKind;
  /** Optional prefix, e.g. "MARKETING AS ART INTELLIGENCE". */
  prefix?: string;
  className?: string;
}

export function FigureNote({ kind, prefix, className = '' }: FigureNoteProps) {
  const label = prefix ? `${prefix} · ${LABELS[kind]}` : LABELS[kind];
  return (
    <span
      className={`inline-flex items-center rounded-maa-chip border border-maa-accent bg-[rgba(232,176,75,0.08)] px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em] text-maa-accent-label ${className}`}
      title={DESCRIPTIONS[kind]}
    >
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">{DESCRIPTIONS[kind]}</span>
    </span>
  );
}

/**
 * NotComputed — the standalone "—" affordance.
 *
 * §07/§08 are explicit that several fields (SWOT confidence, lead scores,
 * cache hit rate, forecast-error history) render an em dash rather than a
 * number, and that this "unknown" state must be preserved rather than filled
 * with a plausible fake value. Using this component instead of a bare "—"
 * keeps that intent greppable and gives screen readers something meaningful.
 */
export function NotComputed({ className = '' }: { className?: string }) {
  return (
    <span className={className}>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not available</span>
    </span>
  );
}
