// ORDI public demo (plan phase 5): what a visitor sees, and who can reach it.
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import Page, { dynamicParams, generateMetadata, generateStaticParams } from '@/app/demo/ordi/[industry]/page';
import SampleCard from '@/components/ordi/SampleCard';
import { DEMO_SAMPLES, samplesFor, type DemoEntry } from '@/lib/ordi-demo';
import { WAVE_A, WAVE_B } from '@/lib/ordi-demo/industries';
import { causalTerms, earned } from '@/lib/ordi-demo/wording';
import { middleware } from '@/middleware';
import { panelHtml } from './ordi-trace';

// Nobody is signed in, and no test reaches the network.
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };
const decode = (html: string) => html.replace(/&(amp|lt|gt|quot|#x27);/g, (m) => ENTITIES[m]);
const textOf = (html: string) => decode(html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ');

function section(html: string, name: string): string {
  const found = html.match(new RegExp(`<section[^>]*data-section="${name}"[^>]*>([\\s\\S]*?)</section>`));
  expect(found, `section "${name}" is missing`).not.toBeNull();
  return textOf(found![1]);
}

const render = (entry: DemoEntry) => renderToStaticMarkup(createElement(SampleCard, { entry }));
// Phase 5C put tabs on the page. The assertions here are about the report, which is now the Report tab; the same
// rules for the other two tabs are in ordi-demo-tabs.test.ts.
const page = async (industry: string) =>
  panelHtml(renderToStaticMarkup(await Page({ params: Promise.resolve({ industry }) })), 'report');

const fixture = (name: string): DemoEntry => ({
  id: `fixture__${name}`,
  model: name,
  title: 'Treatment study',
  sample: JSON.parse(fs.readFileSync(path.join(__dirname, `fixtures/ordi-${name}.json`), 'utf8')),
});

const REQUIRED = ['synthetic-label', 'solver-status', 'data-sufficiency', 'fallback', 'assumptions',
  'constraints', 'uncertainty', 'unknowns', 'outputs', 'explanation'];

describe.each(DEMO_SAMPLES.map((e) => [e.id, e] as const))('%s', (_id, entry) => {
  const html = render(entry);
  const result = entry.sample.result;

  it('shows every required section', () => {
    for (const name of REQUIRED) section(html, name);
    expect(section(html, 'synthetic-label')).toContain('SYNTHETIC DEMO DATA');
  });

  it('shows the stored assumptions, constraints and unknowns', () => {
    for (const name of ['assumptions', 'constraints', 'unknowns'] as const) {
      const shown = section(html, name);
      for (const line of result[name]) expect(shown).toContain(line);
      if (!result[name].length) expect(shown).toContain('None stated');
    }
  });

  it('shows the solver status, data checks and fallback flag as stored', () => {
    const solver = section(html, 'solver-status');
    for (const value of [result.method.solver_status!, result.method.name, result.method.version, result.status]) {
      expect(solver).toContain(value);
    }
    const data = section(html, 'data-sufficiency');
    expect(data).toContain(result.data_sufficiency.level);
    for (const check of result.data_sufficiency.checks) {
      expect(data).toContain(check.name);
      expect(data).toContain(check.detail);
      if (!check.detail) expect(data).not.toContain(`${check.name}:`);
    }
    const fallback = section(html, 'fallback');
    expect(fallback).toContain(`Fallback used: ${result.fallback_used ? 'yes' : 'no'}`);
    const reason = result.outputs.fallback_reason;
    if (typeof reason === 'string') expect(fallback).toContain(reason);
  });

  it('shows the uncertainty: intervals, scenarios, samples and seed', () => {
    const shown = section(html, 'uncertainty');
    const u = result.uncertainty;
    expect(shown).toContain(`Samples: ${u.n_samples ?? 'not stated'}`);
    expect(shown).toContain(`Seed: ${u.seed ?? 'not stated'}`);
    if (!u.intervals?.length) expect(shown).toContain('No interval is stored');
    if (!u.scenarios?.length) expect(shown).toContain('No scenarios are stored');
    for (const interval of u.intervals ?? []) {
      for (const value of Object.values(interval).flat()) expect(shown).toContain(String(value));
    }
    for (const scenario of u.scenarios ?? []) {
      for (const value of Object.values(scenario)) expect(shown).toContain(String(value));
    }
  });

  it('shows the stored explanation exactly', () => {
    const found = html.match(/<p[^>]*data-testid="explanation"[^>]*>([\s\S]*?)<\/p>/);
    expect(decode(found![1])).toBe(result.explanation);
  });

  it('speaks of causes only if the stored result passed', () => {
    if (!earned(result)) expect(causalTerms(textOf(html))).toEqual([]);
  });
});

describe('treatment studies', () => {
  it('are headed "Causal estimate" only when earned', () => {
    const studies = DEMO_SAMPLES.filter((e) => e.sample.result.capability === 'causal');
    expect(studies.length).toBe(5);
    for (const entry of studies) {
      expect(earned(entry.sample.result)).toBe(true);
      expect(textOf(render(entry))).toContain('Causal estimate');
    }
  });

  it.each(['associational', 'insufficient'])('say nothing about causes for a real %s result', (name) => {
    const entry = fixture(name);
    const html = render(entry);
    expect(causalTerms(textOf(html))).toEqual([]);
    expect(textOf(html)).not.toContain('Causal estimate');
    expect(textOf(html)).toContain(name === 'associational' ? 'Associational comparison' : 'Not enough data');
    for (const section_ of REQUIRED) section(html, section_);
    expect(section(html, 'synthetic-label')).toContain('SYNTHETIC DEMO DATA');
  });

  it('are not headed causal when a check failed, whatever the claim says', () => {
    const entry = fixture('associational');
    entry.sample.result.outputs.claim = 'causal';
    expect(textOf(render(entry))).not.toContain('Causal estimate');
  });
});

describe('/demo/ordi/[industry]', () => {
  it('is built for the ten industries and for nothing else', () => {
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams().map((p) => p.industry).sort()).toEqual([...WAVE_A, ...WAVE_B].sort());
  });

  it.each([...WAVE_A, ...WAVE_B])('%s shows the label, every sample and the pack disclaimer', async (slug) => {
    const html = await page(slug);
    const entries = samplesFor(slug);
    expect(textOf(html)).toContain('SYNTHETIC DEMO DATA');
    expect(html.match(/<article /g)?.length).toBe(entries.length);
    expect(html.match(/data-section="synthetic-label"/g)?.length).toBe(entries.length);
    for (const entry of entries) expect(html).toContain(`id="${entry.model}"`);
    const outsideCards = html.replace(/<article [\s\S]*?<\/article>/g, ' ');
    expect(textOf(outsideCards)).toContain('SYNTHETIC DEMO DATA');
    expect(causalTerms(textOf(outsideCards))).toEqual([]);
  });

  it('shows the investment disclaimer for financial services', async () => {
    const shown = textOf(await page('financial_services'));
    expect(shown).toContain('This is not investment advice.');
    expect(shown).toContain('Human review is required');
  });

  it.each([...WAVE_A, ...WAVE_B])('%s is no longer announced as coming soon', async (slug) => {
    expect(textOf(await page(slug))).not.toContain('Coming soon');
  });

  it.each(['nope', 'Financial_Services', 'financial-services', 'constructor', '__proto__'])(
    '%s is a 404', async (slug) => {
      await expect(page(slug)).rejects.toMatchObject({ digest: expect.stringContaining('404') });
    });

  it('asks search engines not to index the demo', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ industry: 'financial_services' }) });
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(meta.title).toContain('Financial Services');
  });
});

describe('who can reach it', () => {
  const visit = (url: string) => middleware(new NextRequest(`https://example.test${url}`));

  it.each(['/demo/ordi/financial_services/', '/demo/ordi/insurance/', '/demo/ordi/nope/'])(
    '%s needs no sign-in', async (url) => {
      expect((await visit(url)).headers.get('location')).toBeNull();
    });

  it.each(['/demo/ordinary/', '/demo/', '/dashboard/'])('%s still needs a sign-in', async (url) => {
    expect((await visit(url)).headers.get('location')).toContain('/login');
  });
});
