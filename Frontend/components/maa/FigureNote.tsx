import * as React from 'react';
import Link from 'next/link';

/**
 * FigureNote — says what a figure is. Sample data, forecast inputs and model
 * estimates carry a neutral chip. A missing figure shows an empty state with one
 * action; it must never be replaced by an invented number.
 */
export type FigureNoteKind =
  | 'not-connected'
  | 'local-demo'
  | 'local-simulation'
  | 'forecast-input'
  | 'not-computed'
  | 'model-estimate';

const LABELS: Partial<Record<FigureNoteKind, string>> = {
  'local-demo': 'Sample data',
  'local-simulation': 'Sample data',
  'forecast-input': 'Forecast input',
  'model-estimate': 'Model estimate',
};

/** Longer text for assistive tech — the chip alone is terse out of context. */
const DESCRIPTIONS: Partial<Record<FigureNoteKind, string>> = {
  'local-demo': 'This is sample data, not real.',
  'local-simulation': 'This is a simulation on sample data, not a real result.',
  'forecast-input': 'This value is a forecast input, not a measured result.',
  'model-estimate': 'This value is the model\u2019s judgement from the evidence given, not a measurement.',
};

/** Where an empty figure sends the user. */
const EMPTY_ACTIONS: Partial<Record<FigureNoteKind, { href: string; action: string }>> = {
  'not-connected': { href: '/settings/integrations', action: 'Connect your data' },
  'not-computed': { href: '/intelligence', action: 'Run your first analysis' },
};

const ACTION_CLASS =
  'inline-flex items-center rounded-maa-chip border border-maa px-3 py-[5px] text-[12px] leading-none text-maa-72 hover:text-white';

/** A short friendly line and one action, shown where there is no data yet. */
export function EmptyState({
  message,
  href,
  action,
  className = '',
}: {
  message?: string;
  href: string;
  action: string;
  className?: string;
}) {
  return (
    <span className={`inline-flex flex-wrap items-center justify-center gap-3 normal-case tracking-normal ${className}`}>
      {message ? <span className="text-[13px] leading-relaxed text-maa-62">{message}</span> : null}
      <Link href={href} className={ACTION_CLASS}>
        {action}
      </Link>
    </span>
  );
}

export interface FigureNoteProps {
  kind: FigureNoteKind;
  /** Optional prefix, e.g. "MARKETING AS ART INTELLIGENCE". */
  prefix?: string;
  className?: string;
}

export function FigureNote({ kind, prefix, className = '' }: FigureNoteProps) {
  const empty = EMPTY_ACTIONS[kind];
  if (empty) return <EmptyState {...empty} className={className} />;
  const label = prefix ? `${prefix} · ${LABELS[kind]}` : LABELS[kind];
  return (
    <span
      className={`inline-flex items-center rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em] text-maa-55 ${className}`}
      title={DESCRIPTIONS[kind]}
    >
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">{DESCRIPTIONS[kind]}</span>
    </span>
  );
}

/**
 * NotComputed — a field with no measured value yet. It says so in words; it is
 * never filled with a number, a zero or a dash.
 */
export function NotComputed({ className = '' }: { className?: string }) {
  return <span className={`text-[13px] font-normal normal-case tracking-normal text-maa-55 ${className}`}>Nothing here yet</span>;
}
