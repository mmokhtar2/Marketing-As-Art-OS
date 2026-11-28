// What a reader has done to one chart: which view, which series are off, which point is read, how far it is zoomed.
// Pure, so every move is tested without a browser.
import { pointsOf, type ChartSpec } from './chart-view';

export interface ChartState {
  view: number;
  hidden: string[];
  active: number | null;
  /** First and last position shown on a line chart, or null for all of them. */
  range: [number, number] | null;
}

export type Zoom = 'in' | 'out' | 'earlier' | 'later' | 'all';
export type Action =
  | { type: 'view'; view: number }
  | { type: 'toggle'; series: string }
  | { type: 'point'; point: number | null }
  | { type: 'key'; key: string; shift?: boolean }
  | { type: 'zoom'; zoom: Zoom }
  | { type: 'brush'; from: number; to: number };

export const INITIAL: ChartState = { view: 0, hidden: [], active: null, range: null };
/** The fewest positions a zoomed line chart shows. */
export const NARROWEST = 3;

/** The shortest drag, in screen pixels, that counts as a brush; anything less is a click that wavered. */
export const BRUSH_PIXELS = 12;

export const isBrush = (fromX: number, toX: number, from: number, to: number) =>
  Math.abs(toX - fromX) >= BRUSH_PIXELS && from !== to;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** A window of `size` positions starting as near `from` as fits, or null if it is everything. */
function windowOf(from: number, size: number, count: number): [number, number] | null {
  const width = clamp(Math.round(size), Math.min(NARROWEST, count), count);
  if (width >= count) return null;
  const first = clamp(Math.round(from), 0, count - width);
  return [first, first + width - 1];
}

export function zoomed(range: ChartState['range'], zoom: Zoom, count: number, around: number | null): ChartState['range'] {
  const [first, last] = range ?? [0, count - 1];
  const size = last - first + 1;
  if (zoom === 'all') return null;
  if (zoom === 'earlier' || zoom === 'later') {
    const step = Math.max(1, Math.round(size / 4)) * (zoom === 'earlier' ? -1 : 1);
    return windowOf(first + step, size, count);
  }
  const next = zoom === 'in' ? Math.ceil(size / 2) : size * 2;
  const centre = around !== null && around >= first && around <= last ? around : (first + last) / 2;
  const width = clamp(next, Math.min(NARROWEST, count), count);
  return windowOf(centre - (width - 1) / 2, width, count);
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
const ZOOM_KEYS: Record<string, Zoom> = { '+': 'in', '=': 'in', '-': 'out', _: 'out', '0': 'all' };

/** Does the chart take this key? A key it does not take is left to the browser. */
export function takes(spec: ChartSpec, key: string, state: ChartState): boolean {
  if (key in STEPS || key === 'Home' || key === 'End') return true;
  if (key === 'Escape') return state.active !== null;
  return Boolean(spec.zoom) && key in ZOOM_KEYS;
}

export function reduce(spec: ChartSpec, state: ChartState, action: Action): ChartState {
  const view = spec.views[state.view];
  const count = pointsOf(view, state.hidden).length;
  // On a line chart the arrows stay on the whole series and the window follows them.
  const follow = (active: number): ChartState => {
    if (!state.range) return { ...state, active };
    const [first, last] = state.range;
    const size = last - first + 1;
    const range = active < first ? windowOf(active, size, count)
      : active > last ? windowOf(active - size + 1, size, count) : state.range;
    return { ...state, active, range };
  };
  switch (action.type) {
    case 'view':
      return spec.views[action.view] ? { ...state, view: action.view, active: null, hidden: [] } : state;
    case 'toggle': {
      if (!view.series.some((s) => s.id === action.series)) return state;
      const off = state.hidden.includes(action.series);
      // The last series stays: an empty chart says nothing.
      if (!off && view.series.length - state.hidden.length <= 1) return state;
      const hidden = off ? state.hidden.filter((s) => s !== action.series) : [...state.hidden, action.series];
      return { ...state, hidden, active: null };
    }
    case 'point':
      return { ...state, active: action.point === null || !count ? null : clamp(action.point, 0, count - 1) };
    case 'key': {
      if (action.key === 'Escape') return { ...state, active: null };
      if (spec.zoom && action.key in ZOOM_KEYS) {
        return reduce(spec, state, { type: 'zoom', zoom: ZOOM_KEYS[action.key] });
      }
      if (!count) return state;
      const step = STEPS[action.key];
      if (spec.zoom && action.shift && step) {
        return reduce(spec, state, { type: 'zoom', zoom: step > 0 ? 'later' : 'earlier' });
      }
      const [first, last] = state.range ?? [0, count - 1];
      if (action.key === 'Home') return follow(0);
      if (action.key === 'End') return follow(count - 1);
      if (!step) return state;
      return follow(state.active === null ? (step > 0 ? first : last) : clamp(state.active + step, 0, count - 1));
    }
    case 'zoom':
    case 'brush': {
      if (!spec.zoom) return state;
      const range = action.type === 'zoom' ? zoomed(state.range, action.zoom, count, state.active)
        : windowOf(Math.min(action.from, action.to), Math.abs(action.to - action.from) + 1, count);
      const gone = range && state.active !== null && (state.active < range[0] || state.active > range[1]);
      return { ...state, range, active: gone ? null : state.active };
    }
  }
}
