// ORDI demo, phase 5E: the What-If tab. Every figure it can show comes from a stored run, in every choice a visitor
// can make. The engine's own rules for the stored block are tested in ordi/tests/test_whatif.py.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '@/app/demo/ordi/[industry]/page';
import CapitalDecision from '@/components/ordi/CapitalDecision';
import WhatIfExplorer, { type Choice } from '@/components/ordi/WhatIfExplorer';
import { samplesFor, type DemoEntry } from '@/lib/ordi-demo';
import { WAVE_A, WAVE_B, type IndustrySlug } from '@/lib/ordi-demo/industries';
import { sampleProblems } from '@/lib/ordi-demo/validate';
import {
  WHAT_IF_LABEL, isStored, keyStep, nearestStep, pointAt, whatIfProblems, type WhatIfBlock,
} from '@/lib/ordi-demo/what-if';
import { causalTerms, framingTerms } from '@/lib/ordi-demo/wording';
import { all, panelHtml, parse, textOf, untraced, type Node } from './ordi-trace';

const REPO = path.resolve(__dirname, '../..');
const SLUGS: IndustrySlug[] = [...WAVE_A, ...WAVE_B];
const read = (file: string) => fs.readFileSync(path.join(REPO, file), 'utf8');

const entryOf = (slug: string): DemoEntry => {
  const found = samplesFor(slug).filter((e) => e.sample.what_if);
  expect(found, `${slug} needs exactly one sample with What-If runs`).toHaveLength(1);
  return found[0];
};
const industries = SLUGS.map((slug) => [slug, entryOf(slug)] as const);

/** One state of the explorer, inside the sample it belongs to, as the walker needs it. */
const show = (entry: DemoEntry, choice: Choice = {}) => renderToStaticMarkup(createElement(
  'div', { 'data-sample': entry.id },
  createElement(WhatIfExplorer, { block: entry.sample.what_if!, title: entry.title, choice })));
const nodes = (html: string, match: (n: Node) => boolean) => all(parse(html), match);
const chosenRun = (html: string) => nodes(html, (n) => n.attrs['data-run'] !== undefined)[0];

