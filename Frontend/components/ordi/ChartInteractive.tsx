'use client';
// The interactive chart. ChartHost loads this file only when the Dashboard tab is shown.
import React, { useId, useReducer, useRef } from 'react';
import { INITIAL, isBrush, reduce, takes, type Action, type ChartState, type Zoom } from '@/lib/ordi-demo/chart-state';
import { pointsOf, type ChartSpec } from '@/lib/ordi-demo/chart-view';
import ChartFrame, { Notes, Tooltip } from './ChartFrame';
import { Line } from './Figures';

const control =
  'ordi-control rounded-maa-control border px-2.5 py-1 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';
const ZOOMS: [Zoom, string][] = [
  ['in', 'Zoom in'], ['out', 'Zoom out'], ['earlier', 'Earlier'], ['later', 'Later'], ['all', 'Show all'],
];
export const HELP = 'Point at the chart, or focus it and use the arrow keys, to read exact values. Home and End jump to the ends; Escape closes.';
export const ZOOM_HELP = 'Drag across the plot, or press plus and minus, to zoom; Shift with an arrow moves the window.';

interface BodyProps {
  spec: ChartSpec;
  state: ChartState;
  act: (action: Action) => void;
}

/** Everything the interactive chart draws for one state. Separate from the state, so each state can be rendered. */
export function ChartBody({ spec, state, act }: BodyProps) {
  const help = useId();
  /** Where a brush began: the position it was nearest to, and where on screen. */
  const drag = useRef<{ from: number; x: number } | null>(null);
  const view = spec.views[state.view];
  const points = pointsOf(view, state.hidden);
  const point = state.active === null ? null : points[state.active] ?? null;
  const [first, last] = state.range ?? [0, points.length - 1];

  /** The position of a line chart nearest to the pointer. */
  const nearest = (event: React.PointerEvent<HTMLElement>) => {
    if (view.kind !== 'line') return 0;
    const box = (event.currentTarget.querySelector('[data-plot-box]') ?? event.currentTarget).getBoundingClientRect();
    const low = view.x[first].at;
    const wanted = low + ((event.clientX - box.left) / box.width) * (view.x[last].at - low);
    const away = view.x.slice(first, last + 1).map((x) => Math.abs(x.at - wanted));
    return first + away.indexOf(Math.min(...away));
  };
  const line = view.kind === 'line' ? {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => act({ type: 'point', point: nearest(e) }),
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      drag.current = { from: nearest(e), x: e.clientX };
      // The release is heard even outside the plot, so a drag to the edge still ends.
      if (spec.zoom) e.currentTarget.setPointerCapture?.(e.pointerId);
      act({ type: 'point', point: drag.current.from });
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const began = drag.current;
      drag.current = null;
      if (spec.zoom && began && isBrush(began.x, e.clientX, began.from, nearest(e))) {
        act({ type: 'brush', from: began.from, to: nearest(e) });
      }
    },
    onPointerCancel: () => { drag.current = null; },
  } : {};

  return (
    <div data-chart-live="" className="min-w-0 space-y-2">
      {spec.choice && (
        <div role="group" aria-label={spec.choice.label} className="flex flex-wrap items-center gap-2">
          <span aria-hidden="true" className="text-xs text-maa-62">{spec.choice.label}</span>
          {spec.choice.options.map((name, i) => (
            <button key={i} type="button" data-choice={i} aria-pressed={state.view === i} className={control}
              onClick={() => act({ type: 'view', view: i })}>
              <Line parts={name} />
            </button>
          ))}
        </div>
      )}
      {view.series.length > 1 && (
        <div role="group" aria-label="Show or hide series" className="flex flex-wrap gap-2">
          {view.series.map((s) => {
            const on = !state.hidden.includes(s.id);
            const only = on && view.series.length - state.hidden.length === 1;
            return (
              <button key={s.id} type="button" data-legend={s.id} aria-pressed={on} aria-disabled={only || undefined}
                className={`${control} inline-flex items-center gap-1.5`}
                onClick={() => act({ type: 'toggle', series: s.id })}>
                <span aria-hidden="true" className={`ordi-swatch ${on ? '' : 'ordi-swatch-off'} ordi-tone-${s.tone}`} />
                <span><Line parts={s.name} /></span>
              </button>
            );
          })}
        </div>
      )}
      {spec.zoom && (
        <div role="group" aria-label="Zoom" className="flex flex-wrap gap-2">
          {ZOOMS.map(([zoom, label]) => (
            <button key={zoom} type="button" data-zoom={zoom} className={control}
              aria-disabled={(!state.range && zoom !== 'in') || undefined}
              onClick={() => act({ type: 'zoom', zoom })}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div role="application" aria-roledescription="chart" aria-label={spec.title} aria-describedby={help} tabIndex={0}
        data-chart-focus=""
        className={`peer relative min-w-0 rounded-maa-chip focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
          view.kind === 'line' ? 'ordi-brush' : ''}`}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey || !takes(spec, e.key, state)) return;
          e.preventDefault();
          act({ type: 'key', key: e.key, shift: e.shiftKey });
        }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') act({ type: 'point', point: null }); }}
        onBlur={() => act({ type: 'point', point: null })}
        {...line}>
        <ChartFrame view={view} hidden={state.hidden} active={state.active} range={state.range}
          onPoint={(i) => act({ type: 'point', point: i })} tooltip={point && <Tooltip point={point} />} />
      </div>
      {/* What the tooltip shows, said aloud. Always present, so a change is announced. */}
      <p role="status" className="sr-only" data-announce="">
        {point && (
          <>
            <Line parts={point.title} />
            {point.values.map((v, i) => (
              <React.Fragment key={i}>; <Line parts={v.label} />: <Line parts={[v.fig]} /></React.Fragment>
            ))}
          </>
        )}
      </p>
      <Notes view={view} />
      <p id={help} className="sr-only text-xs text-maa-62 peer-focus-visible:not-sr-only">
        {HELP}{spec.zoom && ` ${ZOOM_HELP}`}
      </p>
    </div>
  );
}

export default function ChartInteractive({ spec }: { spec: ChartSpec }) {
  const [state, act] = useReducer((s: ChartState, a: Action) => reduce(spec, s, a), INITIAL);
  return <ChartBody spec={spec} state={state} act={act} />;
}
