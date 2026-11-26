// The result contract of ordi/core/schema.py, as far as the demo reads it.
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
}

export interface DemoSample {
  label: string;
  result: DemoResult;
  /** The value built into the generated data of a treatment study. */
  planted_effect?: number;
}

export interface DemoEntry {
  /** File name without .json: <industry>__<model>. */
  id: string;
  model: string;
  title: string;
  sample: DemoSample;
}
