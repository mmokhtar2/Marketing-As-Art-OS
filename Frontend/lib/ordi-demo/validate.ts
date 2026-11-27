// What a stored sample must say before the demo may show it. lib/ordi-demo/index.ts runs this when it is loaded, and
// the demo pages are prerendered, so a sample that fails stops `next build`.
import type { DemoSample } from './types';
import { causalTerms, earned } from './wording';

export const SYNTHETIC_LABEL = 'SYNTHETIC DEMO DATA';
// Written by ordi/capabilities/causal/solve.py; a test fails if the two drift.
export const UNMEASURED_LIMIT = 'Whether an unmeasured factor explains part of the difference is not known.';

const isObject = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const isTextList = (v: unknown) => Array.isArray(v) && v.every((line) => typeof line === 'string');

// Keys that hold the user's own names, as in ordi/core/wording.py.
const NAMES = new Set(['treatment', 'outcome', 'covariate', 'column', 'covariates_used']);

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (isObject(value)) return Object.entries(value).flatMap(([k, v]) => (NAMES.has(k) ? [] : strings(v)));
  return [];
}

export function sampleProblems(sample: unknown): string[] {
  if (!isObject(sample) || !isObject(sample.result)) return ['no result'];
  const r = sample.result;
  const problems: string[] = [];
  const need = (ok: unknown, what: string) => { if (!ok) problems.push(what); };

  need(sample.label === SYNTHETIC_LABEL, `label is not "${SYNTHETIC_LABEL}"`);
  for (const key of ['job_id', 'capability', 'industry', 'status', 'provenance']) need(isText(r[key]), `${key} is missing`);
  need(isObject(r.inputs) && typeof r.inputs.row_count === 'number', 'inputs are missing');
  need(isObject(r.method) && isText(r.method.name) && isText(r.method.version), 'method name or version is missing');
  need(isText(r.method?.solver_status), 'method.solver_status is missing');

  const u = r.uncertainty;
  need(
    isObject(u) &&
      (Boolean(u.intervals?.length) || Boolean(u.scenarios?.length) ||
        typeof u.n_samples === 'number' || typeof u.seed === 'number'),
    'uncertainty is missing',
  );
  need(isObject(r.outputs), 'outputs are missing');
  for (const key of ['assumptions', 'constraints', 'unknowns']) need(isTextList(r[key]), `${key} are missing`);
  need(
    isObject(r.data_sufficiency) && isText(r.data_sufficiency.level) && Array.isArray(r.data_sufficiency.checks),
    'data_sufficiency is missing',
  );
  need(typeof r.fallback_used === 'boolean', 'fallback_used is missing');
  need(isText(r.explanation), 'explanation is missing');

  if (r.capability === 'causal') {
    need(Array.isArray(r.unknowns) && r.unknowns.includes(UNMEASURED_LIMIT), 'the unmeasured factor limit is missing');
  }
  if (r.capability === 'causal' && r.outputs?.claim === 'causal') {
    need(earned(r), 'the causal claim is not earned: a check or the data gate did not pass');
  }
  if (!earned(r)) {
    const terms = strings([r.assumptions, r.constraints, r.unknowns, r.outputs, r.data_sufficiency, r.explanation])
      .flatMap(causalTerms);
    need(!terms.length, `causal wording on a result that did not earn it: ${terms.join(', ')}`);
  }
  return problems;
}

export function assertSample(sample: unknown, name: string): DemoSample {
  const problems = sampleProblems(sample);
  if (problems.length) throw new Error(`ORDI demo sample "${name}" cannot be shown: ${problems.join('; ')}`);
  return sample as DemoSample;
}
