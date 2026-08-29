/**
 * Read-path freshness enforcement.
 *
 * The architecture gives each knowledge kind a validity window. If that window
 * is not enforced where the data is READ, expired evidence silently feeds live
 * strategy generation — and the SKB scores keep looking healthy while the
 * underlying knowledge is stale. Expired knowledge must surface as an
 * Insufficient-Knowledge Path (IKP) result, never as degraded output.
 */
import { FRESHNESS_DAYS, type KnowledgeKind } from './thresholds';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type FreshnessVerdict =
  | { fresh: true; kind: KnowledgeKind; ageDays: number; maxAgeDays: number }
  | {
      fresh: false;
      kind: KnowledgeKind;
      ageDays: number;
      maxAgeDays: number;
      /** Render this instead of the value. Expired knowledge is not a number. */
      disclosure: 'NOT COMPUTED';
      ikp: true;
    };

/** Whole days between two instants, floored. Never negative. */
export function ageInDays(observedAt: Date | string | number, now: number): number {
  const t = observedAt instanceof Date ? observedAt.getTime() : new Date(observedAt).getTime();
  if (!Number.isFinite(t)) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor((now - t) / MS_PER_DAY));
}

/**
 * Evaluate a record against its window. `now` is required rather than read from
 * the clock so that this stays a pure function and is testable at the boundary.
 * Data exactly at the boundary is still fresh; one day past it is not.
 */
export function checkFreshness(
  kind: KnowledgeKind,
  observedAt: Date | string | number | null | undefined,
  now: number
): FreshnessVerdict {
  const maxAgeDays = FRESHNESS_DAYS[kind];
  if (observedAt === null || observedAt === undefined) {
    return { fresh: false, kind, ageDays: Number.POSITIVE_INFINITY, maxAgeDays, disclosure: 'NOT COMPUTED', ikp: true };
  }
  const ageDays = ageInDays(observedAt, now);
  if (ageDays <= maxAgeDays) return { fresh: true, kind, ageDays, maxAgeDays };
  return { fresh: false, kind, ageDays, maxAgeDays, disclosure: 'NOT COMPUTED', ikp: true };
}

/** Convenience predicate. Intelligence expires at 90 days, market at 180, pricing at 365. */
export function isFresh(
  kind: KnowledgeKind,
  observedAt: Date | string | number | null | undefined,
  now: number = Date.now()
): boolean {
  return checkFreshness(kind, observedAt, now).fresh;
}

/**
 * Filter a read result to the records still inside their window, returning both
 * halves so the caller can disclose how much was withheld rather than silently
 * shrinking the dataset.
 */
export function partitionByFreshness<T>(
  kind: KnowledgeKind,
  rows: readonly T[],
  observedAtOf: (row: T) => Date | string | number | null | undefined,
  now: number = Date.now()
): { fresh: T[]; expired: T[] } {
  const fresh: T[] = [];
  const expired: T[] = [];
  for (const row of rows) (isFresh(kind, observedAtOf(row), now) ? fresh : expired).push(row);
  return { fresh, expired };
}
