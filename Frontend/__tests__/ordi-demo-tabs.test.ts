// ORDI demo, phase 5C: the Dashboard, Decisions and Report tabs.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '@/app/demo/ordi/[industry]/page';
import IndustryDemo from '@/components/ordi/IndustryDemo';
import { TABS, nextTab, tabFor } from '@/components/ordi/IndustryTabs';
import { PRECOMPUTED_LABEL, RUN_TOOLTIP } from '@/components/ordi/PrecomputedBar';
import { DEMO_SAMPLES, REFUSAL_SAMPLES, samplesFor } from '@/lib/ordi-demo';
import { INDUSTRIES, WAVE_A, WAVE_B, type IndustrySlug } from '@/lib/ordi-demo/industries';
import { buildViewModel, compute, format, type ViewModel } from '@/lib/ordi-demo/view-model';
import { causalTerms, earned, framingTerms } from '@/lib/ordi-demo/wording';
import { all, derive, ownWords, panelHtml, parse, shows, storedResult, textOf, untraced, type Node } from './ordi-trace';

const REPO = path.resolve(__dirname, '../..');
const SLUGS: IndustrySlug[] = [...WAVE_A, ...WAVE_B];
const OPTIMISATION = ['allocate', 'schedule', 'route'];
const NEW_TABS = ['dashboard', 'decisions'] as const;

const pages = new Map<string, Promise<string>>();
const page = (slug: string) => {
  if (!pages.has(slug)) {
    pages.set(slug, Page({ params: Promise.resolve({ industry: slug }) }).then((el) => renderToStaticMarkup(el)));
  }
  return pages.get(slug)!;
};
const panel = async (slug: string, tab: string) => parse(panelHtml(await page(slug), tab));
const blocks = (node: Node, id?: string) =>
  all(node, (n) => n.attrs['data-sample'] !== undefined && (id === undefined || n.attrs['data-sample'] === id));
const sampleBlock = (node: Node, id: string) =>
  blocks(node, id).find((n) => n.tag === 'section' && n.attrs['data-refusal'] === undefined)!;
const entries = DEMO_SAMPLES.map((e) => [e.id, e] as const);
const of = (capability: string) => entries.filter(([, e]) => e.sample.result.capability === capability);

