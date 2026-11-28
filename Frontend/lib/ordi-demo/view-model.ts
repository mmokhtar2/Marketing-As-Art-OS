// What the Dashboard and Decisions tabs show, derived from one stored result and from nothing else.
//
// Every number is a Fig that names where it comes from, and every stored sentence or name is a Txt that names its
// path. The components render both with that provenance, and __tests__/ordi-demo-tabs.test.ts walks the markup and
// recomputes each one from the stored sample. Words written here carry no digits.
import type { DemoEntry, DemoResult, DemoRun } from './types';
import { earned } from './wording';

/** How a rendered number follows from the stored result. Paths are relative to `sample.result`. */
export type Op =
  | 'value' // the stored number
  | 'percent' // a stored share, times one hundred
  | 'count' // the length of a stored list
  | 'min' // the smallest of the stored numbers
  | 'max' // the largest of them
  | 'key'; // the number in a stored field name, such as p95

export interface Fig { op: Op; paths: string[]; value: number; text: string }
export interface Txt { path: string; text: string }
/** A sentence: our words, stored figures and stored text, in order. */
export type Part = string | Fig | Txt;

export const isFig = (part: Part): part is Fig => typeof part !== 'string' && 'op' in part;

export function format(n: number): string {
  const size = Math.abs(n);
  const options: Intl.NumberFormatOptions = size !== 0 && size < 1
    ? { maximumSignificantDigits: 3 }
    : { maximumFractionDigits: size >= 1000 ? 1 : 2 };
  const text = new Intl.NumberFormat('en-US', options).format(n);
  return text === '-0' ? '0' : text;
}

export function resolve(result: unknown, path: string): any {
  return path.split('.').reduce((node: any, key) => (node === null || node === undefined ? node : node[key]), result);
}

/** The value of a figure, recomputed from the stored result. Throws if the result does not hold it. */
export function compute(result: unknown, op: Op, paths: string[]): number {
  const found = paths.map((path) => resolve(result, path));
  if (op === 'count') {
    if (!Array.isArray(found[0])) throw new Error(`${paths[0]} is not a list`);
    return found[0].length;
  }
  if (found.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
    throw new Error(`No stored number at ${paths.join(', ')}`);
  }
  if (op === 'min') return Math.min(...found);
  if (op === 'max') return Math.max(...found);
  if (op === 'percent') return found[0] * 100;
  if (op === 'key') return Number(paths[0].split('.').pop()!.replace(/\D/g, ''));
  return found[0];
}

/** Reads a result: every figure and stored text made here carries the path it came from. */
export function makers(result: DemoResult) {
  const fig = (path: string | string[], op: Op = 'value'): Fig => {
    const paths = Array.isArray(path) ? path : [path];
    const value = compute(result, op, paths);
    return { op, paths, value, text: format(value) };
  };
  const maybe = (path: string, op: Op = 'value'): Fig | null =>
    typeof resolve(result, path) === 'number' ? fig(path, op) : null;
  const txt = (path: string): Txt => {
    const value = resolve(result, path);
    if (typeof value !== 'string') throw new Error(`No stored text at ${path}`);
    return { path, text: value };
  };
  const list = (path: string): Txt[] => ((resolve(result, path) ?? []) as unknown[]).map((_, i) => txt(`${path}.${i}`));
  return { fig, maybe, txt, list };
}
export type Makers = ReturnType<typeof makers>;

