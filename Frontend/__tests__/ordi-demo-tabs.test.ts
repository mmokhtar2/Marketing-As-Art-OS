// ORDI demo, phase 5C: the Dashboard, Decisions and Report tabs. The What-If tab beside them is also tested in
// ordi-demo-what-if.test.ts.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '@/app/demo/ordi/[industry]/page';
import { Tooltip } from '@/components/ordi/ChartFrame';
import { ChartBody } from '@/components/ordi/ChartInteractive';
import IndustryDemo from '@/components/ordi/IndustryDemo';
import { TABS, nextTab, tabFor } from '@/components/ordi/IndustryTabs';
import { PRECOMPUTED_LABEL, RUN_TOOLTIP } from '@/components/ordi/PrecomputedBar';
import { DEMO_SAMPLES, REFUSAL_SAMPLES, samplesFor } from '@/lib/ordi-demo';
import { buildCharts, type Slot } from '@/lib/ordi-demo/chart-model';
import {
  BRUSH_PIXELS, INITIAL, NARROWEST, isBrush, reduce, takes, zoomed, type Action, type ChartState,
} from '@/lib/ordi-demo/chart-state';
import { exact, pointsOf, tableOf, type ChartSpec } from '@/lib/ordi-demo/chart-view';
import { INDUSTRIES, WAVE_A, WAVE_B, type IndustrySlug } from '@/lib/ordi-demo/industries';
import { buildViewModel, compute, format, type ViewModel } from '@/lib/ordi-demo/view-model';
import { causalTerms, earned, framingTerms } from '@/lib/ordi-demo/wording';
import { expectedPaths, misdrawn } from './ordi-plot';
import { all, derive, ownWords, panelHtml, parse, shows, storedResult, textOf, untraced, type Node } from './ordi-trace';

const REPO = path.resolve(__dirname, '../..');
const SLUGS: IndustrySlug[] = [...WAVE_A, ...WAVE_B];
const OPTIMISATION = ['allocate', 'schedule', 'route'];
const NEW_TABS = ['dashboard', 'decisions', 'what-if'] as const;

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
  it('has four tabs, each tied to its panel, with the dashboard open', async () => {
    const root = parse(await page(slug));
    const tabs = all(root, (n) => n.attrs.role === 'tab');
    expect(tabs.map(textOf)).toEqual(['Dashboard', 'Decisions', 'Report', 'What-If']);
    expect(all(root, (n) => n.attrs.role === 'tablist')).toHaveLength(1);
    expect(tabs.map((t) => t.attrs['aria-selected'])).toEqual(['true', 'false', 'false', 'false']);
    expect(tabs.map((t) => t.attrs.tabindex)).toEqual(['0', '-1', '-1', '-1']);
    const panels = all(root, (n) => n.attrs.role === 'tabpanel');
    expect(panels.map((p) => p.attrs.id)).toEqual(tabs.map((t) => t.attrs['aria-controls']));
    expect(panels.map((p) => p.attrs['aria-labelledby'])).toEqual(tabs.map((t) => t.attrs.id));
    expect(panels.map((p) => 'hidden' in p.attrs)).toEqual([false, true, true, true]);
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
    ['?tab=what-if', '', 'what-if'], ['', '#wi-title', 'what-if'],
  ])('%s%s opens %s', (search, hash, tab) => {
    expect(tabFor(search, hash)).toBe(tab);
  });

  it.each([
    [0, 'ArrowRight', 1], [3, 'ArrowRight', 0], [0, 'ArrowLeft', 3], [1, 'Home', 0], [1, 'End', 3], [1, 'Enter', null],
    [1, 'Tab', null],
  ])('from tab %d, %s moves to %s', (from, key, to) => {
    expect(nextTab(from, key, TABS.length)).toBe(to);
  });
});

// Phase 5D: the Dashboard's charts.

const NOTHING = () => {};
const charted = entries.map(([id, entry]) => [id, entry, Object.values(buildCharts(entry)) as ChartSpec[]] as const);
/** One state of the interactive chart, inside the sample it belongs to, as the walker needs it. */
const live = (id: string, spec: ChartSpec, state: Partial<ChartState> = {}) => renderToStaticMarkup(createElement(
  'div', { 'data-sample': id }, createElement(ChartBody, { spec, state: { ...INITIAL, ...state }, act: NOTHING })));

