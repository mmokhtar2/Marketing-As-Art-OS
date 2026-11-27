// The Dashboard's pictures, in plain SVG and CSS. Positions are geometry; every figure shown as text is a Fig.
import React from 'react';
import type {
  AllocationView, BaselineView, ConstraintsView, ForecastView, PredictionView, RouteRow, RunView, SensitivityView,
  SimulationView, StanceRow, TimelineView, TreatmentView, Fig,
} from '@/lib/ordi-demo/view-model';
import { Block, Num, Scroll, Stored, td, th } from './Figures';

const WIDTH = 600;
const HEIGHT = 220;

export function Forecast({ view, of }: { view: ForecastView; of: string }) {
  const n = view.periods.length;
  const x = (i: number) => (n === 1 ? WIDTH / 2 : 8 + (i * (WIDTH - 16)) / (n - 1));
  const range = view.high.value - view.low.value || 1;
  const y = (v: number) => 8 + (HEIGHT - 16) * (1 - (v - view.low.value) / range);
  // Widest first, so the narrower band is drawn on top of it.
  const bands = view.levels.map((_, k) => k).reverse().map((k) => ({
    k,
    points: [
      ...view.periods.map((p, i) => `${x(i)},${y(p.bands[k].hi.value)}`),
      ...view.periods.map((p, i) => `${x(i)},${y(p.bands[k].lo.value)}`).reverse(),
    ].join(' '),
  }));
  return (
    <Block title="Forecast">
      <p className="text-xs text-maa-72">
        <Stored t={view.series} />: line, point forecast
        {view.levels.map((level, k) => (
          <React.Fragment key={k}>; {k === 0 ? 'darker' : 'lighter'} band, <Num fig={level} />% range</React.Fragment>
        ))}. Vertical scale from <Num fig={view.low} /> to <Num fig={view.high} />.
      </p>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full rounded-maa-chip bg-maa-cell" role="img"
        aria-label="Forecast line with its two ranges. The figures are in the table below.">
        {bands.map(({ k, points }) => (
          <polygon key={k} data-band={k} points={points} fill="var(--maa-accent)" fillOpacity={k === 0 ? 0.35 : 0.18} />
        ))}
        {n === 1 ? <circle cx={x(0)} cy={y(view.periods[0].point.value)} r="4" fill="var(--maa-accent-light)" /> : (
          <polyline points={view.periods.map((p, i) => `${x(i)},${y(p.point.value)}`).join(' ')} fill="none"
            stroke="var(--maa-accent-light)" strokeWidth="2.5" />
        )}
      </svg>
      <p className="flex justify-between gap-2 font-mono text-xs text-maa-62">
        <Stored t={view.periods[0].time} /><Stored t={view.periods[n - 1].time} />
      </p>
      <details>
        <summary className="cursor-pointer text-sm text-maa-72">Forecast figures</summary>
        <Scroll label={`Forecast figures: ${of}`}>
          <thead>
            <tr>
              <th scope="col" className={th}>period</th>
              <th scope="col" className={th}>point</th>
              {view.levels.map((level, k) => <th key={k} scope="col" className={th}><Num fig={level} />% range</th>)}
            </tr>
          </thead>
          <tbody>
            {view.periods.map((p, i) => (
              <tr key={i}>
                <th scope="row" className={`${td} whitespace-nowrap font-normal`}><Stored t={p.time} /></th>
                <td className={td}><Num fig={p.point} /></td>
                {p.bands.map((b, k) => <td key={k} className={td}><Num fig={b.lo} /> to <Num fig={b.hi} /></td>)}
              </tr>
            ))}
          </tbody>
        </Scroll>
      </details>
    </Block>
  );
}

function Bar({ share, strong }: { share: number; strong?: boolean }) {
  return (
    <span aria-hidden="true" className="block h-3 w-full overflow-hidden rounded-full bg-maa-cell">
      <span className={`block h-full rounded-full ${strong ? 'ordi-fill' : 'ordi-fill-soft'}`}
        style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
    </span>
  );
}