export interface Tile { caption: Part[]; value: Fig; note: Part[] }
export interface ForecastView {
  series: Txt;
  periods: { time: Txt; point: Fig; bands: { lo: Fig; hi: Fig }[] }[];
  levels: Fig[]; // narrowest first
  low: Fig;
  high: Fig;
}
export interface AllocationView { rows: { id: Txt; value: Fig; share: number }[]; yesNo: boolean; total: Fig }
export interface TimelineView {
  lanes: { resource: Txt; blocks: { demand: Txt; start: Fig; end: Fig; left: number; width: number }[] }[];
  from: Fig;
  to: Fig;
}
export interface RouteRow { vehicle: Txt; stops: Fig; load: Fig; distance: Fig; back: Fig }
export interface RunView { state: 'changed' | 'same' | 'not applied' | 'no plan'; objective: Fig | null; items: Fig | null }
export interface StanceRow { name: Txt; description: Txt; run: RunView }
export interface BaselineView {
  label: Txt;
  rule: Txt;
  description: Txt;
  status: string;
  sense: string;
  ours: Fig;
  theirs: Fig | null;
  improvement: Fig | null;
  percent: Fig | null;
  unmet: Fig;
  /** Bar lengths from zero to one, or null when bars would mislead (a negative objective). */
  bars: { ours: number; theirs: number } | null;
}
export interface SensitivityView {
  step: Fig;
  rows: { name: Txt; down: RunView; up: RunView }[];
  runs: Fig;
  changed: Fig;
  low: Fig;
  high: Fig;
}
export interface ConstraintRow {
  name: Txt; used: Fig; sense: Txt; limit: Fig;
  state: 'at the limit' | 'within the limit' | 'outside the limit';
  rearranged: boolean; // a share rule: stored as one side minus the other, against zero
}
export interface ConstraintsView { rows: ConstraintRow[]; lines: Txt[]; missed: Txt[]; left: { stop: Txt; why: Txt }[] }
export interface SimulationView {
  metric: Txt;
  samples: Fig;
  marks: { name: Fig; value: Fig; at: number }[];
  thresholds: { name: Txt; op: Txt; limit: Fig; share: Fig }[];
  scenarios: { name: Txt; mean: Fig; change: Fig }[];
  tail: { side: Txt; level: Fig; boundary: Fig; average: Fig };
}
export interface PredictionView {
  classification: boolean;
  rows: { model: Txt; used: boolean; measures: { name: string; value: Fig }[] }[];
  testRows: Fig;
  trainRows: Fig;
  drivers: Txt[];
}
export interface TreatmentView {
  treatment: Txt;
  outcome: Txt;
  earned: boolean;
  estimate: Fig;
  low: Fig;
  high: Fig;
  level: Fig;
  plain: Fig;
  rows: Fig;
  leftOut: Fig;
  checks: { name: string; passed: boolean }[];
  scale: { low: number; at: number; high: number };
}
export interface DecisionView {
  summary: { shows: Txt[]; decide: Txt[]; check: Txt[] } | null;
  recommendation: { headline: Part[]; tradeoffs: Part[][] } | null;
  trace: {
    method: Txt; version: Txt; solver: Txt | null; status: Txt; provenance: Txt; rows: Fig; hash: Txt;
    fallback: boolean; fallbackReason: Txt | null; level: Txt;
    checks: { name: Txt; detail: Txt; passed: boolean }[];
    assumptions: Txt[]; constraints: Txt[]; unknowns: Txt[];
  };
}
export interface ViewModel {
  id: string;
  model: string;
  title: string;
  kind: string;
  refused: boolean;
  /** What was checked for this result, and nothing more. */
  checked: string;
  tile: Tile | null;
  forecast: ForecastView | null;
  allocation: AllocationView | null;
  timeline: TimelineView | null;
  routes: RouteRow[] | null;
  stances: { rows: StanceRow[]; total: Fig; unit: string } | null;
  baseline: BaselineView | null;
  constraints: ConstraintsView | null;
  sensitivity: SensitivityView | null;
  simulation: SimulationView | null;
  prediction: PredictionView | null;
  treatment: TreatmentView | null;
  decisions: DecisionView;
}