describe.each(SLUGS)('%s', (slug) => {
  it('has three tabs, each tied to its panel, with the dashboard open', async () => {
    const root = parse(await page(slug));
    const tabs = all(root, (n) => n.attrs.role === 'tab');
    expect(tabs.map(textOf)).toEqual(['Dashboard', 'Decisions', 'Report']);
    expect(all(root, (n) => n.attrs.role === 'tablist')).toHaveLength(1);
    expect(tabs.map((t) => t.attrs['aria-selected'])).toEqual(['true', 'false', 'false']);
    expect(tabs.map((t) => t.attrs.tabindex)).toEqual(['0', '-1', '-1']);
    const panels = all(root, (n) => n.attrs.role === 'tabpanel');
    expect(panels.map((p) => p.attrs.id)).toEqual(tabs.map((t) => t.attrs['aria-controls']));
    expect(panels.map((p) => p.attrs['aria-labelledby'])).toEqual(tabs.map((t) => t.attrs.id));
    expect(panels.map((p) => 'hidden' in p.attrs)).toEqual([false, true, true]);
  });

  it('keeps the report tab byte for byte the page as it was', async () => {
    const before = renderToStaticMarkup(createElement(IndustryDemo, { slug }));
    expect(panelHtml(await page(slug), 'report')).toBe(before);
  });

  it('says above every tab that the samples are precomputed and synthetic, and that nothing can be run', async () => {
    const html = await page(slug);
    const root = parse(html);
    const label = all(root, (n) => n.attrs['data-precomputed'] !== undefined);
    expect(label.map(textOf)).toEqual([PRECOMPUTED_LABEL]);
    expect(html.indexOf(PRECOMPUTED_LABEL)).toBeLessThan(html.indexOf('role="tablist"'));
    const run = all(root, (n) => n.tag === 'button' && textOf(n) === 'Run Analysis');
    expect(run).toHaveLength(1);
    expect(run[0].attrs['aria-disabled']).toBe('true');
    const tip = all(root, (n) => n.attrs.id === run[0].attrs['aria-describedby']);
    expect(tip.map(textOf)).toEqual([RUN_TOOLTIP]);
    expect(tip[0].attrs.role).toBe('tooltip');
  });

  it.each(NEW_TABS)('shows the synthetic label and the guardrails on the %s tab', async (tab) => {
    const root = await panel(slug, tab);
    const guard = textOf(all(root, (n) => n.attrs['data-guardrails'] !== undefined)[0]);
    expect(guard).toContain('SYNTHETIC DEMO DATA');
    for (const note of INDUSTRIES[slug].notes) expect(guard).toContain(note);
    if (INDUSTRIES[slug].disclaimer) expect(guard).toContain(INDUSTRIES[slug].disclaimer);
    expect(guard.includes('Human review is required')).toBe(INDUSTRIES[slug].humanReview);
    expect(all(root, (n) => n.tag === 'main')).toHaveLength(1);
    expect(all(root, (n) => n.tag === 'h1')).toHaveLength(1);
  });

  it.each(NEW_TABS)('shows no number on the %s tab that the stored results do not hold', async (tab) => {
    const html = panelHtml(await page(slug), tab);
    expect(untraced(html)).toEqual([]);
    expect(all(parse(html), (n) => n.attrs['data-num'] !== undefined).length).toBeGreaterThan(10);
  });

  it.each(NEW_TABS)('uses no causal wording on the %s tab beyond an earned study', async (tab) => {
    const root = await panel(slug, tab);
    const unearned = new Set(samplesFor(slug).filter((e) => !earned(e.sample.result)).map((e) => e.id));
    // Outside the sample blocks, and inside every block that has not earned it: no claim in any word, stored or not.
    const outside = (n: Node): string => (n.attrs['data-sample'] !== undefined ? ' '
      : n.children.map((c) => (typeof c === 'string' ? c : outside(c))).join(' '));
    expect(causalTerms(outside(root))).toEqual([]);
    for (const block of blocks(root)) {
      if (unearned.has(block.attrs['data-sample']) || block.attrs['data-refusal'] !== undefined) {
        expect(causalTerms(textOf(block)), block.attrs['data-sample']).toEqual([]);
        expect(causalTerms(ownWords(block)), block.attrs['data-sample']).toEqual([]);
      }
    }
    expect(framingTerms(textOf(root))).toEqual([]);
  });

  it.each(NEW_TABS)('claims nothing it may not on the %s tab', async (tab) => {
    const root = await panel(slug, tab);
    expect(textOf(root)).not.toMatch(/model validated|fairness controls|confidence|approve plan|\bapproved\b|\bupdated\b/i);
    expect(all(root, (n) => n.attrs['data-map'] !== undefined || n.tag === 'img' || n.tag === 'iframe')).toEqual([]);
  });

  it('gives every dashboard section one tile and no result twice', async () => {
    const root = await panel(slug, 'dashboard');
    const ids = samplesFor(slug).map((e) => e.id);
    expect(all(root, (n) => n.attrs['data-tile'] !== undefined).map((n) => n.attrs['data-sample'])).toEqual(ids);
    expect(blocks(root).filter((n) => n.tag === 'section').map((n) => n.attrs['data-sample'])).toEqual(ids);
  });

  it('repeats no element id anywhere on the page', async () => {
    const ids = all(parse(await page(slug)), (n) => n.attrs.id !== undefined).map((n) => n.attrs.id);
    expect(ids.length).toBe(new Set(ids).size);
  });

  it('shows the refusals of this industry on the decisions tab, and no other', async () => {
    const root = await panel(slug, 'decisions');
    const shown = all(root, (n) => n.attrs['data-refusal'] !== undefined);
    const wanted = REFUSAL_SAMPLES.filter((e) => e.sample.result.industry === slug);
    expect(shown.map((n) => n.attrs['data-sample'])).toEqual(wanted.map((e) => e.id));
    for (const block of shown) {
      expect(textOf(block)).toContain('Refused by the data gate: nothing was estimated');
      expect(textOf(block)).toContain('This result recommends no option.');
      expect(textOf(block)).not.toContain('Send for human review');
      for (const line of storedResult(block.attrs['data-sample'], true).unknowns) expect(textOf(block)).toContain(line);
    }
  });
});

