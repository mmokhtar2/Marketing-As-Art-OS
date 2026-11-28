// The `what_if` block of a stored sample (ordi/core/whatif_contract.py) and how the What-If tab chooses between its
// runs. Every run was solved ahead of time: nothing here solves, estimates or interpolates.

export const WHAT_IF_LABEL = 'precomputed scenarios, not a live run';

export interface WhatIfLever {
  id: string;
  name: string;
  unit: string;
  operation: string;
  base_index: number;
  steps: { amount: number; value: number }[];
}

export interface WhatIfPoint {
  index: number;
  at: number[];
  settings: { lever: string; amount: number; value: number; values_changed: number }[];
  status: string;
  solver_status: string | null;
  objective: number | null;
  delta: { objective: number; percent: number | null } | null;
  outputs: { id: string; name: string; unit: string; value: number; delta: number | null }[];
  binding: { name: string; activity: number | null; limit: number | null; unit: string | null }[];
  room: { name: string; activity: number | null; limit: number | null; unit: string | null }[];
  conflicts: string[];
  notes: string[];
  plan: { items_total: number; items_changed: number; examples: { id: string; base: string; value: string }[] } | null;
  summary: string[];
}

export interface CapitalRun {
  id: string;
  name: string;
  description: string;
  status: string;
  solver_status: string | null;
  value: number | null;
  value_delta: number | null;
  shares: { id: string; amount: number }[];
  share_deltas: { id: string; amount: number }[];
  policy: { id: string; name: string; amount: number; minimum: number; met: boolean }[];
  meets_policy: boolean;
  summary: string[];
}

export interface CapitalDecisionBlock {
  title: string;
  total: number;
  unit: string;
  value_unit: string;
  horizon_months: number;
  note: string;
  dimensions: { id: string; name: string; value: number; floor: number; ceiling: number }[];
  runs: CapitalRun[];
  recommended: string;
  recommendation: string[];
}

export interface WhatIfBlock {
  label: string;
  model: string;
  capability: string;
  items: string;
  config_hash: string;
  dataset_hash: string;
  provenance: string;
  objective: { name: string; unit: string; sense: string };
  levers: WhatIfLever[];
  scenarios: { id: string; name: string; description: string; point: number }[];
  base_point: number;
  solves: number;
  points: WhatIfPoint[];
  capital_decision: CapitalDecisionBlock | null;
}

/** The stored step nearest to a slider's position; the lower one when it is exactly between two. */
export function nearestStep(lever: WhatIfLever, position: number): number {
  let best = 0;
  lever.steps.forEach((step, i) => {
    if (Math.abs(step.value - position) < Math.abs(lever.steps[best].value - position)) best = i;
  });
  return best;
}

export const isStored = (lever: WhatIfLever, position: number) => lever.steps.some((s) => s.value === position);

/** The step a key moves a slider to, or null if the slider does not handle the key. */
export function keyStep(current: number, key: string, count: number): number | null {
  if (key === 'ArrowRight' || key === 'ArrowUp' || key === 'PageUp') return Math.min(current + 1, count - 1);
  if (key === 'ArrowLeft' || key === 'ArrowDown' || key === 'PageDown') return Math.max(current - 1, 0);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** The stored run at these steps. The runs cover the grid in order, the second lever changing fastest. */
export function pointAt(block: WhatIfBlock, at: readonly number[]): WhatIfPoint {
  const point = block.points[at[0] * block.levers[1].steps.length + at[1]];
  if (!point || point.at[0] !== at[0] || point.at[1] !== at[1]) throw new Error(`No stored run at ${at.join(', ')}`);
  return point;
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6, 1e-7 * Math.max(Math.abs(a), Math.abs(b)));

/** What stops a stored block from being shown. The engine's contract checks more; this is what the page relies on. */
export function whatIfProblems(block: any, datasetHash: unknown): string[] {
  if (!block || typeof block !== 'object') return ['the what-if block is not a record'];
  const problems: string[] = [];
  const need = (ok: unknown, what: string) => { if (!ok && !problems.includes(what)) problems.push(what); };
  need(block.label === WHAT_IF_LABEL, `the what-if label is not "${WHAT_IF_LABEL}"`);
  need(block.provenance === 'model_generated', 'the what-if provenance is missing');
  need(block.dataset_hash === datasetHash, 'the what-if runs were made on other data');
  const levers: any[] = Array.isArray(block.levers) ? block.levers : [];
  const points: any[] = Array.isArray(block.points) ? block.points : [];
  need(levers.length === 2 && levers.every((l) => Array.isArray(l?.steps) && l.steps.length > 1 &&
    l.steps.every((s: any, i: number) => isNumber(s?.value) && (i === 0 || s.value > l.steps[i - 1].value)) &&
    isNumber(l.steps[l.base_index]?.value)), 'the what-if levers are malformed');
  if (problems.length) return problems;
  const across = levers[1].steps.length;
  need(points.length === levers[0].steps.length * across && block.solves === points.length &&
    points.every((p, i) => p?.index === i && p.at?.[0] === Math.floor(i / across) && p.at?.[1] === i % across),
    'the what-if runs do not cover the grid');
  const base = points[block.base_point];
  need(base?.status === 'succeeded', 'the Base run is missing');
  for (const p of points) {
    need(Array.isArray(p?.summary) && p.summary.length > 0, 'a what-if run has no summary');
    if (p?.status === 'succeeded') {
      need(isNumber(p.objective) && isNumber(p.delta?.objective) && isNumber(base?.objective) &&
        close(p.delta.objective, p.objective - base.objective), 'a difference from Base is wrong');
    } else {
      need(p?.objective === null && p.delta === null && p.outputs?.length === 0, 'a run without a plan carries a figure');
    }
  }
  need(Array.isArray(block.scenarios) && block.scenarios.length === 4 && block.scenarios[0]?.id === 'base' &&
    block.scenarios.every((s: any) => points[s?.point]), 'the four scenarios are not all there');
  const decision = block.capital_decision;
  if (decision) {
    const runs: any[] = Array.isArray(decision.runs) ? decision.runs : [];
    const meeting = runs.filter((r) => r?.status === 'succeeded' && r.meets_policy);
    need(runs.length >= 4 && meeting.some((r) => r.id === decision.recommended &&
      meeting.every((other) => other.value <= r.value + 1e-9)), 'the recommended allocation is not the best that meets the policy');
    need(runs.every((r) => r?.status !== 'succeeded' ||
      close(r.shares.reduce((sum: number, s: any) => sum + s.amount, 0), decision.total)),
    'an allocation does not add up to the total');
  }
  return problems;
}