/** Complaints about one rendered state: untraced numbers, misplaced or missing marks. */
function faults(id: string, spec: ChartSpec, state: Partial<ChartState> = {}): string[] {
  const full = { ...INITIAL, ...state };
  const view = spec.views[full.view];
  const html = live(id, spec, state);
  const { problems, paths } = misdrawn(parse(html), storedResult(id, false), view);
  const wanted = expectedPaths(view, full.hidden, full.range);
  return [
    ...untraced(html), ...problems,
    ...(paths.join() === wanted.join() ? [] : [`drew ${paths.length} stored values, expected ${wanted.length}`]),
  ].map((line) => `${spec.id} ${JSON.stringify(state)}: ${line}`);
}

describe.each(charted)('%s charts', (id, entry, specs) => {
  const result = () => storedResult(id, false);

  it('takes every plotted and written figure from the stored result', () => {
    const found = figures(specs);
    expect(found.length).toBeGreaterThan(0);
    for (const fig of found) expect(fig.value, fig.paths.join()).toBeCloseTo(derive(result(), fig.op, fig.paths), 9);
    expect(buildCharts(entry)).toEqual(buildCharts(entry));
  });

  it('puts each chart on the dashboard, with a text alternative and a data table', async () => {
    const block = sampleBlock(await panel(entry.sample.result.industry, 'dashboard'), id);
    const shown = all(block, (n) => n.attrs['data-chart'] !== undefined);
    expect(shown.map((n) => n.attrs['data-chart']).sort()).toEqual(specs.map((s) => s.id).sort());
    for (const chart of shown) {
      const spec = specs.find((s) => s.id === chart.attrs['data-chart'])!;
      expect(textOf(all(chart, (n) => n.attrs['data-chart-text'] !== undefined)[0]).length).toBeGreaterThan(20);
      expect(all(chart, (n) => n.attrs['data-chart-table'] !== undefined)).toHaveLength(1);
      expect(all(chart, (n) => n.attrs['data-table-view'] !== undefined)).toHaveLength(spec.views.length);
      // As served, before any script: the first view, every mark traced and in place.
      const drawn = misdrawn(chart, result(), spec.views[0]);
      expect(drawn.problems, spec.id).toEqual([]);
      expect(drawn.paths, spec.id).toEqual(expectedPaths(spec.views[0]));
    }
  });

  it('draws every view of the interactive chart from stored values alone', () => {
    for (const spec of specs) {
      spec.views.forEach((_, view) => expect(faults(id, spec, { view })).toEqual([]));
    }
  });

  it('stays traced with any one series switched off, and with all but one off', () => {
    for (const spec of specs) {
      spec.views.forEach((view, i) => {
        if (view.series.length < 2) return;
        const names = view.series.map((s) => s.id);
        for (const series of names) {
          // A chart with nothing left to draw for the series that stays is allowed to be empty of marks.
          for (const hidden of [[series], names.filter((n) => n !== series)]) {
            if (!expectedPaths(view, hidden).length) continue;
            expect(faults(id, spec, { view: i, hidden })).toEqual([]);
          }
        }
      });
    }
  });

  it('reads out the exact stored value at every point', () => {
    for (const spec of specs) {
      spec.views.forEach((view, i) => {
        const points = pointsOf(view);
        expect(points.length, spec.id).toBeGreaterThan(0);
        points.forEach((point) => {
          const html = renderToStaticMarkup(
            createElement('div', { 'data-sample': id }, createElement(Tooltip, { point })));
          expect(untraced(html), `${spec.id} view ${i}`).toEqual([]);
          const written = all(parse(html), (n) => n.attrs['data-exact'] !== undefined);
          expect(written.map((n) => Number(textOf(n).replace(/,/g, ''))))
            .toEqual(point.values.filter((v) => v.fig.op === 'value').map((v) => derive(result(), 'value', v.fig.paths)));
        });
        // One point on screen, in the tooltip and the spoken line.
        const html = live(id, spec, { view: i, active: points.length - 1 });
        expect(untraced(html)).toEqual([]);
        expect(all(parse(html), (n) => n.attrs['data-tooltip'] !== undefined), spec.id).toHaveLength(1);
        expect(textOf(all(parse(html), (n) => n.attrs['data-announce'] !== undefined)[0]).length).toBeGreaterThan(0);
      });
    }
  });

  it('lists every plotted value in the data table', () => {
    for (const spec of specs) {
      for (const view of spec.views) {
        const listed = new Set(figures(tableOf(view)).flatMap((f) => f.paths));
        for (const path of expectedPaths(view)) expect(listed.has(path), `${spec.id} ${path}`).toBe(true);
      }
    }
  });

  it('uses no causal or forbidden wording in any state', () => {
    for (const spec of specs) {
      spec.views.forEach((_, view) => {
        const words = ownWords(parse(live(id, spec, { view, active: 0 })));
        if (!earned(entry.sample.result)) expect(causalTerms(words), spec.id).toEqual([]);
        expect(framingTerms(words)).toEqual([]);
        expect(words).not.toMatch(/model validated|fairness controls|confidence|approve plan|\bapproved\b|\bupdated\b/i);
        expect(words).not.toMatch(/\d/);
      });
    }
  });
});