describe.each(industries)('%s', (slug, entry) => {
  const block: WhatIfBlock = entry.sample.what_if!;
  const [first, second] = block.levers;

  it('stores a full grid of at most twenty-five runs that passes the page guard', () => {
    expect(block.label).toBe(WHAT_IF_LABEL);
    expect(block.points).toHaveLength(first.steps.length * second.steps.length);
    expect(block.solves).toBe(block.points.length);
    expect(block.points.length).toBeLessThanOrEqual(25);
    expect([first.steps.length, second.steps.length]).toEqual([5, 5]);
    expect(whatIfProblems(block, entry.sample.result.inputs.dataset_hash)).toEqual([]);
    expect(sampleProblems(entry.sample)).toEqual([]);
  });

  it('starts from the stored result: Base is the run the other tabs show', () => {
    const base = block.points[block.base_point];
    const outputs = entry.sample.result.outputs;
    const own = entry.sample.result.capability === 'route' ? outputs.totals.objective : outputs.objective.value;
    expect(base.status).toBe('succeeded');
    expect(base.objective).toBeCloseTo(own, 6);
    expect(base.delta!.objective).toBe(0);
  });

  it('has four scenarios, each moving at most two levers away from Base', () => {
    expect(block.scenarios.map((s) => s.id)[0]).toBe('base');
    expect(block.scenarios).toHaveLength(4);
    for (const scenario of block.scenarios.slice(1)) {
      const point = block.points[scenario.point];
      const moved = point.at.filter((step, i) => step !== block.levers[i].base_index).length;
      expect(moved, scenario.id).toBeGreaterThanOrEqual(1);
      expect(moved, scenario.id).toBeLessThanOrEqual(3);
      expect(point.status, scenario.id).toBe('succeeded');
    }
  });

  it('is on the page with its label, the synthetic label and the guardrails, and traces every number', async () => {
    const html = panelHtml(renderToStaticMarkup(await Page({ params: Promise.resolve({ industry: slug }) })), 'what-if');
    const text = textOf(parse(html));
    expect(text).toContain(WHAT_IF_LABEL);
    expect(text).toContain('SYNTHETIC DEMO DATA');
    expect(text).toContain('Nothing is solved or estimated in your browser.');
    expect(untraced(html)).toEqual([]);
    expect(chosenRun(html).attrs['data-run']).toBe(String(block.base_point));
  });

  it('traces every number in every stored run', () => {
    for (const point of block.points) {
      const html = show(entry, { at: point.at as [number, number] });
      expect(untraced(html), `run ${point.index}`).toEqual([]);
      const run = chosenRun(html);
      expect(run.attrs['data-run']).toBe(String(point.index));
      for (const line of point.summary) expect(textOf(run)).toContain(line);
    }
  });

  it('traces every number of every comparison of two scenarios, along either lever', () => {
    const ids = [...block.scenarios.map((s) => s.id), 'now'];
    for (const a of ids) {
      for (const b of ids) {
        expect(untraced(show(entry, { a, b, at: [0, 4] })), `${a} against ${b}`).toEqual([]);
      }
    }
    for (const axis of [0, 1]) {
      for (let i = 0; i < 5; i += 1) {
        expect(untraced(show(entry, { axis, at: axis === 0 ? [2, i] : [i, 2] }))).toEqual([]);
      }
    }
  });

  it('plots one dot for each solved run along the chosen lever, joined by no line', () => {
    for (const axis of [0, 1]) {
      const html = show(entry, { axis });
      const base = block.points[block.base_point].at;
      const along = [0, 1, 2, 3, 4].map((i) => pointAt(block, axis === 0 ? [i, base[1]] : [base[0], i]));
      const dots = nodes(html, (n) => (n.attrs.class ?? '').split(' ').includes('ordi-dot'));
      expect(dots).toHaveLength(along.filter((p) => p.objective !== null).length);
      // Higher objective, higher dot.
      const solved = along.filter((p) => p.objective !== null).map((p) => p.objective!);
      const tops = dots.map((d) => Number(/top:([\d.]+)%/.exec(d.attrs.style)![1]));
      solved.forEach((v, i) => solved.forEach((w, j) => {
        if (v > w) expect(tops[i]).toBeLessThan(tops[j]);
      }));
      expect(nodes(html, (n) => n.tag === 'svg' || n.tag === 'path' || n.tag === 'polyline')).toEqual([]);
    }
  });

  it('lets each slider rest exactly on a stored value', () => {
    const sliders = nodes(show(entry), (n) => n.tag === 'input' && n.attrs.type === 'range');
    expect(sliders).toHaveLength(2);
    // With a step size the browser would round a stored value to the nearest step.
    for (const slider of sliders) expect(slider.attrs.step).toBe('any');
  });

  it('shows the closest stored run, and says so, while a slider is between points', () => {
    const lever = block.levers[0];
    const position = lever.steps[3].value * 0.8 + lever.steps[4].value * 0.2;
    expect(isStored(lever, position)).toBe(false);
    const html = show(entry, { held: { lever: 0, position } });
    const notice = nodes(html, (n) => n.attrs['data-between'] !== undefined);
    expect(notice).toHaveLength(1);
    expect(textOf(notice[0])).toContain('Closest stored scenario shown');
    const wanted = pointAt(block, [3, block.levers[1].base_index]);
    expect(chosenRun(html).attrs['data-run']).toBe(String(wanted.index));
    expect(untraced(html)).toEqual([]);
    expect(nodes(show(entry), (n) => n.attrs['data-between'] !== undefined)).toEqual([]);
    expect(nodes(show(entry, { held: { lever: 0, position: lever.steps[1].value } }),
      (n) => n.attrs['data-between'] !== undefined)).toEqual([]);
  });

  it('words nothing as a cause or as a comparison with the reader’s own process', () => {
    for (const point of block.points) {
      const text = textOf(parse(show(entry, { at: point.at as [number, number] })));
      expect(causalTerms(text), `run ${point.index}`).toEqual([]);
      expect(framingTerms(text), `run ${point.index}`).toEqual([]);
      expect(text).not.toMatch(/interpolat|real[- ]time|optimal for you|guarantee|\bapproved\b/i);
    }
  });
});

