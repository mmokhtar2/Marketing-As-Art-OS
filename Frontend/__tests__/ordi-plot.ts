// Checks the drawing itself: every mark of a chart names the stored values it shows, and sits where those values put
// it. The values are read from docs/ordi by ordi-trace.ts and the positions are worked out here a second time.
import type { ChartView } from '@/lib/ordi-demo/chart-view';
import type { Fig } from '@/lib/ordi-demo/view-model';
import { all, derive, type Node } from './ordi-trace';

const DRAWN = new Set(['polygon', 'polyline', 'circle', 'rect', 'path', 'line', 'ellipse']);
const MARKS = ['ordi-mark', 'ordi-dot', 'ordi-span', 'ordi-unit'];

const classes = (n: Node) => (n.attrs.class ?? '').split(/\s+/);
const percent = (node: Node, name: string): number => {
  const found = new RegExp(`(?:^|;)${name}:([-\\d.e]+)%`).exec(node.attrs.style ?? '');
  return found ? Number(found[1]) : NaN;
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Every figure a view plots, by the shape it takes. */
function plottedFigs(view: ChartView): Fig[] {
  switch (view.kind) {
    case 'line': return [...view.lines.flatMap((l) => l.points), ...view.bands.flatMap((b) => [...b.lo, ...b.hi])];
    case 'bars': return view.rows.flatMap((r) => r.values.map((v) => v.fig));
    case 'range': return view.rows.flatMap((r) => [
      ...(r.range ? [r.range.lo, r.range.hi] : []), ...r.marks.map((m) => m.fig),
    ]);
    case 'lanes': return view.lanes.flatMap((l) => l.blocks.flatMap((b) => [b.start, b.end]));
    case 'units': return view.items.map((i) => i.value);
  }
}

/** The stored paths a view should have on screen when the given series are off and a line chart shows `range`. */
export function expectedPaths(view: ChartView, hidden: string[] = [], range: [number, number] | null = null): string[] {
  const on = (series: string) => !hidden.includes(series);
  let figs: Fig[];
  switch (view.kind) {
    case 'line': {
      const [first, last] = range ?? [0, view.x.length - 1];
      const cut = (list: Fig[]) => list.slice(first, last + 1);
      figs = [
        ...view.lines.filter((l) => on(l.series)).flatMap((l) => cut(l.points)),
        ...view.bands.filter((b) => on(b.series)).flatMap((b) => [...cut(b.lo), ...cut(b.hi)]),
      ];
      break;
    }
    case 'bars': figs = view.rows.flatMap((r) => r.values.filter((v) => on(v.series)).map((v) => v.fig)); break;
    case 'range': figs = view.rows.flatMap((r) => [
      ...(r.range && on(r.range.series) ? [r.range.lo, r.range.hi] : []),
      ...r.marks.filter((m) => on(m.series)).map((m) => m.fig),
    ]); break;
    case 'lanes': figs = view.lanes.filter((l) => on(l.series)).flatMap((l) => l.blocks.flatMap((b) => [b.start, b.end]));
      break;
    case 'units': figs = view.items.filter((i) => on(i.series)).map((i) => i.value);
  }
  return [...new Set(figs.flatMap((f) => f.paths))].sort();
}

/**
 * Every complaint about the marks under `root`, one chart showing `view` of the stored `result`: a mark that names no
 * value, a value the result does not hold, a mark that is not where its value puts it. Also returns the paths drawn.
 */
export function misdrawn(root: Node, result: any, view: ChartView): { problems: string[]; paths: string[] } {
  const problems: string[] = [];
  const paths = new Set<string>();
  const areas = all(root, (n) => n.attrs['data-plot-area'] !== undefined);
  if (areas.length !== 1) return { problems: [`${areas.length} plot areas`], paths: [] };
  const area = areas[0];

  for (const n of all(area, (x) => DRAWN.has(x.tag) || MARKS.some((m) => classes(x).includes(m)))) {
    if (n.attrs['data-plot'] === undefined) problems.push(`a <${n.tag} class="${n.attrs.class}"> names no value`);
  }
  const marks = all(area, (n) => n.attrs['data-plot'] !== undefined).map((node) => {
    const named: [string, string[]][] = JSON.parse(node.attrs['data-plot']);
    const values = named.map(([op, from]) => {
      from.forEach((p) => paths.add(p));
      try {
        return derive(result, op, from);
      } catch (error) {
        problems.push((error as Error).message);
        return NaN;
      }
    });
    return { node, values, named };
  });
  if (!marks.length) problems.push('nothing is plotted');

  // The scale, from the stored values alone.
  const stored = (figs: Fig[]) => figs.map((f) => derive(result, f.op, f.paths));
  const place = (v: number, low: number, high: number) => (high > low ? ((v - low) / (high - low)) * 100 : NaN);
  const wrong = (what: string, got: number, wanted: number) => {
    if (!near(got, wanted)) problems.push(`${what} is at ${got}, its value puts it at ${wanted}`);
  };

  if (view.kind === 'line') {
    const shown = marks.flatMap((m) => m.values);
    const low = Math.min(...shown);
    const high = Math.max(...shown);
    const up = (v: number) => (high > low ? 100 - place(v, low, high) : 50);
    for (const { node, values } of marks) {
      if (node.tag === 'polygon' || node.tag === 'polyline') {
        const points = node.attrs.points.split(' ').map((p) => p.split(',').map(Number));
        if (points.length !== values.length) problems.push(`${points.length} points for ${values.length} values`);
        points.forEach(([, y], i) => wrong(`point ${i}`, y, up(values[i])));
        if (node.tag === 'polyline' && points.some(([x], i) => i > 0 && x <= points[i - 1][0])) {
          problems.push('the points do not run left to right');
        }
      } else wrong('a dot', percent(node, 'top'), up(values[0]));
    }
  } else if (view.kind === 'bars') {
    const domain = (values: number[]): [number, number] =>
      (view.scale === 'unit' ? [0, 1] : [Math.min(0, ...values), Math.max(0, ...values)]);
    for (const { node, values, named } of marks) {
      const row = view.rows.find((r) => r.values.some((v) => v.fig.paths.join() === named[0][1].join()
        && node.attrs['data-series'] === v.series));
      if (!row) {
        problems.push(`a bar of ${named[0][1].join()} belongs to no row`);
        continue;
      }
      const [low, high] = domain(stored(view.scale === 'row' ? row.values.map((v) => v.fig) : plottedFigs(view)));
      const span = high - low;
      wrong('a bar', percent(node, 'left'), span > 0 ? ((Math.min(0, values[0]) - low) / span) * 100 : 0);
      wrong('a bar length', percent(node, 'width'), span > 0 ? (Math.abs(values[0]) / span) * 100 : 0);
    }
  } else if (view.kind === 'range') {
    const ends = [...stored(plottedFigs(view)), ...(view.zero ? [0] : [])];
    const low = Math.min(...ends);
    const high = Math.max(...ends);
    const x = (v: number) => (high > low ? place(v, low, high) : 50);
    for (const { node, values } of marks) {
      wrong('a mark', percent(node, 'left'), x(values[0]));
      if (values.length === 2) wrong('an interval length', percent(node, 'width'), x(values[1]) - x(values[0]));
    }
  } else if (view.kind === 'lanes') {
    const low = Math.min(...stored(view.lanes.flatMap((l) => l.blocks.map((b) => b.start))));
    const high = Math.max(...stored(view.lanes.flatMap((l) => l.blocks.map((b) => b.end))));
    for (const { node, values } of marks) {
      wrong('a block', percent(node, 'left'), place(values[0], low, high));
      wrong('a block length', percent(node, 'width'), place(values[1], low, high) - place(values[0], low, high));
    }
  } else {
    for (const { node, values } of marks) {
      if (classes(node).includes('ordi-fill') !== (values[0] === 1)) problems.push(`a cell of ${values[0]} is drawn wrong`);
    }
  }
  return { problems, paths: [...paths].sort() };
}