export function Allocation({ view }: { view: AllocationView }) {
  return (
    <Block title="Allocation">
      {view.yesNo ? (
        <>
          <p className="text-xs text-maa-72">Chosen from <Num fig={view.total} /> items:</p>
          <ul className="flex flex-wrap gap-2">
            {view.rows.map((row) => (
              <li key={row.id.path} className="rounded-maa-chip border border-maa-accent px-2 py-1 font-mono text-xs">
                <Stored t={row.id} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <ul className="space-y-1">
          {view.rows.map((row) => (
            <li key={row.id.path}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_6rem]">
              <span className="min-w-0 break-words text-xs"><Stored t={row.id} /></span>
              <span className="text-right font-mono text-xs sm:order-last"><Num fig={row.value} /></span>
              <span className="col-span-2 sm:col-span-1"><Bar share={row.share} strong /></span>
            </li>
          ))}
        </ul>
      )}
      {view.rows.length === 0 && <p className="text-sm">Nothing is allocated.</p>}
    </Block>
  );
}

export function Timeline({ view, of }: { view: TimelineView; of: string }) {
  return (
    <Block title="Schedule timeline">
      <p className="text-xs text-maa-72">
        Time in the units of the job, from <Num fig={view.from} /> to <Num fig={view.to} />. Each block is one
        assignment.
      </p>
      <ul className="space-y-1" aria-hidden="true">
        {view.lanes.map((lane) => (
          <li key={lane.resource.path} className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] items-center gap-2">
            <span className="truncate font-mono text-xs"><Stored t={lane.resource} /></span>
            <span className="relative block h-5 overflow-hidden rounded-maa-chip bg-maa-cell">
              {lane.blocks.map((b) => (
                <span key={b.demand.path} data-block="" className="ordi-fill absolute inset-y-0.5 rounded-sm ring-1 ring-inset ordi-gap"
                  style={{ left: `${b.left * 100}%`, width: `${b.width * 100}%` }} />
              ))}
            </span>
          </li>
        ))}
      </ul>
      <details>
        <summary className="cursor-pointer text-sm text-maa-72">Assignments</summary>
        <Scroll label={`Assignments: ${of}`}>
          <thead>
            <tr>{['resource', 'work', 'start', 'end'].map((c) => <th key={c} scope="col" className={th}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {view.lanes.flatMap((lane) => lane.blocks.map((b) => (
              <tr key={`${lane.resource.path}-${b.demand.path}`}>
                <td className={td}><Stored t={lane.resource} /></td>
                <td className={td}><Stored t={b.demand} /></td>
                <td className={td}><Num fig={b.start} /></td>
                <td className={td}><Num fig={b.end} /></td>
              </tr>
            )))}
          </tbody>
        </Scroll>
      </details>
    </Block>
  );
}

export function Routes({ rows, of }: { rows: RouteRow[]; of: string }) {
  return (
    <Block title="Routes">
      <Scroll label={`Routes: ${of}`}>
        <thead>
          <tr>
            {['vehicle', 'stops', 'load', 'distance', 'back at minute'].map((c) => <th key={c} scope="col" className={th}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.vehicle.path}>
              <th scope="row" className={`${td} font-normal`}><Stored t={r.vehicle} /></th>
              <td className={td}><Num fig={r.stops} /></td>
              <td className={td}><Num fig={r.load} /></td>
              <td className={td}><Num fig={r.distance} /></td>
              <td className={td}><Num fig={r.back} /></td>
            </tr>
          ))}
        </tbody>
      </Scroll>
    </Block>
  );
}

export function Stances({ rows, total, unit, of }: { rows: StanceRow[]; total: Fig; unit: string; of: string }) {
  return (
    <Block title="Scenario comparison">
      <p className="text-xs text-maa-72">
        Each setting is solved separately. Plan differences are counted against the recommended plan, over{' '}
        <Num fig={total} /> {unit}.
      </p>
      <Scroll label={`Scenario comparison: ${of}`}>
        <thead>
          <tr>
            {['setting', 'what it changes', 'objective', 'plan'].map((c) => <th key={c} scope="col" className={th}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name.path}>
              <th scope="row" className={`${td} font-semibold capitalize`}><Stored t={row.name} /></th>
              <td className={td}><Stored t={row.description} /></td>
              <td className={`${td} font-mono`}>{row.run.objective ? <Num fig={row.run.objective} /> : 'none'}</td>
              <td className={td}>
                {row.run.state === 'changed' && row.run.items ? <>differs in <Num fig={row.run.items} /></>
                  : row.run.state === 'same' ? 'same plan' : row.run.state}
              </td>
            </tr>
          ))}
        </tbody>
      </Scroll>
    </Block>
  );
}

