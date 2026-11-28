// The result contract of ordi/core/schema.py, as far as the demo reads it.
import type { WhatIfBlock } from './what-if';

export interface DemoResult {
  job_id: string;
  capability: string;
  industry: string;
  status: string;
  inputs: { data_window: { start: string | null; end: string | null } | null; row_count: number; dataset_hash: string };
  assumptions: string[];
  constraints: string[];
  method: { name: string; version: string; solver_status: string | null };
  outputs: Record<string, any>;
  uncertainty: {
    intervals: Record<string, any>[] | null;
    scenarios: Record<string, any>[] | null;
    n_samples: number | null;
    seed: number | null;
  };
  data_sufficiency: { level: string; checks: { name: string; passed: boolean; detail: string }[] };
  fallback_used: boolean;
  unknowns: string[];
  provenance: string;
  explanation: string;
  /** Allocations, schedules and routes only. Results stored before these two blocks existed have neither. */
  comparison?: DemoComparison | null;
  plain_summary?: { shows: string[]; decide: string[]; check: string[] } | null;
}

/** One re-solve of the same problem with changed inputs. */
export interface DemoRun {
  status: string;
  solver_status: string | null;
  objective: number | null;
  plan_changed: boolean | null;
  items_changed: number | null;
}

export interface DemoApplied { target: string; operation: string; amount: number; values_changed: number }

/** ordi/core/comparison.py: the same problem under a simple rule, three stances and changed inputs. */
export interface DemoComparison {
  dataset_hash: string;
  items_total: number;
  baseline: {
    label: string;
    rule: string;
    rule_description: string;
    status: string;
    sense: string;
    ordi_objective: number;
    baseline_objective: number | null;
    improvement: number | null;
    improvement_percent: number | null;
    unmet: number;
    computed_by: string;
    checked_by: string;
    provenance: string;
  };
  stances: { name: string; description: string; changes: DemoApplied[]; run: DemoRun }[];
  sensitivity: {
    step_percent: number;
    inputs: { name: string; down: { changes: DemoApplied[]; run: DemoRun }; up: { changes: DemoApplied[]; run: DemoRun } }[];
    inputs_count: number;
    runs: number;
    changed_runs: number;
    unsolved_runs: number;
    not_applied_runs: number;
    plan_changes: boolean;
    objective_low: number;
    objective_high: number;
  };
  provenance: string;
}

export interface DemoSample {
  label: string;
  result: DemoResult;
  /** The value built into the generated data of a treatment study. */
  planted_effect?: number;
  /** One decision model of each industry also stores runs solved ahead of time for the What-If tab. */
  what_if?: WhatIfBlock | null;
}

export interface DemoEntry {
  /** File name without .json: <industry>__<model>. */
  id: string;
  model: string;
  title: string;
  sample: DemoSample;
}