const OPTIMISATION = ['allocate', 'schedule', 'route'];
// What a changed plan is counted in, as ordi/core/summary.py words it.
const UNITS: Record<string, string> = { allocate: 'items', schedule: 'shifts or jobs', route: 'stops' };
const KINDS: Record<string, string> = {
  allocate: 'Allocation', schedule: 'Schedule', route: 'Routes', forecast: 'Forecast', simulate: 'Simulation',
  predict: 'Prediction',
};
const CHECKED: Record<string, string> = {
  optimal: 'Solved to the proven best plan for these inputs',
  time_limit_feasible: 'A plan within every constraint, not proven best',
  feasible_time_limit: 'A plan within every constraint, not proven best',
  feasible_search_budget: 'A plan within every constraint, not proven best',
  selected_by_backtest: 'Backtested on earlier periods',
  baseline_without_backtest: 'Not backtested: the history was too short',
  sampled: 'Sampled from the stated assumptions',
  validated_on_time_split: 'Validated on a later time period',
  descriptive_only: 'Observed figures only; no model',
};
const CHECK_NAMES: Record<string, string> = {
  placebo_treatment: 'shuffled treatment', random_common_cause: 'added random column', data_subset: 'subsets of the rows',
};

const objectivePath = (result: DemoResult) =>
  result.capability === 'route' ? 'outputs.totals.objective' : 'outputs.objective.value';
const senseOf = (result: DemoResult): string =>
  result.capability === 'allocate' ? result.outputs.objective.sense : 'minimize';
const better = (result: DemoResult) => (senseOf(result) === 'maximize' ? 'higher is better' : 'lower is better');
const spread = (value: number, low: number, high: number) => (high > low ? (value - low) / (high - low) : 0);

function tileOf(result: DemoResult, m: Makers): Tile | null {
  if (result.status !== 'succeeded') return null;
  const o = result.outputs;
  if (OPTIMISATION.includes(result.capability)) {
    return { caption: [`Objective, ${better(result)}`], value: m.fig(objectivePath(result)), note: [] };
  }
  if (result.capability === 'forecast') {
    const top = o.levels.length - 1;
    const level = o.levels[top];
    return {
      caption: ['Next period, ', m.txt('outputs.forecast.0.time')],
      value: m.fig('outputs.forecast.0.point'),
      note: [m.fig(`outputs.levels.${top}`), '% range ', m.fig(`outputs.forecast.0.lo_${level}`), ' to ',
        m.fig(`outputs.forecast.0.hi_${level}`)],
    };
  }
  if (result.capability === 'simulate') {
    return {
      caption: ['Median of ', m.txt('outputs.metric')],
      value: m.fig('outputs.base.percentiles.p50'),
      note: [m.fig('outputs.base.percentiles.p5', 'key'), 'th to ', m.fig('outputs.base.percentiles.p95', 'key'),
        'th percentile: ', m.fig('outputs.base.percentiles.p5'), ' to ', m.fig('outputs.base.percentiles.p95')],
    };
  }
  if (result.capability === 'predict') {
    if (!o.metrics) return null;
    const used = o.metrics.findIndex((row: any) => row.model === o.model_used);
    const classify = o.task === 'classification';
    return {
      caption: [classify ? 'Model AUC on a later time period' : 'Mean absolute error on a later time period'],
      value: m.fig(`outputs.metrics.${used}.${classify ? 'auc' : 'mae'}`),
      note: ['Model: ', m.txt('outputs.model_used'), '; later rows: ', m.fig('outputs.split.test.rows')],
    };
  }
  return {
    caption: [earned(result) ? 'Causal estimate' : 'Difference between the groups'],
    value: m.fig('outputs.estimate'),
    note: [m.fig('outputs.interval.level'), '% interval ', m.fig('outputs.interval.low'), ' to ',
      m.fig('outputs.interval.high')],
  };
}

