// ORDI phase 5C: the comparison, the plain summary and the refusals, as the frontend checks them.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DEMO_SAMPLES, REFUSAL_SAMPLES } from '@/lib/ordi-demo';
import {
  SIMPLE_RULES, SIMPLE_RULE_LABEL, STANCES, assertSample, sampleProblems,
} from '@/lib/ordi-demo/validate';
import { FRAMING_PATTERN, causalTerms, earned, framingTerms } from '@/lib/ordi-demo/wording';

const REPO = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(REPO, file), 'utf8').replace(/\r\n/g, '\n');
const OPTIMISATION = ['allocate', 'schedule', 'route'];

const byId = (id: string): any => JSON.parse(JSON.stringify(DEMO_SAMPLES.find((e) => e.id === id)!.sample));
const ALLOCATION = 'ecommerce_retail__stock_budget';
const optimisations = DEMO_SAMPLES.filter((e) => OPTIMISATION.includes(e.sample.result.capability));

describe('every shown sample', () => {
  it.each(DEMO_SAMPLES.map((e) => [e.id, e] as const))('%s has a plain summary in three parts', (_id, entry) => {
    const summary = entry.sample.result.plain_summary!;
    for (const part of ['shows', 'decide', 'check'] as const) expect(summary[part].length).toBeGreaterThan(0);
    if (!earned(entry.sample.result)) {
      expect([...summary.shows, ...summary.decide, ...summary.check].flatMap(causalTerms)).toEqual([]);
    }
    expect(framingTerms(JSON.stringify(entry.sample.result))).toEqual([]);
  });

  it('has a comparison exactly when it is an allocation, schedule or route', () => {
    expect(optimisations.length).toBeGreaterThan(10);
    for (const entry of DEMO_SAMPLES) {
      expect(Boolean(entry.sample.result.comparison), entry.id)
        .toBe(OPTIMISATION.includes(entry.sample.result.capability));
    }
  });

  it.each(optimisations.map((e) => [e.id, e] as const))('%s compares against a simple rule only', (_id, entry) => {
    const c = entry.sample.result.comparison!;
    expect(c.baseline.label).toBe(SIMPLE_RULE_LABEL);
    expect(c.stances.map((s) => s.name)).toEqual(STANCES);
    expect(c.stances[1].run.plan_changed).toBe(false);
    expect(c.stances[1].run.objective).toBe(c.baseline.ordi_objective);
    expect(c.sensitivity.step_percent).toBe(10);
  });

  it('shows no energy stress result that runs from zero to zero', () => {
    const outage = byId('energy_utilities__outage_stress').result;
    expect(outage.outputs.base.percentiles.p50).toBeGreaterThan(0);
    const [interval] = outage.uncertainty.intervals;
    expect(interval.upper - interval.lower).toBeGreaterThan(100);
  });
});

describe('a sample whose comparison or summary does not hold together', () => {
  const damage: [string, (s: any) => void, RegExp][] = [
    ['another label', (s) => { s.result.comparison.baseline.label = 'vs your current process'; }, /baseline label|own process/],
    ['a wrong improvement', (s) => { s.result.comparison.baseline.improvement += 1; }, /improvement/],
    ['another objective', (s) => { s.result.comparison.baseline.ordi_objective += 1; }, /objective/],
    ['a figure for a rule without a plan', (s) => { s.result.comparison.baseline.status = 'incomplete'; }, /without a plan/],
    ['no provenance', (s) => { delete s.result.comparison.baseline.computed_by; }, /provenance/],
    ['an unnamed rule', (s) => { s.result.comparison.baseline.rule = 'the old way'; }, /simple rule/],
    ['a missing stance', (s) => { s.result.comparison.stances.pop(); }, /stances/],
    ['a run without a figure', (s) => { s.result.comparison.stances[0].run.objective = null; }, /stance run/],
    ['wrong counts', (s) => { s.result.comparison.sensitivity.changed_runs += 1; }, /counts/],
    ['a range that misses a run', (s) => { s.result.comparison.sensitivity.objective_high = 0; }, /range/],
    ['other data', (s) => { s.result.comparison.dataset_hash = 'other'; }, /other data/],
    ['an empty summary part', (s) => { s.result.plain_summary.decide = []; }, /plain summary/],
    ['a blank summary line', (s) => { s.result.plain_summary.check = ['  ']; }, /plain summary/],
    ['a claim of cause', (s) => { s.result.plain_summary.shows.push('Sales rose because of the plan.'); }, /causal wording/],
    ['a comparison with their process', (s) => { s.result.plain_summary.shows.push('Better than your current process.'); }, /own process/],
  ];

  it('starts from a sample that passes', () => {
    expect(sampleProblems(byId(ALLOCATION))).toEqual([]);
  });

  it.each(damage)('is refused with %s', (_name, change, message) => {
    const sample = byId(ALLOCATION);
    change(sample);
    expect(sampleProblems(sample).join('; ')).toMatch(message);
    expect(() => assertSample(sample, 'damaged')).toThrow(message);
  });

  it('refuses a comparison on a forecast', () => {
    const sample = byId('ecommerce_retail__demand_forecast');
    sample.result.comparison = byId(ALLOCATION).result.comparison;
    expect(sampleProblems(sample).join('; ')).toMatch(/allocation, schedule or route/);
  });

  it('accepts a result stored before the two blocks existed', () => {
    const sample = byId(ALLOCATION);
    delete sample.result.comparison;
    delete sample.result.plain_summary;
    expect(sampleProblems(sample)).toEqual([]);
  });
});

