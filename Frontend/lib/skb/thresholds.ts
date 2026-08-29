/**
 * SKB governance thresholds — the single source of truth.
 *
 * Every value below is a governance boundary from the MAA-SKB architecture.
 * They are defined here exactly once. A threshold that exists in more than one
 * place will eventually diverge, and a divergent gate is worse than no gate:
 * it passes content that a reviewer believes was scored.
 *
 * Import these constants. Never re-type the numbers.
 */

/** Knowledge Confidence Score floor. Below this, generation must take the IKP. */
export const KCS_MIN = 0.7;

/** Nemotron reward-model floor for Decision Validation. */
export const NEMOTRON_MIN = 0.35;

/** Maximum tolerated drift between expected and observed behaviour, in percent. */
export const DRIFT_MAX_PCT = 15;

/** A lead at or above this score is "hot" and enters the priority queue. */
export const HOT_LEAD_SCORE = 75;

/** Maximum distinct personas retained per brand. */
export const PERSONA_CAP = 5;

/** Minimum labelled examples before a brand is eligible for NeMo fine-tuning. */
export const NEMO_MIN_EXAMPLES = 500;

/**
 * Composite band edges. A composite score is assigned the highest band whose
 * edge it meets or exceeds; below the lowest edge it is unbanded.
 */
export const COMPOSITE_BANDS = [50, 70, 85] as const;

/** Read-path validity windows, in days, by knowledge kind. */
export const FRESHNESS_DAYS = {
  intelligence: 90,
  market: 180,
  pricing: 365,
} as const;

export type KnowledgeKind = keyof typeof FRESHNESS_DAYS;

export type CompositeBand = 'FLAG' | 'WATCH' | 'HEALTHY' | 'STRONG';

/**
 * Band a composite score. Boundaries are inclusive at the lower edge:
 * 49 → FLAG, 50 → WATCH, 69 → WATCH, 70 → HEALTHY, 84 → HEALTHY, 85 → STRONG.
 */
export function bandComposite(score: number): CompositeBand {
  const [low, mid, high] = COMPOSITE_BANDS;
  if (score >= high) return 'STRONG';
  if (score >= mid) return 'HEALTHY';
  if (score >= low) return 'WATCH';
  return 'FLAG';
}

/** True when a KCS score clears the floor. At the floor is a pass. */
export function passesKcs(score: number): boolean {
  return score >= KCS_MIN;
}

/** True when a Nemotron score clears the floor. At the floor is a pass. */
export function passesNemotron(score: number): boolean {
  return score >= NEMOTRON_MIN;
}

/** True when observed drift is within tolerance. At the ceiling is within. */
export function withinDrift(driftPct: number): boolean {
  return Math.abs(driftPct) <= DRIFT_MAX_PCT;
}

/** True when a lead qualifies as hot. At the threshold qualifies. */
export function isHotLead(score: number): boolean {
  return score >= HOT_LEAD_SCORE;
}

/** True when a brand has enough labelled examples for NeMo fine-tuning. */
export function isNemoEligible(exampleCount: number): boolean {
  return exampleCount >= NEMO_MIN_EXAMPLES;
}

/** Clamp a persona list to the architectural cap. */
export function capPersonas<T>(personas: readonly T[]): T[] {
  return personas.slice(0, PERSONA_CAP);
}