function forecastOf(result: DemoResult, m: Makers): ForecastView {
  const o = result.outputs;
  const levels: number[] = o.levels;
  const rows: any[] = o.forecast;
  const widest = levels[levels.length - 1];
  return {
    series: m.txt('outputs.series'),
    levels: levels.map((_, i) => m.fig(`outputs.levels.${i}`)),
    periods: rows.map((_, i) => ({
      time: m.txt(`outputs.forecast.${i}.time`),
      point: m.fig(`outputs.forecast.${i}.point`),
      bands: levels.map((x) => ({ lo: m.fig(`outputs.forecast.${i}.lo_${x}`), hi: m.fig(`outputs.forecast.${i}.hi_${x}`) })),
    })),
    low: m.fig(rows.map((_, i) => `outputs.forecast.${i}.lo_${widest}`), 'min'),
    high: m.fig(rows.map((_, i) => `outputs.forecast.${i}.hi_${widest}`), 'max'),
  };
}

function allocationOf(result: DemoResult, m: Makers): AllocationView {
  const rows: { id: string; value: number }[] = result.outputs.allocation;
  const largest = Math.max(...rows.map((r) => Math.abs(r.value)), 0);
  const chosen = rows.map((r, i) => ({ ...r, i })).filter((r) => Math.abs(r.value) > 1e-9)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.i - b.i);
  const yesNo = result.outputs.problem_class === 'MIP' && chosen.every((r) => r.value === 1);
  return {
    yesNo,
    rows: chosen.map((r) => ({
      id: m.txt(`outputs.allocation.${r.i}.id`), value: m.fig(`outputs.allocation.${r.i}.value`),
      share: largest ? Math.abs(r.value) / largest : 0,
    })),
    total: m.fig('outputs.allocation', 'count'),
  };
}