describe('the number walker catches what it must', () => {
  const honest = async () => panelHtml(await page('ecommerce_retail'), 'dashboard');

  it('accepts the real tab', async () => {
    expect(untraced(await honest())).toEqual([]);
  });

  it.each([
    ['a typed number', (h: string) => h.replace('<main', '<p>Saves 42 hours</p><main'), /untraced number/],
    ['a changed figure', (h: string) => h.replace(/(data-num="[^"]*value[^"]*"[^>]*>)([\d,.]+)/, '$19999'), /is not/],
    ['a figure pointed elsewhere', (h: string) => h.replace(/comparison\.baseline\.ordi_objective/, 'comparison.items_total'), /is not/],
    ['a figure with no source', (h: string) => h.replace(/outputs\.objective\.value/, 'outputs.nothing'), /no stored number/],
    ['a rewritten stored name', (h: string) => h.replace(/(data-text="comparison\.baseline\.rule">)[^<]+/, '$1our rule'), /not the text stored/],
    ['a number in a spoken label', (h: string) => h.replace('aria-label="', 'aria-label="99 '), /digits in aria-label/],
  ])('%s', async (_name, change, message) => {
    const html = await honest();
    const damaged = change(html);
    expect(damaged).not.toBe(html);
    expect(untraced(damaged).join('; ')).toMatch(message);
  });

  it.each([
    ['100', 100, true], ['13,122.8', 13122.75, true], ['0.756', 0.756415, true], ['0.0486', 0.048569776, true],
    ['0.76', 0.756415, true], ['0.8', 0.756415, false], ['13,123', 13122.75, true], ['13,000', 13122.75, false],
    ['2', 1.4, false], ['-38', -38, true], ['38', -38, false], ['', 0, false],
  ])('reads "%s" as %d: %s', (text, value, expected) => {
    expect(shows(text, value)).toBe(expected);
  });
});

/** Every figure anywhere in a view model. */
function figures(node: unknown): any[] {
  if (Array.isArray(node)) return node.flatMap(figures);
  if (node === null || typeof node !== 'object') return [];
  if ('op' in node && 'paths' in node) return [node];
  return Object.values(node).flatMap(figures);
}