describe('moving a slider', () => {
  const lever = entryOf('financial_services').sample.what_if!.levers[0];
  const [low, next] = lever.steps.map((s) => s.value);

  it('settles on the nearest stored value, the lower one halfway', () => {
    expect(nearestStep(lever, low + (next - low) * 0.49)).toBe(0);
    expect(nearestStep(lever, low + (next - low) * 0.5)).toBe(0);
    expect(nearestStep(lever, low + (next - low) * 0.51)).toBe(1);
    expect(nearestStep(lever, -1e12)).toBe(0);
    expect(nearestStep(lever, 1e12)).toBe(4);
  });

  it.each([
    [2, 'ArrowRight', 3], [4, 'ArrowRight', 4], [2, 'ArrowLeft', 1], [0, 'ArrowDown', 0], [2, 'Home', 0],
    [2, 'End', 4], [2, 'Tab', null],
  ])('from step %d the key %s moves to %s', (from, key, to) => {
    expect(keyStep(from, key, 5)).toBe(to);
  });
});

describe('the capital allocation decision', () => {
  const entry = entryOf('financial_services');
  const decision = entry.sample.what_if!.capital_decision!;
  const rendered = (chosen?: string) => renderToStaticMarkup(createElement(
    'div', { 'data-sample': entry.id }, createElement(CapitalDecision, { decision, chosen })));

  it('is stored for financial services only', () => {
    for (const [slug, other] of industries) {
      expect(Boolean(other.sample.what_if!.capital_decision), slug).toBe(slug === 'financial_services');
    }
  });

  it('divides $100 million over twelve months across the nine dimensions', () => {
    expect(decision.total).toBe(100);
    expect(decision.unit).toBe('million dollars');
    expect(decision.horizon_months).toBe(12);
    expect(decision.dimensions.map((d) => d.id)).toEqual(['liquidity', 'credit', 'market', 'operations', 'compliance',
      'technology', 'growth', 'reserves', 'contingency']);
    for (const run of decision.runs) {
      expect(run.status).toBe('succeeded');
      expect(run.shares.reduce((sum, s) => sum + s.amount, 0)).toBeCloseTo(100, 6);
    }
  });

  it('offers a recommended allocation and at least three different alternatives with their trade-offs', () => {
    const others = decision.runs.filter((r) => r.id !== decision.recommended);
    expect(others.length).toBeGreaterThanOrEqual(3);
    expect(new Set(decision.runs.map((r) => JSON.stringify(r.shares))).size).toBe(decision.runs.length);
    const best = decision.runs.find((r) => r.id === decision.recommended)!;
    expect(best.meets_policy).toBe(true);
    for (const run of others) {
      if (run.meets_policy) expect(run.value!).toBeLessThanOrEqual(best.value!);
      expect(run.summary.length).toBeGreaterThan(1);
    }
    const html = rendered();
    for (const run of decision.runs) {
      const card = nodes(html, (n) => n.attrs['data-tradeoff'] === run.id)[0];
      for (const line of run.summary) expect(textOf(card)).toContain(line);
    }
    expect(textOf(parse(html))).toContain('This is not investment advice.');
  });

  it('traces every number whichever allocation is shown', () => {
    for (const run of decision.runs) {
      const html = rendered(run.id);
      expect(untraced(html), run.id).toEqual([]);
      expect(causalTerms(textOf(parse(html)))).toEqual([]);
    }
  });
});

describe('the page guard', () => {
  const entry = entryOf('financial_services');
  const broken = (change: (block: any) => void) => {
    const sample = JSON.parse(JSON.stringify(entry.sample));
    change(sample.what_if);
    return sampleProblems(sample).join('; ');
  };

  it.each([
    ['another label', (b: any) => { b.label = 'live run'; }, 'label'],
    ['a wrong difference', (b: any) => { b.points[0].delta.objective += 1; }, 'difference from Base'],
    ['a missing run', (b: any) => { b.points.pop(); }, 'do not cover the grid'],
    ['runs on other data', (b: any) => { b.dataset_hash = 'other'; }, 'other data'],
    ['a causal sentence', (b: any) => { b.points[0].summary.push('The budget caused this.'); }, 'causal wording'],
    ['a weaker recommendation', (b: any) => { b.capital_decision.recommended = 'resilience_first'; }, 'recommended'],
  ])('refuses %s', (_name, change, words) => {
    expect(broken(change)).toContain(words);
  });
});

describe('the label and the engine', () => {
  it('uses the engine’s label word for word', () => {
    expect(read('ordi/core/whatif_contract.py')).toContain(`LABEL = "${WHAT_IF_LABEL}"`);
  });
});
