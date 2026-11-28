// The shapes a Dashboard chart can take, and what can be read from one. Safe for the browser: nothing here reads a
// stored result. lib/ordi-demo/chart-model.ts fills these in.
import type { Fig, Part, Txt } from './view-model';

export type Tone = 1 | 2 | 3;
export interface Series { id: string; name: Part[]; tone: Tone }
export interface Value { label: Part[]; fig: Fig }

export interface LineView {
  kind: 'line';
  /** One entry per position along the chart; `at` is that position in the units of the axis. */
  x: { label: Part[]; at: number }[];
  /** Widest first, so a narrower band is drawn on top. */
  bands: { series: string; lo: Fig[]; hi: Fig[] }[];
  lines: { series: string; points: Fig[]; marked?: number[] }[];
}
export interface BarView {
  kind: 'bars';
  rows: { label: Part[]; values: { series: string; fig: Fig }[]; more?: Value[]; note?: string }[];
  /** shared: one scale for all rows; row: each row its own, for unlike units; unit: zero to one, for shares. */
  scale: 'shared' | 'row' | 'unit';
}
export interface RangeView {
  kind: 'range';
  rows: { label: Part[]; range?: { series: string; lo: Fig; hi: Fig }; marks: { series: string; fig: Fig }[] }[];
  /** Draw a line at zero. */
  zero: boolean;
}
export interface LaneView {
  kind: 'lanes';
  lanes: { series: string; label: Txt; blocks: { label: Txt; start: Fig; end: Fig; more: Value[] }[] }[];
  attr: 'data-block' | 'data-stop';
}
export interface UnitView { kind: 'units'; items: { label: Txt; value: Fig; series: 'chosen' | 'left' }[] }
export type Shape = LineView | BarView | RangeView | LaneView | UnitView;
export type ChartView = Shape & { series: Series[]; notes?: Part[][] };

export interface ChartSpec {
  id: string;
  title: string;
  /** The text alternative. */
  text: Part[];
  views: ChartView[];
  /** A switch between the views. */
  choice?: { label: string; options: Part[][] };
  zoom?: boolean;
}

/** The stored number in full, with thousands separators. Nothing is rounded. */
export function exact(n: number): string {
  let text = String(n);
  if (text.includes('e')) text = n.toFixed(20).replace(/\.?0+$/, '');
  const [whole, places] = text.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return places ? `${grouped}.${places}` : grouped;
}

/** One thing a pointer or the arrow keys can land on, with the stored values it holds. */
export interface Point { title: Part[]; values: Value[] }

export function pointsOf(view: ChartView, hidden: readonly string[] = []): Point[] {
  const seen = (series: string) => !hidden.includes(series);
  const nameOf = (series: string) => view.series.find((s) => s.id === series)!.name;
  const named = (series: string, fig: Fig): Value => ({ label: nameOf(series), fig });
  switch (view.kind) {
    case 'line':
      return view.x.map((x, i) => ({
        title: x.label,
        values: [
          ...view.lines.filter((l) => seen(l.series)).map((l) => named(l.series, l.points[i])),
          ...[...view.bands].reverse().filter((b) => seen(b.series)).flatMap((b) => [
            { label: [...nameOf(b.series), ', low'], fig: b.lo[i] },
            { label: [...nameOf(b.series), ', high'], fig: b.hi[i] },
          ]),
        ],
      }));
    case 'bars':
      return view.rows.map((row) => ({
        title: row.label,
        values: [...row.values.filter((v) => seen(v.series)).map((v) => named(v.series, v.fig)), ...(row.more ?? [])],
      }));
    case 'range':
      return view.rows.map((row) => ({
        title: row.label,
        values: [
          ...(row.range && seen(row.range.series)
            ? [{ label: ['interval low'], fig: row.range.lo }, { label: ['interval high'], fig: row.range.hi }] : []),
          ...row.marks.filter((v) => seen(v.series)).map((v) => named(v.series, v.fig)),
        ],
      }));
    case 'lanes':
      return view.lanes.filter((lane) => seen(lane.series)).flatMap((lane) => lane.blocks.map((b) => ({
        title: [lane.label, ' · ', b.label] as Part[],
        values: [{ label: ['start'], fig: b.start }, { label: ['end'], fig: b.end }, ...b.more],
      })));
    case 'units':
      return view.items.filter((item) => seen(item.series)).map((item) => ({
        title: [item.label], values: [{ label: nameOf(item.series), fig: item.value }],
      }));
  }
}

/** A cell of the data table: a sentence of ours, or one stored number in full. */
export type Cell = Part[] | { exact: Fig } | null;
export interface Table { head: Part[][]; rows: Cell[][] }

export function tableOf(view: ChartView): Table {
  const full = (fig: Fig | undefined): Cell => (fig ? { exact: fig } : null);
  if (view.kind === 'lanes') {
    const more = view.lanes[0]?.blocks[0]?.more.map((v) => v.label) ?? [];
    return {
      head: [['resource'], ['work'], ['start'], ['end'], ...more],
      rows: view.lanes.flatMap((lane) => lane.blocks.map((b) =>
        [[lane.label], [b.label], full(b.start), full(b.end), ...b.more.map((v) => full(v.fig))])),
    };
  }
  if (view.kind === 'units') {
    return {
      head: [['item'], ['stored value'], ['state']],
      rows: view.items.map((item) =>
        [[item.label], full(item.value), [item.series === 'chosen' ? 'chosen' : 'not chosen']]),
    };
  }
  const points = pointsOf(view);
  // A column for every label any point has, in the order first seen. A label is told apart by what it says.
  const key = (label: Part[]) => label.map((p) => (typeof p === 'string' ? p : p.text)).join('');
  const columns = new Map<string, Part[]>();
  for (const p of points) for (const v of p.values) columns.set(key(v.label), v.label);
  return {
    head: [['entry'], ...columns.values()],
    rows: points.map((p) => [
      p.title, ...[...columns.keys()].map((c) => full(p.values.find((v) => key(v.label) === c)?.fig)),
    ]),
  };
}
