// What a stored sample must say before the demo may show it. lib/ordi-demo/index.ts runs this when it is loaded, and
// the demo pages are prerendered, so a sample that fails stops `next build`.
import type { DemoSample } from './types';
import { whatIfProblems } from './what-if';
import { causalTerms, earned, framingTerms } from './wording';

export const SYNTHETIC_LABEL = 'SYNTHETIC DEMO DATA';
// Written by ordi/capabilities/causal/solve.py; a test fails if the two drift.
export const UNMEASURED_LIMIT = 'Whether an unmeasured factor explains part of the difference is not known.';

// ordi/core/comparison.py; a test fails if the two drift.
export const SIMPLE_RULE_LABEL = 'vs a simple rule';
export const STANCES = ['conservative', 'balanced', 'aggressive'];
export const SIMPLE_RULES = ['proportional split', 'first-fit', 'nearest-neighbour'];
const OPTIMISATION = ['allocate', 'schedule', 'route'];

const isObject = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6, 1e-7 * Math.max(Math.abs(a), Math.abs(b)));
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

/** A re-solve either has a plan, with its figures, or says why it has none and carries no figure. */
function runOk(run: any): boolean {
  if (!isObject(run)) return false;
  if (run.status === 'succeeded') {
    return isText(run.solver_status) && isNumber(run.objective) && isNumber(run.items_changed) &&
      run.plan_changed === run.items_changed > 0;
  }
  return ['infeasible', 'failed', 'insufficient_data', 'not_applied'].includes(run.status) &&
    run.objective === null && run.plan_changed === null && run.items_changed === null;
}

function comparisonProblems(r: Record<string, any>): string[] {
  const c = r.comparison;
  if (!isObject(c) || !isObject(c.baseline) || !isObject(c.sensitivity) || !Array.isArray(c.stances)) {
    return ['the comparison is incomplete'];
  }
  const problems: string[] = [];
  const need = (ok: unknown, what: string) => { if (!ok) problems.push(what); };
  need(OPTIMISATION.includes(r.capability) && r.status === 'succeeded',
    'a comparison belongs to a succeeded allocation, schedule or route');
  need(c.dataset_hash === r.inputs?.dataset_hash, 'the comparison was made on other data');
  need(c.provenance === 'model_generated', 'the comparison provenance is missing');
  const own = r.capability === 'route' ? r.outputs?.totals?.objective : r.outputs?.objective?.value;

  const b = c.baseline;
  need(b.label === SIMPLE_RULE_LABEL, `the baseline label is not "${SIMPLE_RULE_LABEL}"`);
  need(SIMPLE_RULES.includes(b.rule) && isText(b.rule_description), 'the simple rule is not described');
  need(isText(b.computed_by) && isText(b.checked_by) && b.provenance === 'model_generated',
    'the baseline provenance is missing');
  need(isNumber(b.ordi_objective) && isNumber(own) && close(b.ordi_objective, own),
    'the compared objective is not the objective of this result');
  if (b.status === 'feasible') {
    const gain = b.sense === 'maximize' ? b.ordi_objective - b.baseline_objective : b.baseline_objective - b.ordi_objective;
    need(isNumber(b.baseline_objective) && isNumber(b.improvement) && close(b.improvement, gain),
      'the improvement does not equal the difference of the two objectives');
  } else {
    need(['incomplete', 'not_applicable'].includes(b.status) && b.baseline_objective === null &&
      b.improvement === null && b.improvement_percent === null, 'a rule without a plan carries an objective');
  }

  need(c.stances.map((s: any) => s?.name).join() === STANCES.join(), 'the three stances are not all there');
  need(c.stances.every((s: any) => isText(s?.description) && runOk(s.run)), 'a stance run is malformed');

  const s = c.sensitivity;
  const inputs: any[] = Array.isArray(s.inputs) ? s.inputs : [];
  const runs = inputs.flatMap((i) => [i?.down?.run, i?.up?.run]);
  need(inputs.length > 0 && runs.every(runOk), 'the sensitivity runs are missing or malformed');
  const solved = runs.filter((run) => run?.status !== 'not_applied');
  const changed = solved.filter((run) => run?.plan_changed === true).length;
  need(s.inputs_count === inputs.length && s.runs === solved.length && s.changed_runs === changed &&
    s.not_applied_runs === runs.length - solved.length &&
    s.unsolved_runs === solved.filter((run) => run?.status !== 'succeeded').length &&
    s.plan_changes === changed > 0, 'the sensitivity counts do not match its runs');
  need(isNumber(s.objective_low) && isNumber(s.objective_high) && isNumber(own) &&
    s.objective_low - 1e-6 <= own && own <= s.objective_high + 1e-6 &&
    solved.every((run) => run?.objective === null ||
      (s.objective_low - 1e-6 <= run?.objective && run?.objective <= s.objective_high + 1e-6)),
    'the objective range does not hold every run');
  return problems;
}