export function Baseline({ view }: { view: BaselineView }) {
  const rows = [
    { key: 'ours', name: <>Recommended plan</>, value: view.ours, share: view.bars?.ours, strong: true },
    { key: 'theirs', name: <>Simple rule: <Stored t={view.rule} /></>, value: view.theirs, share: view.bars?.theirs, strong: false },
  ];
  return (
    <Block title="Baseline comparison">
      <p className="text-xs text-maa-72">
        <span className="font-semibold"><Stored t={view.label} /></span>, under the same constraints (
        {view.sense === 'maximize' ? 'higher is better' : 'lower is better'}). <Stored t={view.description} />
      </p>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.key} className="space-y-1">
            <p className="flex flex-wrap justify-between gap-x-3 text-xs">
              <span>{row.name}</span>
              <span className="font-mono">{row.value ? <Num fig={row.value} /> : 'no complete plan'}</span>
            </p>
            {row.share !== undefined && row.value && <Bar share={row.share} strong={row.strong} />}
          </li>
        ))}
      </ul>
      <p className="text-sm">
        {view.improvement ? (
          <>
            Difference from the rule: <Num fig={view.improvement} />
            {view.percent && <> (<Num fig={view.percent} />%)</>}. Above zero, the recommended plan is the better one.
          </>
        ) : <>Left uncovered by the rule: <Num fig={view.unmet} />.</>}
      </p>
      {view.status === 'feasible' && !view.bars && (
        <p className="text-xs text-maa-62">Bars are left out because an objective is negative.</p>
      )}
    </Block>
  );
}

