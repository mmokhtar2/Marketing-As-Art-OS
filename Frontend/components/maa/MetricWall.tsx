import * as React from 'react';
import { FigureNote, NotComputed, type FigureNoteKind } from './FigureNote';

/**
 * MetricWall / MetricCell — the hairline metric grid (§02).
 *
 * Distinct from the padded `.maa-lift` card grid: this is
 * `grid-template-columns: repeat(N,1fr)` with a 1px gap over a shared border
 * colour, so the gap itself draws the hairline rule between cells. Used on
 * `dashboard` (4 cells), `kpi` (8) and `admin` (4).
 *
 * Data shape per §07: `{ label, value, valueColor?, caption }`.
 *
 * A cell with `value: null` renders the NotComputed em-dash rather than a
 * fabricated number — §08 requires preserving that "unknown" affordance.
 */
export interface MetricCellData {
  label: string;
  /** null renders as "—" (not available). Never substitute a plausible value. */
  value: string | null;
  valueTone?: 'default' | 'success' | 'warning' | 'accent' | 'violet';
  caption?: string;
  /** Disclosure chip for values with no live backend source. */
  note?: FigureNoteKind;
}

const TONE: Record<NonNullable<MetricCellData['valueTone']>, string> = {
  default: 'text-white',
  success: 'text-maa-success',
  warning: 'text-maa-warning',
  accent: 'text-maa-accent-label',
  violet: 'text-maa-violet-text',
};

export function MetricCell({
  label,
  value,
  valueTone = 'default',
  caption,
  note,
}: MetricCellData) {
  return (
    <div className="bg-maa-cell p-5">
      <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
        {label}
      </p>
      <p className={`mt-2.5 font-sora text-[26px] font-light leading-none ${TONE[valueTone]}`}>
        {value === null ? <NotComputed /> : value}
      </p>
      {caption ? (
        <p className="mt-2 text-[11px] leading-snug text-maa-55">{caption}</p>
      ) : null}
      {note ? (
        <div className="mt-2.5">
          <FigureNote kind={note} />
        </div>
      ) : null}
    </div>
  );
}

export interface MetricWallProps {
  cells: MetricCellData[];
  /** Columns at desktop width. Collapses per the §01 breakpoints. */
  columns?: 2 | 3 | 4;
  className?: string;
}

const COLS: Record<NonNullable<MetricWallProps['columns']>, string> = {
  2: 'grid-cols-2 maa-md:grid-cols-1',
  3: 'grid-cols-3 maa-md:grid-cols-1',
  4: 'grid-cols-4 maa-lg:grid-cols-2 maa-md:grid-cols-1',
};

export function MetricWall({ cells, columns = 4, className = '' }: MetricWallProps) {
  return (
    <div
      className={`grid gap-px overflow-hidden rounded-maa-card border border-maa bg-[var(--maa-border)] ${COLS[columns]} ${className}`}
    >
      {cells.map((cell) => (
        <MetricCell key={cell.label} {...cell} />
      ))}
    </div>
  );
}