describe('buildViewModel', () => {
  it.each([...entries, ...REFUSAL_SAMPLES.map((e) => [`refused ${e.id}`, e] as const)])(
    '%s is pure and takes every figure from the stored result', (name, entry) => {
      const kept = JSON.stringify(entry);
      const view = buildViewModel(entry);
      expect(buildViewModel(entry)).toEqual(view);
      expect(JSON.stringify(entry)).toBe(kept);
      const result = storedResult(entry.id, name.startsWith('refused'));
      const found = figures(view);
      expect(found.length).toBeGreaterThan(0);
      for (const fig of found) {
        expect(fig.value, fig.paths.join()).toBeCloseTo(derive(result, fig.op, fig.paths), 9);
        expect(fig.text).toBe(format(fig.value));
        expect(shows(fig.text, fig.value), `${fig.text} for ${fig.value}`).toBe(true);
      }
    });

  it('refuses a figure the result does not hold', () => {
    const result = DEMO_SAMPLES[0].sample.result;
    expect(() => compute(result, 'value', ['outputs.nothing'])).toThrow(/No stored number/);
    expect(() => compute(result, 'count', ['status'])).toThrow(/not a list/);
  });

  it('writes no digit of its own in any sentence', () => {
    for (const entry of [...DEMO_SAMPLES, ...REFUSAL_SAMPLES]) {
      const view: ViewModel = buildViewModel(entry);
      const sentences = [
        view.tile?.caption ?? [], view.tile?.note ?? [], view.decisions.recommendation?.headline ?? [],
        ...(view.decisions.recommendation?.tradeoffs ?? []),
      ];
      for (const part of sentences.flat()) if (typeof part === 'string') expect(part).not.toMatch(/\d/);
      expect(view.checked).not.toMatch(/\d/);
    }
  });

  it.each(entries)('%s says only what was checked', (_id, entry) => {
    const view = buildViewModel(entry);
    const status = entry.sample.result.method.solver_status;
    expect(view.checked.includes('later time period')).toBe(status === 'validated_on_time_split');
    expect(view.checked.includes('Backtested on')).toBe(status === 'selected_by_backtest');
    expect(view.checked.includes('proven best plan')).toBe(status === 'optimal');
    expect(view.checked.includes('robustness checks passed')).toBe(earned(entry.sample.result));
  });
});

describe('the dashboard shows each result as what it is', () => {
  const dash = async (entry: (typeof DEMO_SAMPLES)[number]) =>
    sampleBlock(await panel(entry.sample.result.industry, 'dashboard'), entry.id);

  it.each(of('forecast'))('%s: a line with its 80 and 95 percent bands', async (_id, entry) => {
    const block = await dash(entry);
    expect(entry.sample.result.outputs.levels).toEqual([80, 95]);
    expect(all(block, (n) => n.tag === 'polygon')).toHaveLength(2);
    expect(textOf(block)).toContain('80% range');
    expect(textOf(block)).toContain('95% range');
    const line = all(block, (n) => n.tag === 'polyline')[0];
    expect(line.attrs.points.split(' ')).toHaveLength(entry.sample.result.outputs.forecast.length);
  });

  it.each(entries.filter(([, e]) => OPTIMISATION.includes(e.sample.result.capability)))(
    '%s: stances, the rule, the constraints and the sensitivity strip', async (_id, entry) => {
      const block = await dash(entry);
      const text = textOf(block);
      const comparison = entry.sample.result.comparison!;
      for (const title of ['Scenario comparison', 'Baseline comparison', 'Constraints check', 'Sensitivity']) {
        expect(text).toContain(title);
      }
      for (const name of ['conservative', 'balanced', 'aggressive']) expect(text).toContain(name);
      expect(text).toContain('vs a simple rule');
      expect(text).toContain(comparison.baseline.rule);
      expect(all(block, (n) => n.attrs['data-run'] !== undefined))
        .toHaveLength(2 * comparison.sensitivity.inputs.length);
      for (const line of entry.sample.result.constraints) expect(text).toContain(line);
    });

  it.each(of('allocate'))('%s: one entry for each item given an amount', async (_id, entry) => {
    const view = buildViewModel(entry);
    const chosen = entry.sample.result.outputs.allocation.filter((a: any) => Math.abs(a.value) > 1e-9);
    expect(view.allocation!.rows.map((r) => r.id.text).sort()).toEqual(chosen.map((a: any) => a.id).sort());
    expect(view.allocation!.rows.every((r) => r.share > 0 && r.share <= 1)).toBe(true);
    expect(view.constraints!.rows.every((r) => r.state !== 'outside the limit')).toBe(true);
  });

  it.each(of('schedule'))('%s: a timeline block for each assignment', async (_id, entry) => {
    const block = await dash(entry);
    expect(all(block, (n) => n.attrs['data-block'] !== undefined))
      .toHaveLength(entry.sample.result.outputs.assignments.length);
    for (const lane of buildViewModel(entry).timeline!.lanes) {
      for (const b of lane.blocks) expect(b.left >= 0 && b.left + b.width <= 1 + 1e-9 && b.width > 0).toBe(true);
    }
  });

  it.each(of('simulate'))('%s: its percentiles in order', async (_id, entry) => {
    const marks = buildViewModel(entry).simulation!.marks;
    expect(marks.map((m) => m.name.value)).toEqual([5, 25, 50, 75, 95]);
    expect(marks.map((m) => m.value.value)).toEqual([...marks.map((m) => m.value.value)].sort((a, b) => a - b));
    expect(all(await dash(entry), (n) => n.attrs['data-mark'] !== undefined)).toHaveLength(5);
  });

  it.each(of('predict'))('%s: the AUC of the later period as its headline', async (_id, entry) => {
    const result = entry.sample.result;
    const used = result.outputs.metrics.find((m: any) => m.model === result.outputs.model_used);
    const view = buildViewModel(entry);
    expect(view.tile!.value.value).toBe(used.auc);
    expect(textOf(await dash(entry))).toContain('Validated on a later time period');
  });
});