describe('the charts each kind of result gets', () => {
  const slots = (entry: (typeof DEMO_SAMPLES)[number]) => Object.keys(buildCharts(entry)) as Slot[];

  it.each(of('allocate'))('%s: allocation, limits and the comparisons', (_id, entry) => {
    expect(slots(entry)).toEqual(expect.arrayContaining(['allocation', 'limits', 'stances', 'sensitivity']));
  });

  it('draws the portfolio with every weight and the parts of its objective', () => {
    const entry = DEMO_SAMPLES.find((e) => e.id === 'financial_services__portfolio')!;
    const charts = buildCharts(entry);
    const weights = charts.allocation!.views[0];
    expect(weights.kind === 'bars' && weights.rows.length).toBe(entry.sample.result.outputs.allocation.length);
    const parts = charts.makeup!.views[0];
    expect(parts.kind === 'bars' && parts.rows.map((r) => r.values[0].fig.paths[0]))
      .toEqual(['outputs.objective.linear', 'outputs.objective.risk', 'outputs.objective.value']);
  });

  it.each(of('route'))('%s: vehicles by measure, and a block for every stop', async (_id, entry) => {
    expect(buildCharts(entry).vehicles!.views).toHaveLength(5);
    const stops = entry.sample.result.outputs.routes.flatMap((r: any) => r.stops);
    const block = sampleBlock(await panel(entry.sample.result.industry, 'dashboard'), entry.id);
    expect(all(block, (n) => n.attrs['data-stop'] !== undefined)).toHaveLength(stops.length);
  });

  it.each(of('simulate'))('%s: percentiles with a scenario switch, thresholds and input ranges', (_id, entry) => {
    const o = entry.sample.result.outputs;
    const charts = buildCharts(entry);
    expect(slots(entry)).toEqual(expect.arrayContaining(['percentiles', 'thresholds', 'ranges']));
    expect(charts.percentiles!.choice?.options).toHaveLength(o.scenarios.length);
    expect(charts.percentiles!.views).toHaveLength(Math.max(1, o.scenarios.length));
  });

  it.each(entries.filter(([, e]) => e.sample.result.comparison))('%s: a switch over the three settings', (_id, entry) => {
    const stances = buildCharts(entry).stances!;
    expect(stances.views).toHaveLength(3);
    stances.views.forEach((view, i) => expect(view.kind === 'bars' && view.rows[1].values.map((v) => v.fig.paths[0]))
      .toEqual([`comparison.stances.${i}.run.objective`]));
  });
});