export function Constraints({ view, of }: { view: ConstraintsView; of: string }) {
  return (
    <Block title="Constraints check">
      {view.rows.length > 0 && (
        <Scroll label={`Constraints: ${of}`}>
          <thead>
            <tr>{['constraint', 'used', 'rule', 'limit', 'state'].map((c) => <th key={c} scope="col" className={th}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {view.rows.map((r) => (
              <tr key={r.name.path}>
                <th scope="row" className={`${td} font-normal`}><Stored t={r.name} /></th>
                <td className={td}><Num fig={r.used} /></td>
                <td className={`${td} font-mono`}><Stored t={r.sense} /></td>
                <td className={td}><Num fig={r.limit} /></td>
                <td className={`${td} ${r.state === 'outside the limit' ? 'text-maa-warning' : 'text-maa-success'}`}>{r.state}</td>
              </tr>
            ))}
          </tbody>
        </Scroll>
      )}
      {view.rows.some((r) => r.rearranged) && (
        <p className="text-xs text-maa-62">A share rule is stored rearranged into one side, so its limit reads as zero.</p>
      )}
      {view.missed.length > 0 && (
        <>
          <p className="text-sm">Preferences not met:</p>
          <ul className="max-h-40 list-disc overflow-auto break-words pl-5 text-xs" tabIndex={0} aria-label={`Preferences not met: ${of}`}>
            {view.missed.map((line) => <li key={line.path}><Stored t={line} /></li>)}
          </ul>
        </>
      )}
      {view.left.length > 0 && (
        <ul className="list-disc pl-5 text-xs">
          {view.left.map((u) => <li key={u.stop.path}><Stored t={u.stop} />: <Stored t={u.why} /></li>)}
        </ul>
      )}
      <details>
        <summary className="cursor-pointer text-sm text-maa-72">Constraints listed with the result</summary>
        <ul className="mt-2 max-h-56 list-disc space-y-1 overflow-auto break-words pl-5 text-xs" tabIndex={0}
          aria-label={`Constraints listed with the result: ${of}`}>
          {view.lines.map((line) => <li key={line.path}><Stored t={line} /></li>)}
        </ul>
      </details>
    </Block>
  );
}

const CELL: Record<RunView['state'], string> = {
  same: 'border-maa-soft text-maa-success',
  changed: 'border-maa-accent-strong text-maa-accent-label',
  'not applied': 'border-maa-soft text-maa-62',
  'no plan': 'border-maa text-maa-warning',
};
const WORDS: Record<RunView['state'], string> = {
  same: 'same plan', changed: 'plan differs', 'not applied': 'step rounds away', 'no plan': 'no complete plan',
};

function Cell({ run, step, sign }: { run: RunView; step: Fig; sign: string }) {
  return (
    <div data-run={run.state} className={`min-w-0 rounded-maa-chip border bg-maa-cell p-2 ${CELL[run.state]}`}>
      <p className="font-mono text-xs">{sign}<Num fig={step} />%</p>
      <p className="text-xs font-semibold">{WORDS[run.state]}</p>
      {run.objective && <p className="break-words font-mono text-xs text-maa-72"><Num fig={run.objective} /></p>}
    </div>
  );
}

export function Sensitivity({ view }: { view: SensitivityView }) {
  return (
    <Block title="Sensitivity">
      <p className="text-sm">
        The plan differs in <Num fig={view.changed} /> of <Num fig={view.runs} /> re-solves. Objective across them and
        the recommended plan: <Num fig={view.low} /> to <Num fig={view.high} />.
      </p>
      <ul className="space-y-2">
        {view.rows.map((row) => (
          <li key={row.name.path} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem] sm:items-center">
            <span className="col-span-2 text-xs sm:col-span-1"><Stored t={row.name} /></span>
            <Cell run={row.down} step={view.step} sign="−" />
            <Cell run={row.up} step={view.step} sign="+" />
          </li>
        ))}
      </ul>
      <p className="text-xs text-maa-62">A different plan can be a tie between equally good plans.</p>
    </Block>
  );
}

export function Simulation({ view, of }: { view: SimulationView; of: string }) {
  return (
    <Block title="Risk percentiles">
      <p className="text-xs text-maa-72">
        <Stored t={view.metric} /> across <Num fig={view.samples} /> samples.
      </p>
      <span aria-hidden="true" className="relative mx-2 block h-4 rounded-full bg-maa-cell">
        {view.marks.map((mark) => (
          <span key={mark.value.paths[0]} data-mark="" className="ordi-fill absolute inset-y-0 w-1 -translate-x-1/2 rounded-full"
            style={{ left: `${mark.at * 100}%` }} />
        ))}
      </span>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {view.marks.map((mark) => (
          <div key={mark.value.paths[0]} className="min-w-0 rounded-maa-chip border border-maa-soft p-2">
            <dt className="text-xs text-maa-62"><Num fig={mark.name} />th percentile</dt>
            <dd className="break-words font-mono text-sm"><Num fig={mark.value} /></dd>
          </div>
        ))}
      </dl>
      <p className="text-sm">
        Beyond the <Num fig={view.tail.level} />% point of the <Stored t={view.tail.side} /> tail (
        <Num fig={view.tail.boundary} />), the average is <Num fig={view.tail.average} />.
      </p>
      <ul className="list-disc pl-5 text-sm">
        {view.thresholds.map((t) => (
          <li key={t.name.path}>
            <Stored t={t.name} />: <Num fig={t.share} />% of samples are <Stored t={t.op} /> <Num fig={t.limit} />
          </li>
        ))}
      </ul>
      {view.scenarios.length > 0 && (
        <Scroll label={`Stress scenarios: ${of}`}>
          <thead>
            <tr>{['stress scenario', 'mean', 'change in mean'].map((c) => <th key={c} scope="col" className={th}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {view.scenarios.map((s) => (
              <tr key={s.name.path}>
                <th scope="row" className={`${td} font-normal`}><Stored t={s.name} /></th>
                <td className={td}><Num fig={s.mean} /></td>
                <td className={td}><Num fig={s.change} /></td>
              </tr>
            ))}
          </tbody>
        </Scroll>
      )}
    </Block>
  );
}

export function Prediction({ view, of }: { view: PredictionView; of: string }) {
  return (
    <Block title="Measured on later rows">
      <p className="text-xs text-maa-72">
        Models learned from earlier rows (<Num fig={view.trainRows} />) and were measured on later rows (
        <Num fig={view.testRows} />).
      </p>
      <Scroll label={`Model measures: ${of}`}>
        <thead>
          <tr>
            <th scope="col" className={th}>model</th>
            {view.rows[0]?.measures.map((x) => <th key={x.name} scope="col" className={th}>{x.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.model.path}>
              <th scope="row" className={`${td} font-normal`}>
                <Stored t={row.model} />{row.used && <span className="text-maa-accent-label"> (used)</span>}
              </th>
              {row.measures.map((x) => <td key={x.name} className={td}><Num fig={x.value} /></td>)}
            </tr>
          ))}
        </tbody>
      </Scroll>
      {view.drivers.length > 0 && (
        <>
          <p className="text-sm">Inputs the model relies on most:</p>
          <ol className="list-decimal pl-5 text-sm">
            {view.drivers.map((d) => <li key={d.path}><Stored t={d} /></li>)}
          </ol>
        </>
      )}
    </Block>
  );
}

export function Treatment({ view }: { view: TreatmentView }) {
  return (
    <Block title={view.earned ? 'Causal estimate' : 'Difference between the groups'}>
      <p className="text-sm">
        Outcome <Stored t={view.outcome} /> by <Stored t={view.treatment} />: <Num fig={view.estimate} /> (
        <Num fig={view.level} />% interval <Num fig={view.low} /> to <Num fig={view.high} />).
      </p>
      <span aria-hidden="true" className="relative block h-4 rounded-full bg-maa-cell">
        <span className="ordi-fill-soft absolute inset-y-0 rounded-full"
          style={{ left: `${view.scale.low * 100}%`, width: `${(view.scale.high - view.scale.low) * 100}%` }} />
        <span className="ordi-fill absolute inset-y-0 w-1 -translate-x-1/2 rounded-full" style={{ left: `${view.scale.at * 100}%` }} />
      </span>
      <p className="text-xs text-maa-62">
        Without adjustment: <Num fig={view.plain} />. Rows used: <Num fig={view.rows} />. Rows left out because a value
        was missing: <Num fig={view.leftOut} />.
      </p>
      {view.checks.length > 0 && (
        <ul className="text-sm">
          {view.checks.map((c) => (
            <li key={c.name}>
              <span className={c.passed ? 'text-maa-success' : 'text-maa-warning'}>{c.passed ? 'passed' : 'not passed'}</span>
              : {c.name}
            </li>
          ))}
        </ul>
      )}
      {view.earned && <p className="text-xs text-maa-62">This holds only if the assumptions listed in the trace hold.</p>}
    </Block>
  );
}
