/**
 * Read-path freshness boundary tests.
 *
 * Expired knowledge must surface as an IKP result carrying the NOT COMPUTED
 * disclosure — never as a number the reader will believe.
 */
import { describe, it, expect } from 'vitest';
import { checkFreshness, isFresh, ageInDays, partitionByFreshness } from '@/lib/skb/freshness';
import { FRESHNESS_DAYS } from '@/lib/skb/thresholds';

const NOW = Date.UTC(2026, 7, 27);
const daysAgo = (n: number) => NOW - n * 24 * 60 * 60 * 1000;

describe('validity windows match the architecture', () => {
  it('is 90 days for intelligence, 180 for market, 365 for pricing', () => {
    expect(FRESHNESS_DAYS.intelligence).toBe(90);
    expect(FRESHNESS_DAYS.market).toBe(180);
    expect(FRESHNESS_DAYS.pricing).toBe(365);
  });
});

describe.each([
  ['intelligence', 90],
  ['market', 180],
  ['pricing', 365],
] as const)('%s data expires at %i days', (kind, days) => {
  it('is fresh one day inside the window', () => {
    expect(isFresh(kind, daysAgo(days - 1), NOW)).toBe(true);
  });

  it('is still fresh exactly at the window', () => {
    expect(isFresh(kind, daysAgo(days), NOW)).toBe(true);
  });

  it('is expired one day past the window', () => {
    expect(isFresh(kind, daysAgo(days + 1), NOW)).toBe(false);
  });

  it('returns an IKP verdict with the NOT COMPUTED disclosure once expired', () => {
    const verdict = checkFreshness(kind, daysAgo(days + 1), NOW);
    expect(verdict.fresh).toBe(false);
    if (!verdict.fresh) {
      expect(verdict.disclosure).toBe('NOT COMPUTED');
      expect(verdict.ikp).toBe(true);
      expect(verdict.maxAgeDays).toBe(days);
    }
  });
});

describe('missing and malformed timestamps', () => {
  it.each([null, undefined])('treats %s as expired rather than fresh', (value) => {
    const verdict = checkFreshness('pricing', value, NOW);
    expect(verdict.fresh).toBe(false);
  });

  it('treats an unparseable date as expired, never as age 0', () => {
    expect(isFresh('market', 'not-a-date', NOW)).toBe(false);
  });

  it('never reports a negative age for a future timestamp', () => {
    expect(ageInDays(daysAgo(-10), NOW)).toBe(0);
  });
});

describe('partitioning a read result', () => {
  it('separates expired rows instead of silently shrinking the dataset', () => {
    const rows = [
      { id: 'fresh', at: daysAgo(10) },
      { id: 'edge', at: daysAgo(365) },
      { id: 'stale', at: daysAgo(400) },
    ];
    const { fresh, expired } = partitionByFreshness('pricing', rows, (r) => r.at, NOW);
    expect(fresh.map((r) => r.id)).toEqual(['fresh', 'edge']);
    expect(expired.map((r) => r.id)).toEqual(['stale']);
  });
});
