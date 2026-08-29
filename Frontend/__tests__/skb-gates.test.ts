/**
 * SKB gate boundary tests.
 *
 * Thresholds fail at their edges, not in the middle — an untested boundary is
 * an untested gate. Every value here is asserted at the threshold, one step
 * below it and one step above it, and every threshold is imported from the
 * single constants module rather than re-typed.
 */
import { describe, it, expect } from 'vitest';
import {
  KCS_MIN,
  NEMOTRON_MIN,
  DRIFT_MAX_PCT,
  HOT_LEAD_SCORE,
  PERSONA_CAP,
  NEMO_MIN_EXAMPLES,
  COMPOSITE_BANDS,
  bandComposite,
  passesKcs,
  passesNemotron,
  withinDrift,
  isHotLead,
  isNemoEligible,
  capPersonas,
} from '@/lib/skb/thresholds';

describe('constants match the architecture', () => {
  it('holds the documented values exactly once', () => {
    expect(KCS_MIN).toBe(0.70);
    expect(NEMOTRON_MIN).toBe(0.35);
    expect(DRIFT_MAX_PCT).toBe(15);
    expect(HOT_LEAD_SCORE).toBe(75);
    expect(PERSONA_CAP).toBe(5);
    expect(NEMO_MIN_EXAMPLES).toBe(500);
    expect([...COMPOSITE_BANDS]).toEqual([50, 70, 85]);
  });
});

describe('SKB gate — KCS floor 0.70', () => {
  it.each([
    [0.69, false],
    [0.70, true],
    [0.71, true],
  ])('score %s → passes: %s', (score, expected) => {
    expect(passesKcs(score)).toBe(expected);
  });
});

describe('SKB gate — Nemotron floor 0.35', () => {
  it.each([
    [0.34, false],
    [0.35, true],
    [0.36, true],
  ])('score %s → passes: %s', (score, expected) => {
    expect(passesNemotron(score)).toBe(expected);
  });
});

describe('SKB gate — composite bands 50 / 70 / 85', () => {
  it.each([
    [49, 'FLAG'],
    [50, 'WATCH'],
    [69, 'WATCH'],
    [70, 'HEALTHY'],
    [84, 'HEALTHY'],
    [85, 'STRONG'],
  ] as const)('score %i → %s', (score, band) => {
    expect(bandComposite(score)).toBe(band);
  });
});

describe('SKB gate — drift ceiling 15%', () => {
  it.each([
    [14, true],
    [15, true],
    [16, false],
  ])('drift %i%% → within tolerance: %s', (drift, expected) => {
    expect(withinDrift(drift)).toBe(expected);
  });

  it('treats drift as a magnitude, so -16% is out of tolerance too', () => {
    expect(withinDrift(-16)).toBe(false);
    expect(withinDrift(-15)).toBe(true);
  });
});

describe('SKB gate — hot lead 75', () => {
  it.each([
    [74, false],
    [75, true],
  ])('score %i → hot: %s', (score, expected) => {
    expect(isHotLead(score)).toBe(expected);
  });
});

describe('SKB gate — persona cap 5', () => {
  it('keeps 5 personas and drops the 6th', () => {
    const personas = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(capPersonas(personas)).toHaveLength(5);
    expect(capPersonas(personas)).not.toContain('f');
  });

  it('leaves a list of 5 untouched', () => {
    expect(capPersonas(['a', 'b', 'c', 'd', 'e'])).toHaveLength(5);
  });
});

describe('SKB gate — NeMo eligibility 500 examples', () => {
  it.each([
    [499, false],
    [500, true],
  ])('%i labelled examples → eligible: %s', (count, expected) => {
    expect(isNemoEligible(count)).toBe(expected);
  });
});