function summaryProblems(summary: unknown): string[] {
  const whole = isObject(summary) && ['shows', 'decide', 'check'].every(
    (part) => isTextList(summary[part]) && summary[part].length > 0 && summary[part].every(isText));
  return whole ? [] : ['the plain summary needs what it shows, what to decide and what to check'];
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
  // A refusal is the one result with nothing to be uncertain about: it must carry no output at all.
  const refused = r.status === 'insufficient_data';
  need(isObject(r.outputs), 'outputs are missing');
  if (refused) {
    need(isObject(r.outputs) && Object.keys(r.outputs).length === 0, 'a refusal carries outputs');
    need(r.method?.solver_status === null, 'a refusal states a solver status');
    need(r.data_sufficiency?.level === 'insufficient', 'a refusal is not graded insufficient');
    need(Array.isArray(r.unknowns) && r.unknowns.length > 0, 'a refusal does not say what is missing');
  } else {
    need(isText(r.method?.solver_status), 'method.solver_status is missing');
    const u = r.uncertainty;
    need(
      isObject(u) &&
        (Boolean(u.intervals?.length) || Boolean(u.scenarios?.length) ||
          typeof u.n_samples === 'number' || typeof u.seed === 'number'),
      'uncertainty is missing',
    );
  }
  for (const key of ['assumptions', 'constraints', 'unknowns']) need(isTextList(r[key]), `${key} are missing`);
  need(
    isObject(r.data_sufficiency) && isText(r.data_sufficiency.level) && Array.isArray(r.data_sufficiency.checks),
    'data_sufficiency is missing',
  );
  need(typeof r.fallback_used === 'boolean', 'fallback_used is missing');
  need(isText(r.explanation), 'explanation is missing');

  if (r.comparison !== undefined && r.comparison !== null) problems.push(...comparisonProblems(r));
  if (r.plain_summary !== undefined && r.plain_summary !== null) problems.push(...summaryProblems(r.plain_summary));
  const framed = strings([r.comparison, r.plain_summary, r.explanation, r.assumptions, r.unknowns]).flatMap(framingTerms);
  need(!framed.length, `a comparison against the reader's own process: ${framed.join(', ')}`);

  if (sample.what_if !== undefined && sample.what_if !== null) {
    problems.push(...whatIfProblems(sample.what_if, r.inputs?.dataset_hash));
    const said = strings(sample.what_if);
    need(!said.flatMap(framingTerms).length, "a what-if run is compared with the reader's own process");
    const claimed = said.flatMap(causalTerms);
    need(!claimed.length, `causal wording in the what-if runs: ${claimed.join(', ')}`);
  }

  if (r.capability === 'causal' && !refused) {
    need(Array.isArray(r.unknowns) && r.unknowns.includes(UNMEASURED_LIMIT), 'the unmeasured factor limit is missing');
  }
  if (r.capability === 'causal' && r.outputs?.claim === 'causal') {
    need(earned(r), 'the causal claim is not earned: a check or the data gate did not pass');
  }
  if (!earned(r)) {
    const terms = strings([r.assumptions, r.constraints, r.unknowns, r.outputs, r.data_sufficiency, r.explanation,
      r.comparison, r.plain_summary]).flatMap(causalTerms);
    need(!terms.length, `causal wording on a result that did not earn it: ${terms.join(', ')}`);
  }
  return problems;
}

export function assertSample(sample: unknown, name: string): DemoSample {
  const problems = sampleProblems(sample);
  if (problems.length) throw new Error(`ORDI demo sample "${name}" cannot be shown: ${problems.join('; ')}`);
  return sample as DemoSample;
}