function timelineOf(result: DemoResult, m: Makers): TimelineView | null {
  const all: any[] = result.outputs.assignments ?? [];
  const timed = all.map((a, i) => ({ ...a, i })).filter((a) => typeof a.start === 'number');
  if (!timed.length) return null;
  const from = m.fig(timed.map((a) => `outputs.assignments.${a.i}.start`), 'min');
  const to = m.fig(timed.map((a) => `outputs.assignments.${a.i}.end`), 'max');
  const names = [...new Set(timed.map((a) => a.resource as string))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return {
    from,
    to,
    lanes: names.map((name) => {
      const mine = timed.filter((a) => a.resource === name).sort((a, b) => a.start - b.start);
      return {
        resource: m.txt(`outputs.assignments.${mine[0].i}.resource`),
        blocks: mine.map((a) => ({
          demand: m.txt(`outputs.assignments.${a.i}.demand`), start: m.fig(`outputs.assignments.${a.i}.start`),
          end: m.fig(`outputs.assignments.${a.i}.end`), left: spread(a.start, from.value, to.value),
          width: spread(a.end, from.value, to.value) - spread(a.start, from.value, to.value),
        })),
      };
    }),
  };
}

const routesOf = (result: DemoResult, m: Makers): RouteRow[] =>
  (result.outputs.routes as unknown[]).map((_, i) => ({
    vehicle: m.txt(`outputs.routes.${i}.vehicle`), stops: m.fig(`outputs.routes.${i}.stop_count`),
    load: m.fig(`outputs.routes.${i}.load`), distance: m.fig(`outputs.routes.${i}.distance`),
    back: m.fig(`outputs.routes.${i}.return_arrival`),
  }));

function runOf(run: DemoRun, path: string, m: Makers): RunView {
  const state = run.status === 'not_applied' ? 'not applied' : run.status !== 'succeeded' ? 'no plan'
    : run.plan_changed ? 'changed' : 'same';
  return { state, objective: m.maybe(`${path}.objective`), items: m.maybe(`${path}.items_changed`) };
}

function baselineOf(result: DemoResult, m: Makers): BaselineView {
  const b = result.comparison!.baseline;
  const at = 'comparison.baseline';
  let bars = null;
  if (b.baseline_objective !== null && b.baseline_objective >= 0 && b.ordi_objective >= 0) {
    const longest = Math.max(b.baseline_objective, b.ordi_objective);
    bars = {
      ours: longest ? b.ordi_objective / longest : 0,
      theirs: longest ? b.baseline_objective / longest : 0,
    };
  }
  return {
    label: m.txt(`${at}.label`), rule: m.txt(`${at}.rule`), description: m.txt(`${at}.rule_description`),
    status: b.status, sense: b.sense, ours: m.fig(`${at}.ordi_objective`),
    theirs: m.maybe(`${at}.baseline_objective`), improvement: m.maybe(`${at}.improvement`),
    percent: m.maybe(`${at}.improvement_percent`), unmet: m.fig(`${at}.unmet`), bars,
  };
}

function constraintsOf(result: DemoResult, m: Makers): ConstraintsView {
  const o = result.outputs;
  const rows: ConstraintRow[] = result.capability !== 'allocate' ? [] : (o.constraints as any[]).map((c, i) => {
    const room = 1e-6 * Math.max(1, Math.abs(c.rhs));
    // A share rule is stored in its rearranged form, so its slack, not its sides, says whether it holds.
    const state = c.binding ? 'at the limit' : c.slack >= -room ? 'within the limit' : 'outside the limit';
    return {
      name: m.txt(`outputs.constraints.${i}.name`), used: m.fig(`outputs.constraints.${i}.activity`),
      sense: m.txt(`outputs.constraints.${i}.sense`), limit: m.fig(`outputs.constraints.${i}.rhs`), state,
      rearranged: typeof c.share_limit === 'number',
    };
  });
  return {
    rows,
    lines: m.list('constraints'),
    missed: result.capability === 'schedule' ? m.list('outputs.soft_violations') : [],
    left: result.capability === 'route' ? (o.unserved as unknown[]).map((_, i) => ({
      stop: m.txt(`outputs.unserved.${i}.stop`), why: m.txt(`outputs.unserved.${i}.detail`),
    })) : [],
  };
}

function simulationOf(result: DemoResult, m: Makers): SimulationView {
  const o = result.outputs;
  const low = o.base.percentiles.p5;
  const high = o.base.percentiles.p95;
  return {
    metric: m.txt('outputs.metric'),
    samples: m.fig('outputs.n_samples'),
    marks: ['p5', 'p25', 'p50', 'p75', 'p95'].map((p) => ({
      name: m.fig(`outputs.base.percentiles.${p}`, 'key'), value: m.fig(`outputs.base.percentiles.${p}`),
      at: spread(o.base.percentiles[p], low, high),
    })),
    thresholds: (o.thresholds as unknown[]).map((_, i) => ({
      name: m.txt(`outputs.thresholds.${i}.name`), op: m.txt(`outputs.thresholds.${i}.op`),
      limit: m.fig(`outputs.thresholds.${i}.value`), share: m.fig(`outputs.thresholds.${i}.probability`, 'percent'),
    })),
    scenarios: (o.scenarios as unknown[]).map((_, i) => ({
      name: m.txt(`outputs.scenarios.${i}.name`), mean: m.fig(`outputs.scenarios.${i}.mean`),
      change: m.fig(`outputs.scenarios.${i}.change_in_mean`),
    })),
    tail: {
      side: m.txt('outputs.tail.side'), level: m.fig('outputs.tail.level', 'percent'),
      boundary: m.fig('outputs.tail.value_at_level'), average: m.fig('outputs.tail.conditional_mean'),
    },
  };
}

function predictionOf(result: DemoResult, m: Makers): PredictionView | null {
  const o = result.outputs;
  if (!o.metrics) return null;
  const classification = o.task === 'classification';
  const measures: [string, string][] = classification
    ? [['AUC', 'auc'], ['precision-recall AUC', 'pr_auc'], ['log loss', 'log_loss']]
    : [['mean absolute error', 'mae'], ['root mean squared error', 'rmse']];
  return {
    classification,
    rows: (o.metrics as any[]).map((row, i) => ({
      model: m.txt(`outputs.metrics.${i}.model`), used: row.model === o.model_used,
      measures: measures.map(([name, key]) => ({ name, value: m.fig(`outputs.metrics.${i}.${key}`) })),
    })),
    testRows: m.fig('outputs.split.test.rows'),
    trainRows: m.fig('outputs.split.train.rows'),
    drivers: (o.drivers as unknown[]).map((_, i) => m.txt(`outputs.drivers.${i}.feature`)),
  };
}

function treatmentOf(result: DemoResult, m: Makers): TreatmentView {
  const o = result.outputs;
  const ends = [0, o.interval.low, o.interval.high, o.unadjusted.difference];
  const from = Math.min(...ends);
  const to = Math.max(...ends);
  return {
    treatment: m.txt('outputs.treatment'), outcome: m.txt('outputs.outcome'), earned: earned(result),
    estimate: m.fig('outputs.estimate'), low: m.fig('outputs.interval.low'), high: m.fig('outputs.interval.high'),
    level: m.fig('outputs.interval.level'), plain: m.fig('outputs.unadjusted.difference'),
    rows: m.fig('outputs.sample.used'), leftOut: m.fig('outputs.sample.left_out_incomplete'),
    checks: (o.refutations as any[]).map((r) => ({ name: CHECK_NAMES[r.name] ?? 'check', passed: r.passed === true })),
    scale: { low: spread(o.interval.low, from, to), at: spread(o.estimate, from, to), high: spread(o.interval.high, from, to) },
  };
}

function recommendationOf(result: DemoResult, m: Makers): DecisionView['recommendation'] {
  if (!OPTIMISATION.includes(result.capability) || result.status !== 'succeeded' || !result.comparison) return null;
  const c = result.comparison;
  const headline: Part[] = ['Recommended: the plan made from the inputs as supplied, with an objective of ',
    m.fig(objectivePath(result)), ` (${better(result)}).`];
  const tradeoffs: Part[][] = [];
  const b = baselineOf(result, m);
  if (b.improvement) {
    const word = b.improvement.value > 0 ? 'better than' : b.improvement.value < 0 ? 'worse than' : 'level with';
    tradeoffs.push(['Result ', b.label, ' (', b.rule, `): the plan is ${word} the rule. Difference `, b.improvement,
      '; the rule gives ', b.theirs!, '.']);
  } else {
    tradeoffs.push(['Result ', b.label, ' (', b.rule, '): the rule found no complete plan. Left uncovered: ', b.unmet,
      '.']);
  }
  c.stances.forEach((stance, i) => {
    if (stance.name === 'balanced') return;
    const at = `comparison.stances.${i}`;
    const run = runOf(stance.run, `${at}.run`, m);
    const label: Part[] = ['The ', m.txt(`${at}.name`), ' setting '];
    const changes: Part[] = [' What it changes: ', m.txt(`${at}.description`)];
    tradeoffs.push(run.objective && run.items
      ? [...label, 'gives an objective of ', run.objective, ' and a plan that differs in ', run.items, ' of ',
        m.fig('comparison.items_total'), ` ${UNITS[result.capability]}.`, ...changes]
      : [...label, 'found no complete plan.', ...changes]);
  });
  tradeoffs.push(['When listed inputs move down and up by ', m.fig('comparison.sensitivity.step_percent'),
    '%, the plan differs in ', m.fig('comparison.sensitivity.changed_runs'), ' of ',
    m.fig('comparison.sensitivity.runs'), ' re-solves; some differences may be ties between equally good plans.']);
  const view = constraintsOf(result, m);
  view.rows.filter((r) => r.state === 'at the limit').forEach((r) => tradeoffs.push(['The plan reaches the limit ', r.name, '.']));
  view.missed.slice(0, 3).forEach((line) => tradeoffs.push(['Not met: ', line, '.']));
  view.left.forEach((u) => tradeoffs.push(['Left out: ', u.stop, ', because ', u.why, '.']));
  if (result.method.solver_status !== 'optimal') tradeoffs.push(['The plan is not proven to be the best one.']);
  return { headline, tradeoffs };
}

function decisionsOf(result: DemoResult, m: Makers): DecisionView {
  const has = (path: string) => typeof resolve(result, path) === 'string';
  const summary = result.plain_summary
    ? {
      shows: m.list('plain_summary.shows'), decide: m.list('plain_summary.decide'), check: m.list('plain_summary.check'),
    }
    : null;
  return {
    summary,
    recommendation: recommendationOf(result, m),
    trace: {
      method: m.txt('method.name'), version: m.txt('method.version'),
      solver: has('method.solver_status') ? m.txt('method.solver_status') : null,
      status: m.txt('status'), provenance: m.txt('provenance'), rows: m.fig('inputs.row_count'),
      hash: m.txt('inputs.dataset_hash'), fallback: result.fallback_used,
      fallbackReason: has('outputs.fallback_reason') ? m.txt('outputs.fallback_reason') : null,
      level: m.txt('data_sufficiency.level'),
      checks: result.data_sufficiency.checks.map((check, i) => ({
        name: m.txt(`data_sufficiency.checks.${i}.name`), detail: m.txt(`data_sufficiency.checks.${i}.detail`),
        passed: check.passed,
      })),
      assumptions: m.list('assumptions'), constraints: m.list('constraints'), unknowns: m.list('unknowns'),
    },
  };
}

export function buildViewModel(entry: DemoEntry): ViewModel {
  const result = entry.sample.result;
  const m = makers(result);
  const refused = result.status === 'insufficient_data';
  const ok = result.status === 'succeeded';
  const is = (capability: string) => ok && result.capability === capability;
  const optimised = ok && OPTIMISATION.includes(result.capability);
  const compared = optimised && Boolean(result.comparison);
  const status = result.method.solver_status ?? '';
  return {
    id: entry.id,
    model: entry.model,
    title: entry.title,
    kind: refused ? 'Not enough data'
      : result.capability !== 'causal' ? KINDS[result.capability] ?? 'Result'
        : earned(result) ? 'Causal estimate' : 'Associational comparison',
    refused,
    checked: refused ? 'Refused by the data gate: nothing was estimated'
      : status === 'estimated_and_checked'
        ? earned(result) ? 'Data gate and three robustness checks passed' : 'Not every robustness check passed'
        : CHECKED[status] ?? 'See the solver status',
    tile: tileOf(result, m),
    forecast: is('forecast') ? forecastOf(result, m) : null,
    allocation: is('allocate') ? allocationOf(result, m) : null,
    timeline: is('schedule') ? timelineOf(result, m) : null,
    routes: is('route') ? routesOf(result, m) : null,
    stances: compared ? {
      rows: result.comparison!.stances.map((stance, i) => ({
        name: m.txt(`comparison.stances.${i}.name`), description: m.txt(`comparison.stances.${i}.description`),
        run: runOf(stance.run, `comparison.stances.${i}.run`, m),
      })),
      total: m.fig('comparison.items_total'), unit: UNITS[result.capability],
    } : null,
    baseline: compared ? baselineOf(result, m) : null,
    constraints: optimised ? constraintsOf(result, m) : null,
    sensitivity: compared ? {
      step: m.fig('comparison.sensitivity.step_percent'),
      rows: result.comparison!.sensitivity.inputs.map((input, i) => {
        const at = `comparison.sensitivity.inputs.${i}`;
        return {
          name: m.txt(`${at}.name`), down: runOf(input.down.run, `${at}.down.run`, m),
          up: runOf(input.up.run, `${at}.up.run`, m),
        };
      }),
      runs: m.fig('comparison.sensitivity.runs'), changed: m.fig('comparison.sensitivity.changed_runs'),
      low: m.fig('comparison.sensitivity.objective_low'), high: m.fig('comparison.sensitivity.objective_high'),
    } : null,
    simulation: is('simulate') ? simulationOf(result, m) : null,
    prediction: is('predict') ? predictionOf(result, m) : null,
    treatment: is('causal') ? treatmentOf(result, m) : null,
    decisions: decisionsOf(result, m),
  };
}
