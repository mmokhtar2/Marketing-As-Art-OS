// Draws one view of a chart. No state: the server draws the first view with it, and ChartInteractive draws every
// later one. Positions are geometry; each mark names the stored values it shows (data-plot), and every figure written
// out is traced as everywhere else on these tabs.
import React from 'react';
import type { BarView, ChartView, LaneView, LineView, Point, RangeView, Series, UnitView } from '@/lib/ordi-demo/chart-view';
import type { Fig } from '@/lib/ordi-demo/view-model';
import { Exact, Line, Num } from './Figures';

export interface FrameProps {
  view: ChartView;
  hidden?: readonly string[];
  active?: number | null;
  /** First and last position of a line chart. */
  range?: [number, number] | null;
  /** The point the pointer is on. Absent in the server's drawing, which cannot be pointed at. */
  onPoint?: (point: number | null) => void;
  /** Drawn beside the active point. */
  tooltip?: React.ReactNode;
}

const plot = (...figs: Fig[]) => JSON.stringify(figs.map((f) => [f.op, f.paths]));
const share = (value: number, low: number, high: number) => (high > low ? ((value - low) / (high - low)) * 100 : 0);
const lowest = (figs: Fig[]) => figs.reduce((a, b) => (b.value < a.value ? b : a));
const highest = (figs: Fig[]) => figs.reduce((a, b) => (b.value > a.value ? b : a));
const tone = (series: Series[], id: string) => `ordi-tone-${series.find((s) => s.id === id)!.tone}`;