describe('refusals', () => {
  const clone = (i: number): any => JSON.parse(JSON.stringify(REFUSAL_SAMPLES[i].sample));

  it('are the files of ordi/fixtures/refusals, unchanged', () => {
    const files = fs.readdirSync(path.join(REPO, 'ordi/fixtures/refusals')).sort();
    expect(fs.readdirSync(path.join(REPO, 'Frontend/lib/ordi-demo/refusals')).sort()).toEqual(files);
    for (const file of files) {
      expect(read(`Frontend/lib/ordi-demo/refusals/${file}`), file).toBe(read(`ordi/fixtures/refusals/${file}`));
    }
    expect(REFUSAL_SAMPLES.map((e) => `${e.id}.json`)).toEqual(files);
  });

  it('refuse a prediction, a treatment study and a forecast, in three industries', () => {
    expect(REFUSAL_SAMPLES.map((e) => e.sample.result.capability).sort()).toEqual(['causal', 'forecast', 'predict']);
    expect(new Set(REFUSAL_SAMPLES.map((e) => e.sample.result.industry)).size).toBe(3);
  });

  it('say what is missing and carry no estimate', () => {
    for (const { sample } of REFUSAL_SAMPLES) {
      expect(sample.result.status).toBe('insufficient_data');
      expect(sample.result.outputs).toEqual({});
      expect(sample.result.unknowns.length).toBeGreaterThan(0);
      expect(sample.result.plain_summary!.shows.join(' ')).toContain('not enough data');
    }
  });

  it.each([
    ['an estimate', (s: any) => { s.result.outputs = { estimate: 1 }; }, /refusal carries outputs/],
    ['a solver status', (s: any) => { s.result.method.solver_status = 'optimal'; }, /solver status/],
    ['a passing grade', (s: any) => { s.result.data_sufficiency.level = 'limited'; }, /insufficient/],
    ['nothing missing listed', (s: any) => { s.result.unknowns = []; }, /what is missing/],
    ['no synthetic label', (s: any) => { delete s.label; }, /SYNTHETIC DEMO DATA/],
  ])('cannot carry %s', (_what, change, message) => {
    for (let i = 0; i < REFUSAL_SAMPLES.length; i += 1) {
      const sample = clone(i);
      (change as (s: any) => void)(sample);
      expect(() => assertSample(sample, 'damaged')).toThrow(message as RegExp);
    }
  });

  it('do not let a succeeded result skip its solver status by calling itself a refusal', () => {
    const sample = byId(ALLOCATION);
    sample.result.status = 'insufficient_data';
    expect(sampleProblems(sample).join('; ')).toMatch(/refusal carries outputs/);
  });
});

describe('the copies of the Python rules', () => {
  it('use the label, the stances and the framing pattern of the engine', () => {
    const python = read('ordi/core/comparison.py');
    expect(python).toContain(`SIMPLE_RULE_LABEL = "${SIMPLE_RULE_LABEL}"`);
    expect(python).toContain(`STANCES = (${STANCES.map((s) => `"${s}"`).join(', ')})`);
    for (const rule of SIMPLE_RULES) expect(python).toContain(`"${rule}"`);
    const wording = read('ordi/core/wording.py');
    const joined = [...wording.slice(wording.indexOf('FRAMING = re.compile('), wording.indexOf('re.IGNORECASE)',
      wording.indexOf('FRAMING = re.compile('))).matchAll(/r"([^"]*)"/g)].map((m) => m[1]).join('');
    expect(FRAMING_PATTERN).toBe(joined);
  });

  it('finds framing against a reader\'s own process, and nothing else', () => {
    expect(framingTerms('Better than your current process.')).toEqual(['your current process']);
    expect(framingTerms('Result vs a simple rule, under the same constraints.')).toEqual([]);
  });
});