describe('the decisions tab', () => {
  it.each(entries)('%s: summary, recommendation, trace and review', async (_id, entry) => {
    const result = entry.sample.result;
    const block = sampleBlock(await panel(result.industry, 'decisions'), entry.id);
    const text = textOf(block);
    const parts = all(block, (n) => n.attrs['data-summary'] !== undefined);
    expect(parts.map((p) => p.attrs['data-summary'])).toEqual(['shows', 'decide', 'check']);
    for (const line of Object.values(result.plain_summary!).flat()) expect(text).toContain(line);
    const recommended = all(block, (n) => n.attrs['data-recommendation'] !== undefined);
    expect(recommended.length).toBe(OPTIMISATION.includes(result.capability) ? 1 : 0);
    if (recommended.length) expect(textOf(recommended[0])).toContain('Stated trade-offs');
    else expect(text).toContain('This result recommends no option.');
    const trace = textOf(all(block, (n) => n.attrs['data-trace'] !== undefined)[0]);
    for (const value of [result.method.name, result.method.version, result.provenance, result.data_sufficiency.level,
      result.inputs.dataset_hash, ...result.assumptions, ...result.unknowns]) expect(trace).toContain(value);
    expect(trace).toContain(`fallback used${result.fallback_used ? 'yes' : 'no'}`);
    expect(text).toContain('Send for human review');
  });

  it('keeps the review button to this page: no request, storage or form anywhere in the demo components', () => {
    const folder = path.join(REPO, 'Frontend/components/ordi');
    for (const name of fs.readdirSync(folder).filter((f) => f.endsWith('.tsx'))) {
      const source = fs.readFileSync(path.join(folder, name), 'utf8');
      expect(source, name).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|axios|localStorage|sessionStorage|<form|'use server'/);
    }
  });
});

describe('which tab an address opens', () => {
  it.each([
    ['', '', 'dashboard'], ['?tab=dashboard', '', 'dashboard'], ['?tab=decisions', '', 'decisions'],
    ['?tab=report', '', 'report'], ['?tab=nope', '', 'dashboard'], ['?x=1&tab=report', '', 'report'],
    ['', '#media_mix', 'report'], ['', '#dash-media_mix', 'dashboard'], ['', '#dec-media_mix', 'decisions'],
    ['?tab=decisions', '#media_mix', 'decisions'], ['', '#', 'dashboard'],
  ])('%s%s opens %s', (search, hash, tab) => {
    expect(tabFor(search, hash)).toBe(tab);
  });

  it.each([
    [0, 'ArrowRight', 1], [2, 'ArrowRight', 0], [0, 'ArrowLeft', 2], [1, 'Home', 0], [1, 'End', 2], [1, 'Enter', null],
    [1, 'Tab', null],
  ])('from tab %d, %s moves to %s', (from, key, to) => {
    expect(nextTab(from, key, TABS.length)).toBe(to);
  });
});