export function Tooltip({ point }: { point: Point }) {
  return (
    <div data-tooltip="" aria-hidden="true" className="ordi-tooltip rounded-maa-chip border p-2 text-xs">
      <p className="break-words font-semibold"><Line parts={point.title} /></p>
      <dl className="mt-1">
        {point.values.map((v, i) => (
          <div key={i} className="flex flex-wrap justify-between gap-x-3">
            <dt className="min-w-0 break-words text-maa-72"><Line parts={v.label} /></dt>
            <dd className="ml-auto break-all text-right font-mono"><Exact fig={v.fig} /></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Pointer handlers for one thing that can be read; nothing when there is no one to tell. */
const over = (onPoint: FrameProps['onPoint'], point: number) =>
  onPoint ? { onPointerEnter: () => onPoint(point), onClick: () => onPoint(point) } : {};

function Swatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={`ordi-swatch ${className}`} />;
}

function Lines({ view, hidden = [], active = null, range, tooltip }: FrameProps & { view: LineView }) {
  const [first, last] = range ?? [0, view.x.length - 1];
  const shown = view.x.map((_, i) => i).slice(first, last + 1);
  const lines = view.lines.filter((l) => !hidden.includes(l.series));
  const bands = view.bands.filter((b) => !hidden.includes(b.series));
  const figs = [
    ...lines.flatMap((l) => shown.map((i) => l.points[i])),
    ...bands.flatMap((b) => shown.flatMap((i) => [b.lo[i], b.hi[i]])),
  ];
  const low = lowest(figs);
  const high = highest(figs);
  const x = (i: number) => (shown.length === 1 ? 50 : share(view.x[i].at, view.x[first].at, view.x[last].at));
  const y = (v: number) => (high.value > low.value ? 100 - share(v, low.value, high.value) : 50);
  const at = active !== null && active >= first && active <= last ? active : null;
  return (
    <div className="min-w-0 space-y-1">
      <p className="font-mono text-xs text-maa-62">Top of scale <Num fig={high} /></p>
      <div data-plot-area="" className="ordi-plot relative h-44 sm:h-56">
        <div data-plot-box="" className="absolute inset-2">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"
            className="absolute inset-0 h-full w-full overflow-visible">
            {bands.map((band) => {
              const k = view.series.findIndex((s) => s.id === band.series);
              return (
                <polygon key={band.series} data-band={band.series} className={tone(view.series, band.series)}
                  fill="var(--ordi-tone)" fillOpacity={k === 1 ? 0.45 : 0.25}
                  data-plot={plot(...shown.map((i) => band.hi[i]), ...[...shown].reverse().map((i) => band.lo[i]))}
                  points={[
                    ...shown.map((i) => `${x(i)},${y(band.hi[i].value)}`),
                    ...[...shown].reverse().map((i) => `${x(i)},${y(band.lo[i].value)}`),
                  ].join(' ')} />
              );
            })}
            {lines.map((line) => shown.length > 1 && (
              <polyline key={line.series} data-line={line.series} className={tone(view.series, line.series)}
                fill="none" stroke="var(--ordi-tone)" strokeWidth="2" vectorEffect="non-scaling-stroke"
                strokeDasharray={line.series === 'stress' ? '6 4' : undefined}
                data-plot={plot(...shown.map((i) => line.points[i]))}
                points={shown.map((i) => `${x(i)},${y(line.points[i].value)}`).join(' ')} />
            ))}
          </svg>
          {at !== null && (
            <span data-guide="" aria-hidden="true" className="ordi-cross absolute inset-y-0 w-px"
              style={{ left: `${x(at)}%` }} />
          )}
          {lines.flatMap((line) => shown
            .filter((i) => shown.length === 1 || i === at || line.marked?.includes(i))
            .map((i) => (
              <span key={`${line.series}-${i}`} aria-hidden="true"
                {...(line.marked?.includes(i) && { 'data-mark': '' })} data-plot={plot(line.points[i])}
                className={`ordi-mark ordi-dot ${tone(view.series, line.series)}`}
                style={{ left: `${x(i)}%`, top: `${y(line.points[i].value)}%` }} />
            )))}
          {/* The tooltip sits beside the point, on the side with more room, and never past the edge of the plot. */}
          {at !== null && tooltip && (
            <div className="absolute top-0 z-20 w-56 max-w-full"
              style={{
                left: `max(0px, min(calc(100% - 14rem), calc(${x(at)}% ${x(at) > 50 ? '- 14rem - 8px' : '+ 8px'})))`,
              }}>
              {tooltip}
            </div>
          )}
        </div>
      </div>
      <p className="font-mono text-xs text-maa-62">Bottom of scale <Num fig={low} /></p>
      <p className="flex justify-between gap-2 font-mono text-xs text-maa-72">
        <span><Line parts={view.x[first].label} /></span>
        <span className="text-right"><Line parts={view.x[last].label} /></span>
      </p>
    </div>
  );
}

function Bars({ view, hidden = [], active, onPoint, tooltip }: FrameProps & { view: BarView }) {
  const domain = (values: number[]): [number, number] =>
    (view.scale === 'unit' ? [0, 1] : [Math.min(0, ...values), Math.max(0, ...values)]);
  const shared = domain(view.rows.flatMap((r) => r.values.map((v) => v.fig.value)));
  return (
    <ul data-plot-area="" className="min-w-0 space-y-1">
      {view.rows.map((row, i) => {
        const [low, high] = view.scale === 'row' ? domain(row.values.map((v) => v.fig.value)) : shared;
        return (
          <li key={i} data-row={i} {...over(onPoint, i)}
            className={`ordi-row relative grid grid-cols-1 gap-x-3 rounded-maa-chip px-1 py-1 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:items-center ${
              active === i ? 'ordi-row-active' : ''}`}>
            <span className="min-w-0 break-words text-xs">
              <Line parts={row.label} />
              {row.note && <span className="text-maa-accent-label"> ({row.note})</span>}
            </span>
            <span className="min-w-0 space-y-0.5">
              {row.values.filter((v) => !hidden.includes(v.series)).map((v) => (
                <span key={v.series} className="grid grid-cols-[minmax(0,1fr)_minmax(4.5rem,max-content)] items-center gap-2">
                  <span aria-hidden="true" className="ordi-track relative block h-3 rounded-full">
                    <span data-plot={plot(v.fig)} data-series={v.series}
                      className={`ordi-mark ordi-fill absolute inset-y-0 rounded-full ${tone(view.series, v.series)} ${
                        v.fig.value === 0 ? '' : 'min-w-[2px]'}`}
                      style={{
                        left: `${share(Math.min(0, v.fig.value), low, high)}%`,
                        width: `${high > low ? (Math.abs(v.fig.value) / (high - low)) * 100 : 0}%`,
                      }} />
                  </span>
                  <span className="text-right font-mono text-xs"><Num fig={v.fig} /></span>
                </span>
              ))}
            </span>
            {active === i && tooltip && <div className="absolute right-0 top-full z-20 w-64 max-w-full">{tooltip}</div>}
          </li>
        );
      })}
    </ul>
  );
}

function Ranges({ view, hidden = [], active, onPoint, tooltip }: FrameProps & { view: RangeView }) {
  const every = view.rows.flatMap((r) => [
    ...(r.range ? [r.range.lo.value, r.range.hi.value] : []), ...r.marks.map((m) => m.fig.value),
  ]);
  const ends = view.zero ? [0, ...every] : every;
  const low = Math.min(...ends);
  const high = Math.max(...ends);
  const x = (v: number) => (high > low ? share(v, low, high) : 50);
  return (
    <ul data-plot-area="" className="min-w-0 space-y-2">
      {view.rows.map((row, i) => {
        const marks = row.marks.filter((m) => !hidden.includes(m.series));
        const span = row.range && !hidden.includes(row.range.series) ? row.range : null;
        return (
          <li key={i} data-row={i} {...over(onPoint, i)}
            className={`ordi-row relative space-y-1 rounded-maa-chip px-1 py-1 ${active === i ? 'ordi-row-active' : ''}`}>
            <p className="break-words text-xs"><Line parts={row.label} /></p>
            <div aria-hidden="true" className="mx-2">
              <span className="ordi-track relative block h-4 rounded-full">
                {view.zero && (
                  <span data-guide="" className="ordi-cross absolute inset-y-0 w-px" style={{ left: `${x(0)}%` }} />
                )}
                {span && (
                  <span data-plot={plot(span.lo, span.hi)}
                    className={`ordi-mark ordi-span absolute inset-y-1 rounded-full ${tone(view.series, span.series)}`}
                    style={{ left: `${x(span.lo.value)}%`, width: `${x(span.hi.value) - x(span.lo.value)}%` }} />
                )}
                {marks.map((m) => (
                  <span key={m.series} data-plot={plot(m.fig)} data-series={m.series}
                    className={`ordi-mark ordi-dot ${tone(view.series, m.series)}`}
                    style={{ left: `${x(m.fig.value)}%`, top: '50%' }} />
                ))}
              </span>
            </div>
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-xs text-maa-72">
              {span && <span><Num fig={span.lo} /> to <Num fig={span.hi} /></span>}
              {marks.map((m) => (
                <span key={m.series} className="inline-flex items-center gap-1">
                  <Swatch className={tone(view.series, m.series)} />
                  <span><Line parts={view.series.find((s) => s.id === m.series)!.name} /></span>
                  <Num fig={m.fig} />
                </span>
              ))}
            </p>
            {active === i && tooltip && <div className="absolute right-0 top-full z-20 w-64 max-w-full">{tooltip}</div>}
          </li>
        );
      })}
    </ul>
  );
}

function Lanes({ view, hidden = [], active, onPoint, tooltip }: FrameProps & { view: LaneView }) {
  const blocks = view.lanes.flatMap((l) => l.blocks);
  const from = lowest(blocks.map((b) => b.start));
  const to = highest(blocks.map((b) => b.end));
  const x = (v: number) => share(v, from.value, to.value);
  const shown = view.lanes.filter((l) => !hidden.includes(l.series));
  // Points are counted along the lanes that are shown, as pointsOf counts them.
  const first = shown.map((_, k) => shown.slice(0, k).reduce((n, l) => n + l.blocks.length, 0));
  return (
    <div className="min-w-0 space-y-1">
      <ul data-plot-area="" className="min-w-0 space-y-1">
        {shown.map((lane, k) => {
          const here = active !== null && active !== undefined && active >= first[k]
            && active < first[k] + lane.blocks.length ? lane.blocks[active - first[k]] : null;
          // The whole row is the target: the block nearest the pointer is read, however thin it is.
          const nearest = (event: React.PointerEvent<HTMLElement>) => {
            const box = event.currentTarget.getBoundingClientRect();
            const at = ((event.clientX - box.left) / box.width) * 100;
            const away = lane.blocks.map((b) => Math.abs((x(b.start.value) + x(b.end.value)) / 2 - at));
            onPoint!(first[k] + away.indexOf(Math.min(...away)));
          };
          return (
            <li key={lane.series} className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] items-center gap-2">
              <span className="min-w-0 break-words font-mono text-xs"><Line parts={[lane.label]} /></span>
              <span className="relative block">
                <span aria-hidden="true" className="ordi-track relative block h-6 rounded-maa-chip"
                  {...(onPoint && { onPointerMove: nearest, onPointerDown: nearest })}>
                  {lane.blocks.map((b, j) => (
                    <span key={b.label.path} {...{ [view.attr]: '' }} data-plot={plot(b.start, b.end)}
                      className={`ordi-mark ordi-fill ordi-gap absolute inset-y-0.5 min-w-[2px] rounded-sm ordi-tone-1 ${
                        active === first[k] + j ? 'ordi-block-active' : ''}`}
                      style={{ left: `${x(b.start.value)}%`, width: `${x(b.end.value) - x(b.start.value)}%` }} />
                  ))}
                </span>
                {here && tooltip && (
                  // Under the block that is read; on a narrow row it lines up with the row's right edge instead.
                  <span className="absolute top-full z-20 block w-64 max-w-[70vw]"
                    style={{ left: `min(calc(100% - 16rem), max(0px, calc(${x(here.start.value)}% - 8rem)))` }}>
                    {tooltip}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="flex justify-between gap-2 pl-[7rem] font-mono text-xs text-maa-62">
        <span>from <Num fig={from} /></span><span>to <Num fig={to} /></span>
      </p>
    </div>
  );
}

function Units({ view, hidden = [], active, onPoint, tooltip }: FrameProps & { view: UnitView }) {
  const shown = view.items.filter((item) => !hidden.includes(item.series));
  return (
    <div className="relative min-w-0">
      <ul data-plot-area="" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {shown.map((item, i) => (
          <li key={item.label.path} {...over(onPoint, i)}
            className={`ordi-row flex min-w-0 items-center gap-2 rounded-maa-chip border px-2 py-1 text-xs ${
              item.series === 'chosen' ? 'border-maa-accent-strong' : 'border-maa-soft'} ${
              active === i ? 'ordi-row-active' : ''}`}>
            <span aria-hidden="true" data-plot={plot(item.value)} data-series={item.series}
              className={`ordi-mark ordi-unit ${item.series === 'chosen' ? 'ordi-fill ordi-tone-1' : 'ordi-hollow'}`} />
            <span className="min-w-0">
              <span className="block break-words font-mono"><Line parts={[item.label]} /></span>
              <span className="block text-maa-62">{item.series === 'chosen' ? 'chosen' : 'not chosen'}</span>
            </span>
          </li>
        ))}
      </ul>
      {active !== null && active !== undefined && tooltip && <div className="mt-2 max-w-xs">{tooltip}</div>}
    </div>
  );
}

export default function ChartFrame(props: FrameProps) {
  const { view } = props;
  switch (view.kind) {
    case 'line': return <Lines {...props} view={view} />;
    case 'bars': return <Bars {...props} view={view} />;
    case 'range': return <Ranges {...props} view={view} />;
    case 'lanes': return <Lanes {...props} view={view} />;
    case 'units': return <Units {...props} view={view} />;
  }
}

/** The key to the series, as plain text. ChartInteractive draws the same key as switches. */
export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-maa-72">
      {series.map((s) => (
        <li key={s.id} className="inline-flex items-center gap-1">
          <Swatch className={`ordi-tone-${s.tone}`} /><span><Line parts={s.name} /></span>
        </li>
      ))}
    </ul>
  );
}

/** Notes that go with the view on screen. */
export function Notes({ view }: { view: ChartView }) {
  return <>{view.notes?.map((parts, i) => <p key={i} className="break-words text-xs text-maa-72"><Line parts={parts} /></p>)}</>;
}
