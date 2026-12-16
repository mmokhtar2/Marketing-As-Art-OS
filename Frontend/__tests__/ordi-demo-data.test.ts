// ORDI public demo (plan phase 5): the stored samples behind /demo/ordi/*.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DEMO_SAMPLES, samplesFor } from '@/lib/ordi-demo';
import { INDUSTRIES, WAVE_A, WAVE_B } from '@/lib/ordi-demo/industries';
import { assertSample, sampleProblems } from '@/lib/ordi-demo/validate';
import { CAUSAL_PATTERN, DISCLAIMERS, causalTerms, earned } from '@/lib/ordi-demo/wording';
import { planRow } from './ordi-plan';

const REPO = path.resolve(__dirname, '../..');
const DOCS = path.join(REPO, 'ordi/fixtures/samples');
const COPIES = path.join(REPO, 'Frontend/lib/ordi-demo/samples');

// Wave A shows every stored sample; wave B the capabilities of its plan row (see ordi-demo-wave-b.test.ts).
const shownFiles = (dir: string) =>
  fs.readdirSync(dir).filter((f) => {
    const slug = f.split('__')[0];
    if ((WAVE_A as readonly string[]).includes(slug)) return true;
    return planRow(slug).includes(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).result.capability);
  }).sort();

// The copies may be checked out with CRLF endings on Windows; the content must be the same.
const read = (file: string) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const clone = (id: string): any =>
  JSON.parse(JSON.stringify(DEMO_SAMPLES.find((entry) => entry.id === id)!.sample));

const CAUSAL_ID = 'ecommerce_retail__promotion_lift';