describe('the mark checker catches what it must', () => {
  const forecastId = 'financial_services__revenue_forecast';
  const weightsId = 'financial_services__portfolio';
  const chartsOf = (id: string) => buildCharts(DEMO_SAMPLES.find((e) => e.id === id)!);
  const forecast = chartsOf(forecastId).forecast!;
  const weights = chartsOf(weightsId).allocation!;
  const check = (id: string, spec: ChartSpec, html: string) =>
    [...untraced(html), ...misdrawn(parse(html), storedResult(id, false), spec.views[0]).problems].join('; ');

  it.each([
    ['a moved point', forecast, forecastId,
      (h: string) => h.replace(/(<polyline[^>]* points="[^,]+,)[\d.]+/, '$17'), /its value puts it at/],
    ['a mark naming nothing', forecast, forecastId,
      (h: string) => h.replace(/ data-plot="[^"]*"/, ''), /names no value/],
    ['a mark naming another value', forecast, forecastId,
      (h: string) => h.replace(/(data-plot="[^"]*)outputs\.forecast\.0\.point/, '$1outputs.horizon'), /its value puts it at/],
    ['a stretched bar', weights, weightsId, (h: string) => h.replace(/width:[\d.]+%/, 'width:99%'), /bar length/],
    ['a mark drawn by hand', weights, weightsId,
      (h: string) => h.replace(/(<li data-row="0"[^>]*>)/, '$1<span class="ordi-mark"></span>'), /names no value/],
  ] as const)('%s', (_name, spec, id, damage, message) => {
    const html = live(id, spec);
    expect(check(id, spec, html)).toBe('');
    const damaged = damage(html);
    expect(damaged).not.toBe(html);
    expect(check(id, spec, damaged)).toMatch(message);
  });

  it('a rounded figure passed off as exact', () => {
    const html = live(forecastId, forecast, { active: 0 });
    const damaged = html.replace(/(data-exact="">)1,061\.934365/, '$11,061.93');
    expect(damaged).not.toBe(html);
    expect(untraced(damaged).join('; ')).toMatch(/is not exactly/);
  });
});

describe('exact figures', () => {
  it.each([
    [0, '0'], [856.75, '856.75'], [13122.754321, '13,122.754321'], [-1599.0055959000003, '-1,599.0055959000003'],
    [0.000025, '0.000025'], [10000, '10,000'], [1.005, '1.005'],
  ])('%d is written %s', (value, text) => {
    expect(exact(value)).toBe(text);
  });

  it('writes every plotted value of every chart so that it reads back unchanged', () => {
    for (const [, , specs] of charted) {
      for (const fig of figures(specs)) expect(Number(exact(fig.value).replace(/,/g, ''))).toBe(fig.value);
    }
  });
});

describe('zoom, legend, switch and keyboard', () => {
  const loadId = 'energy_utilities__load_forecast';
  const long = buildCharts(DEMO_SAMPLES.find((e) => e.id === loadId)!).forecast!;
  const portfolio = buildCharts(DEMO_SAMPLES.find((e) => e.id === 'financial_services__portfolio')!);
  const count = pointsOf(long.views[0]).length;
  const act = (state: ChartState, ...actions: Action[]) => actions.reduce((s, a) => reduce(long, s, a), state);
  const key = (name: string, shift = false): Action => ({ type: 'key', key: name, shift });

  it('reads points with the arrows, jumps with Home and End, and closes with Escape', () => {
    expect(act(INITIAL, key('ArrowRight')).active).toBe(0);
    expect(act(INITIAL, key('ArrowLeft')).active).toBe(count - 1);
    expect(act(INITIAL, key('ArrowRight'), key('ArrowRight'), key('ArrowDown')).active).toBe(2);
    expect(act(INITIAL, key('End'), key('ArrowRight')).active).toBe(count - 1);
    expect(act(INITIAL, key('End'), key('Home')).active).toBe(0);
    expect(act(INITIAL, key('End'), key('Escape')).active).toBeNull();
  });

  it('leaves keys it has no use for to the browser', () => {
    for (const name of ['Tab', 'Enter', ' ', 'PageDown', 'a']) expect(takes(long, name, INITIAL)).toBe(false);
    expect(takes(long, 'Escape', INITIAL)).toBe(false);
    expect(takes(long, 'Escape', { ...INITIAL, active: 1 })).toBe(true);
    expect(takes(portfolio.allocation!, '+', INITIAL)).toBe(false);
    expect(takes(long, '+', INITIAL)).toBe(true);
  });

  it('zooms in and out within the series, and moves the window', () => {
    const closer = act(INITIAL, { type: 'zoom', zoom: 'in' });
    expect(closer.range![1] - closer.range![0] + 1).toBe(Math.ceil(count / 2));
    let range: ChartState['range'] = null;
    for (let i = 0; i < 10; i += 1) range = zoomed(range, 'in', count, null);
    expect(range![1] - range![0] + 1).toBe(NARROWEST);
    for (let i = 0; i < 30; i += 1) range = zoomed(range, 'later', count, null);
    expect(range![1]).toBe(count - 1);
    for (let i = 0; i < 30; i += 1) range = zoomed(range, 'earlier', count, null);
    expect(range![0]).toBe(0);
    for (let i = 0; i < 10; i += 1) range = zoomed(range, 'out', count, null);
    expect(range).toBeNull();
    expect(act(closer, key('0')).range).toBeNull();
    expect(zoomed(null, 'in', 2, null)).toBeNull();
  });

  it('zooms to a brushed span, in either direction', () => {
    expect(act(INITIAL, { type: 'brush', from: 4, to: 11 }).range).toEqual([4, 11]);
    expect(act(INITIAL, { type: 'brush', from: 11, to: 4 }).range).toEqual([4, 11]);
    expect(act(INITIAL, { type: 'brush', from: count - 1, to: count - 2 }).range).toEqual([count - NARROWEST, count - 1]);
    expect(act(INITIAL, { type: 'brush', from: 0, to: count - 1 }).range).toBeNull();
  });

  it('takes a wavering click for a click, not a brush', () => {
    expect(isBrush(100, 101, 3, 4)).toBe(false);
    expect(isBrush(100, 100 + BRUSH_PIXELS, 3, 4)).toBe(true);
    expect(isBrush(100, 40, 4, 1)).toBe(true);
    expect(isBrush(100, 100 + BRUSH_PIXELS, 3, 3)).toBe(false);
  });

  it('keeps the window on the point being read', () => {
    const state = act(INITIAL, { type: 'brush', from: 2, to: 5 }, key('End'));
    expect(state.range).toEqual([count - 4, count - 1]);
    expect(act(state, key('Home')).range).toEqual([0, 3]);
    expect(act(state, key('ArrowLeft', true)).range![0]).toBe(count - 5);
  });

  it('draws only the zoomed span, still from stored values', () => {
    expect(faults(loadId, long, { range: [3, 9] })).toEqual([]);
    const root = parse(live(loadId, long, { range: [3, 9] }));
    expect(all(root, (n) => n.tag === 'polyline')[0].attrs.points.split(' ')).toHaveLength(7);
  });

  it('switches series off but never the last one', () => {
    const series = long.views[0].series.map((s) => s.id);
    let state = INITIAL;
    for (const id of series) state = act(state, { type: 'toggle', series: id });
    expect(state.hidden).toEqual(series.slice(0, -1));
    expect(act(state, { type: 'toggle', series: series[0] }).hidden).toEqual(series.slice(1, -1));
    expect(act(INITIAL, { type: 'toggle', series: 'nothing' })).toBe(INITIAL);
  });

  it('starts a view afresh when the switch is moved, and ignores one that is not there', () => {
    const stances = portfolio.stances!;
    const moved = reduce(stances, { ...INITIAL, active: 1, hidden: ['rule'] }, { type: 'view', view: 2 });
    expect(moved).toEqual({ ...INITIAL, view: 2 });
    expect(reduce(stances, moved, { type: 'view', view: 7 })).toBe(moved);
  });

  it('gives every control a name and a pressed state', () => {
    const root = parse(live(loadId, long, { hidden: ['band-0'] }));
    const buttons = all(root, (n) => n.tag === 'button');
    expect(buttons.every((b) => textOf(b).trim().length > 0 && b.attrs.type === 'button')).toBe(true);
    expect(all(root, (n) => n.attrs['data-legend'] !== undefined).map((n) => n.attrs['aria-pressed']))
      .toEqual(['true', 'false', 'true']);
    expect(all(root, (n) => n.attrs['data-zoom'] !== undefined)).toHaveLength(5);
    const plot = all(root, (n) => n.attrs['data-chart-focus'] !== undefined)[0];
    expect(plot.attrs.tabindex).toBe('0');
    expect(all(root, (n) => n.attrs.id === plot.attrs['aria-describedby'])).toHaveLength(1);
  });
});

describe('when the interactive charts are loaded', () => {
  const read = (file: string) => fs.readFileSync(path.join(REPO, 'Frontend', file), 'utf8');
  const sources = ['components/ordi', 'lib/ordi-demo', 'app/demo/ordi/[industry]'].flatMap((folder) =>
    fs.readdirSync(path.join(REPO, 'Frontend', folder)).filter((f) => /\.tsx?$/.test(f)).map((f) => `${folder}/${f}`));

  it('only by dynamic import, from the chart host, on the dashboard tab', () => {
    expect(sources.filter((f) => /from\s+'[^']*ChartInteractive'/.test(read(f)))).toEqual([]);
    expect(sources.filter((f) => read(f).includes("import('./ChartInteractive')")))
      .toEqual(['components/ordi/ChartHost.tsx']);
    expect(read('components/ordi/ChartHost.tsx')).toContain("!== 'dashboard') return undefined");
  });

  it('and no chart library with them', () => {
    expect(sources.filter((f) => /from\s+'recharts'|import\('recharts'\)/.test(read(f)))).toEqual([]);
  });
});
