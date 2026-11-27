// ORDI public demo (plan phase 5, wave B): the seven later industries, their guardrails and what must never ship.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '@/app/demo/ordi/[industry]/page';
import SampleCard from '@/components/ordi/SampleCard';
import { DEMO_SAMPLES, samplesFor, type DemoEntry } from '@/lib/ordi-demo';
import { INDUSTRIES, WAVE_A, WAVE_B } from '@/lib/ordi-demo/industries';
import { UNMEASURED_LIMIT, assertSample, sampleProblems } from '@/lib/ordi-demo/validate';
import { causalTerms, earned } from '@/lib/ordi-demo/wording';
import { planRow } from './ordi-plan';
import { panelHtml } from './ordi-trace';

const REPO = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(REPO, file), 'utf8').replace(/\r\n/g, '\n');

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };
const textOf = (html: string) =>
  html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&(amp|lt|gt|quot|#x27);/g, (m) => ENTITIES[m])
    .replace(/[ \t]+/g, ' ');

// The Report tab (phase 5C added two more tabs, covered by ordi-demo-tabs.test.ts).
const page = async (industry: string) =>
  panelHtml(renderToStaticMarkup(await Page({ params: Promise.resolve({ industry }) })), 'report');
const cards = (html: string) => html.match(/<article [\s\S]*?<\/article>/g) ?? [];
const header = (html: string) => textOf(html.match(/<header [\s\S]*?<\/header>/)![0]);
const section = (html: string, name: string) => {
  const found = html.match(new RegExp(`<section[^>]*data-section="${name}"[^>]*>([\\s\\S]*?)</section>`));
  expect(found, `section "${name}" is missing`).not.toBeNull();
  return textOf(found![1]);
};

const REQUIRED = ['synthetic-label', 'solver-status', 'data-sufficiency', 'fallback', 'assumptions',
  'constraints', 'uncertainty', 'unknowns', 'outputs', 'explanation'];

const WAVE_B_SAMPLES = DEMO_SAMPLES.filter((e) => (WAVE_B as readonly string[]).includes(e.sample.result.industry));
const byId = WAVE_B_SAMPLES.map((e) => [e.id, e] as const);
const clone = (entry: DemoEntry): any => JSON.parse(JSON.stringify(entry.sample));

/** The guardrail notes of a pack: the lines of the "notes" list under "guardrails". */
function packNotes(slug: string): string[] {
  const guardrails = read(`ordi/industries/${slug}.yaml`).split('\nguardrails:')[1];
  return [...(guardrails.split('\n  notes:')[1] ?? '').matchAll(/^    - (.+)$/gm)].map((m) => m[1].trim());
}

describe.each(WAVE_B)('%s', (slug) => {
  it('shows one stored result for each capability of its plan row, and no other', () => {
    expect(samplesFor(slug).map((e) => e.sample.result.capability).sort()).toEqual(planRow(slug));
  });

  it('shows every required section and the synthetic label on every result', async () => {
    const shown = cards(await page(slug));
    expect(shown.length).toBe(3);
    for (const card of shown) {
      for (const name of REQUIRED) section(card, name);
      expect(section(card, 'synthetic-label')).toContain('SYNTHETIC DEMO DATA');
      expect(textOf(card)).toContain('SYNTHETIC DEMO DATA: the input is generated');
    }
  });

  it('shows the guardrails above the results and on each of them', async () => {
    const html = await page(slug);
    const top = header(html);
    expect(top).toContain('SYNTHETIC DEMO DATA');
    expect(top).toContain('Human review is required before any decision.');
    expect(top).toContain('Decision support only.');
    for (const note of packNotes(slug)) expect(top).toContain(note);
    for (const card of cards(html)) {
      const assumed = section(card, 'assumptions');
      expect(assumed).toContain('Guardrail: human review is required before acting on this plan.');
      expect(assumed).toContain('Guardrail: decision support only; no automated decisions.');
      for (const note of packNotes(slug)) expect(assumed).toContain(`Guardrail: ${note}`);
    }
  });

  it('repeats the guardrails of its pack', () => {
    const pack = read(`ordi/industries/${slug}.yaml`);
    expect(pack).toContain('human_review_required: true');
    expect(pack).toContain('no_automated_decisions: true');
    expect(INDUSTRIES[slug].humanReview).toBe(true);
    expect(INDUSTRIES[slug].notes).toEqual(packNotes(slug));
  });

  it('links to every demo industry', async () => {
    const html = await page(slug);
    for (const other of [...WAVE_A, ...WAVE_B]) expect(html).toContain(`href="/demo/ordi/${other}`);
  });

  it('says nothing about causes outside an earned treatment study', async () => {
    const html = await page(slug);
    expect(causalTerms(textOf(html.replace(/<article [\s\S]*?<\/article>/g, ' ')))).toEqual([]);
    for (const entry of samplesFor(slug).filter((e) => !earned(e.sample.result))) {
      expect(causalTerms(textOf(renderToStaticMarkup(createElement(SampleCard, { entry }))))).toEqual([]);
    }
  });
});

describe.each(WAVE_A)('wave A page %s', (slug) => {
  it('still lists only the wave A industries', async () => {
    const html = await page(slug);
    for (const other of WAVE_B) expect(html).not.toContain(`href="/demo/ordi/${other}`);
  });
});

describe('guardrails named by the plan', () => {
  it.each([
    ['healthcare_operations', 'No clinical decisions are made by this tool.'],
    ['insurance', 'No underwriting or claim denial decisions.'],
    ['insurance', 'Fairness must be reviewed before any use.'],
    ['saas_technology', 'Conclusions about what an action achieved require the data checks of a treatment study.'],
    ['marketing_advertising', 'Conclusions about what an action achieved require the data checks of a treatment study.'],
  ])('%s says: %s', async (slug, words) => {
    expect(header(await page(slug))).toContain(words);
  });

  it('shows no healthcare estimate about a person, and no treatment study', () => {
    const shown = samplesFor('healthcare_operations').map((e) => e.sample.result.capability);
    expect(shown).not.toContain('predict');
    expect(shown).not.toContain('causal');
  });

  it('ranks insurance claims on claim facts only', () => {
    const triage = samplesFor('insurance').find((e) => e.sample.result.capability === 'predict')!;
    expect([...triage.sample.result.outputs.features_used].sort()).toEqual(
      ['claim_line', 'estimated_amount', 'missing_documents', 'report_delay_days']);
  });
});

describe('treatment studies', () => {
  const studies = DEMO_SAMPLES.filter((e) => e.sample.result.capability === 'causal');

  it('are shown for SaaS and marketing among the later industries', () => {
    expect(studies.filter((e) => byId.some(([id]) => id === e.id)).map((e) => e.sample.result.industry).sort())
      .toEqual(['marketing_advertising', 'saas_technology']);
  });

  it.each(studies.map((e) => [e.id, e] as const))('%s states the unmeasured factor limit', (_id, entry) => {
    expect(earned(entry.sample.result)).toBe(true);
    const html = renderToStaticMarkup(createElement(SampleCard, { entry }));
    expect(section(html, 'unknowns')).toContain(UNMEASURED_LIMIT);
    const damaged = clone(entry);
    damaged.result.unknowns = damaged.result.unknowns.filter((line: string) => line !== UNMEASURED_LIMIT);
    expect(() => assertSample(damaged, 'damaged')).toThrow(/unmeasured factor/);
  });

  it('use the sentence the engine writes', () => {
    expect(read('ordi/capabilities/causal/solve.py')).toContain(UNMEASURED_LIMIT);
  });
});

// lib/ordi-demo/index.ts runs assertSample on every sample while the pages are prerendered, so a refusal here is a
// failed `next build`.
describe.each(byId)('%s cannot ship', (_id, entry) => {
  it('as stored, it may be shown', () => {
    expect(sampleProblems(entry.sample)).toEqual([]);
  });

  it.each([
    ['uncertainty', (s: any) => { delete s.result.uncertainty; }, /uncertainty/],
    ['any content in its uncertainty',
      (s: any) => { s.result.uncertainty = { intervals: null, scenarios: null, n_samples: null, seed: null }; },
      /uncertainty/],
    ['a solver status', (s: any) => { s.result.method.solver_status = null; }, /solver_status/],
    ['the synthetic label', (s: any) => { delete s.label; }, /SYNTHETIC DEMO DATA/],
  ])('without %s', (_what, damage, message) => {
    const sample = clone(entry);
    (damage as (s: any) => void)(sample);
    expect(() => assertSample(sample, entry.id)).toThrow(message as RegExp);
  });
});