describe('copied samples', () => {
  it('are exactly the shown files of ordi/fixtures/samples, unchanged', () => {
    expect(shownFiles(DOCS).length).toBeGreaterThan(0);
    expect(fs.readdirSync(COPIES).sort()).toEqual(shownFiles(DOCS));
    for (const file of shownFiles(DOCS)) {
      expect(read(path.join(COPIES, file)), file).toBe(read(path.join(DOCS, file)));
    }
  });

  it('are all served by the static module', () => {
    expect(DEMO_SAMPLES.map((e) => `${e.id}.json`).sort()).toEqual(shownFiles(DOCS));
    for (const slug of [...WAVE_A, ...WAVE_B]) {
      expect(samplesFor(slug).length).toBeGreaterThan(0);
      expect(samplesFor(slug).every((e) => e.sample.result.industry === slug)).toBe(true);
    }
  });

  it('are never imported from docs/ or the fixtures by anything that ships', () => {
    const roots = ['Frontend/lib/ordi-demo', 'Frontend/components/ordi', 'Frontend/app/demo'];
    for (const root of roots) {
      for (const name of fs.readdirSync(path.join(REPO, root), { recursive: true }) as string[]) {
        if (!/\.tsx?$/.test(name)) continue;
        expect(read(path.join(REPO, root, name)), name).not.toMatch(/from\s+['"][^'"]*(docs|fixtures)\//);
      }
    }
  });

  it('together show all seven decision capabilities', () => {
    expect([...new Set(DEMO_SAMPLES.map((e) => e.sample.result.capability))].sort()).toEqual(
      ['allocate', 'causal', 'forecast', 'predict', 'route', 'schedule', 'simulate'],
    );
  });
});

describe('a sample that may be shown', () => {
  it.each(DEMO_SAMPLES.map((e) => [e.id, e] as const))('%s meets the contract', (_id, entry) => {
    expect(sampleProblems(entry.sample)).toEqual([]);
    expect(entry.sample.result.method.solver_status?.trim()).toBeTruthy();
    const u = entry.sample.result.uncertainty;
    expect(Boolean(u.intervals?.length) || Boolean(u.scenarios?.length) || u.n_samples !== null || u.seed !== null).toBe(true);
  });

  const broken: [string, (s: any) => void, RegExp][] = [
    ['no solver status', (s) => { s.result.method.solver_status = null; }, /solver_status/],
    ['a blank solver status', (s) => { s.result.method.solver_status = '  '; }, /solver_status/],
    ['no method', (s) => { delete s.result.method; }, /method/],
    ['no uncertainty', (s) => { delete s.result.uncertainty; }, /uncertainty/],
    ['an empty uncertainty', (s) => { s.result.uncertainty = { intervals: [], scenarios: null, n_samples: null, seed: null }; }, /uncertainty/],
    ['no synthetic label', (s) => { s.label = 'demo'; }, /SYNTHETIC DEMO DATA/],
    ['no unknowns', (s) => { delete s.result.unknowns; }, /unknowns/],
    ['no assumptions', (s) => { delete s.result.assumptions; }, /assumptions/],
    ['no constraints', (s) => { delete s.result.constraints; }, /constraints/],
    ['no data sufficiency', (s) => { delete s.result.data_sufficiency; }, /data_sufficiency/],
    ['no fallback flag', (s) => { delete s.result.fallback_used; }, /fallback_used/],
    ['no explanation', (s) => { s.result.explanation = null; }, /explanation/],
  ];

  it.each(broken)('is refused with %s', (_name, damage, message) => {
    const sample = clone(CAUSAL_ID);
    damage(sample);
    expect(sampleProblems(sample).join('; ')).toMatch(message);
    expect(() => assertSample(sample, 'damaged')).toThrow(message);
  });

  it('is refused when it claims a cause that a check did not pass', () => {
    const sample = clone(CAUSAL_ID);
    sample.result.outputs.refutations[1].passed = false;
    expect(() => assertSample(sample, 'damaged')).toThrow(/not earned/);
  });

  it('is refused when an unearned result speaks of causes', () => {
    const sample = clone('ecommerce_retail__customer_churn');
    sample.result.explanation += '\nLate delivery caused churn.';
    expect(() => assertSample(sample, 'damaged')).toThrow(/causal wording/);
  });
});

describe('the wording guard copy', () => {
  const python = read(path.join(REPO, 'ordi/core/wording.py'));

  it('uses the pattern and disclaimers of ordi/core/wording.py', () => {
    const joined = [...python.slice(python.indexOf('CAUSAL = re.compile('), python.indexOf('re.IGNORECASE'))
      .matchAll(/r"([^"]*)"/g)].map((m) => m[1]).join('');
    expect(CAUSAL_PATTERN).toBe(joined);
    for (const sentence of DISCLAIMERS) {
      expect(python).toContain(sentence);
    }
    expect(DISCLAIMERS.length).toBe(4);
  });

  it('finds claims, and ignores quoted names and the fixed denials', () => {
    expect(causalTerms('The offer caused the rise.')).toEqual(['caused']);
    expect(causalTerms('This is not a causal claim. Column “impact_score” was used.')).toEqual([]);
  });

  it('is earned only by a passed treatment study', () => {
    expect(earned(clone(CAUSAL_ID).result)).toBe(true);
    expect(earned(clone('ecommerce_retail__customer_churn').result)).toBe(false);
    const weak = clone(CAUSAL_ID).result;
    weak.data_sufficiency.level = 'insufficient';
    expect(earned(weak)).toBe(false);
    const short = clone(CAUSAL_ID).result;
    short.outputs.refutations.pop();
    expect(earned(short)).toBe(false);
  });
});

describe('industry copy', () => {
  it('lists the ten industry packs, three of them in wave A', () => {
    const packs = fs.readdirSync(path.join(REPO, 'ordi/industries')).map((f) => f.replace('.yaml', '')).sort();
    expect([...WAVE_A, ...WAVE_B].sort()).toEqual(packs);
    expect([...WAVE_A]).toEqual(['financial_services', 'ecommerce_retail', 'logistics_supply_chain']);
  });

  it('repeats titles, disclaimers and guardrail notes from the packs word for word', () => {
    for (const slug of [...WAVE_A, ...WAVE_B]) {
      const pack = read(path.join(REPO, `ordi/industries/${slug}.yaml`));
      const copy = INDUSTRIES[slug];
      expect(pack).toContain(`title: ${copy.title}`);
      for (const text of [copy.headline, copy.disclaimer, ...copy.notes].filter(Boolean)) {
        expect(pack, slug).toContain(text as string);
      }
    }
    expect(INDUSTRIES.financial_services.humanReview).toBe(true);
    expect(INDUSTRIES.financial_services.notes).toContain('This is not investment advice.');
  });
});
