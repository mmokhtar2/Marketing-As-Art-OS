// The Dashboard's blocks: a few words, the charts, and the tables that say more than a chart can. Every figure shown
// as text is a Fig; Chart draws the pictures.
import React from 'react';
import type { ChartSpec } from '@/lib/ordi-demo/chart-view';
import type {
  AllocationView, BaselineView, ConstraintsView, ForecastView, PredictionView, RunView, SensitivityView,
  SimulationView, StanceRow, TreatmentView, Fig,
} from '@/lib/ordi-demo/view-model';
import Chart from './Chart';
import { Block, Num, Scroll, Stored, td, th } from './Figures';

const Drawn = ({ spec }: { spec?: ChartSpec }) => (spec ? <Chart spec={spec} /> : null);

export function Forecast({ view, chart }: { view: ForecastView; chart?: ChartSpec }) {
  return (
    <Block title="Forecast">
      <p className="text-xs text-maa-72">
        <Stored t={view.series} />: line, point forecast
        {view.levels.map((level, k) => (
          <React.Fragment key={k}>; {k === 0 ? 'inner' : 'outer'} band, <Num fig={level} />% range</React.Fragment>
        ))}.
      </p>
      <Drawn spec={chart} />
    </Block>
  );
}

export function Allocation({ view, chart, makeup }: {
  view: AllocationView; chart?: ChartSpec; makeup?: ChartSpec;
}) {
  return (
    <Block title="Allocation">
      {view.yesNo && <p className="text-xs text-maa-72">Chosen from <Num fig={view.total} /> items.</p>}
      {view.rows.length === 0 && <p className="text-sm">Nothing is allocated.</p>}
      <Drawn spec={chart} />
      <Drawn spec={makeup} />
    </Block>
  );
}

export function Timeline({ chart }: { chart?: ChartSpec }) {
  return (
    <Block title="Schedule timeline">
      <p className="text-xs text-maa-72">Time in the units of the job. Each block is one assignment.</p>
      <Drawn spec={chart} />
    </Block>
  );
}

export function Routes({ vehicles, stops }: { vehicles?: ChartSpec; stops?: ChartSpec }) {
  return (
    <Block title="Routes">
      <Drawn spec={vehicles} />
      <Drawn spec={stops} />
    </Block>
  );
}

export function Stances({ rows, total, unit, of, chart }: {
  rows: StanceRow[]; total: Fig; unit: string; of: string; chart?: ChartSpec;
}) {
  return (
    <Block title="Scenario comparison">
      <p className="text-xs text-maa-72">
        Each setting is solved separately. Plan differences are counted against the recommended plan, over{' '}
        <Num fig={total} /> {unit}.
      </p>
      <Drawn spec={chart} />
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

export function Baseline({ view, chart }: { view: BaselineView; chart?: ChartSpec }) {
  return (
    <Block title="Baseline comparison">
      <p className="text-xs text-maa-72">
        <span className="font-semibold"><Stored t={view.label} /></span>, under the same constraints (
        {view.sense === 'maximize' ? 'higher is better' : 'lower is better'}). <Stored t={view.description} />
      </p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>Recommended plan: <span className="font-mono"><Num fig={view.ours} /></span></span>
        <span>
          Simple rule: <Stored t={view.rule} />:{' '}
          <span className="font-mono">{view.theirs ? <Num fig={view.theirs} /> : 'no complete plan'}</span>
        </span>
      </p>
      <Drawn spec={chart} />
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

export function Constraints({ view, of, chart }: { view: ConstraintsView; of: string; chart?: ChartSpec }) {
  return (
    <Block title="Constraints check">
      <Drawn spec={chart} />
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

export function Sensitivity({ view, chart }: { view: SensitivityView; chart?: ChartSpec }) {
  return (
    <Block title="Sensitivity">
      <p className="text-sm">
        The plan differs in <Num fig={view.changed} /> of <Num fig={view.runs} /> re-solves. Objective across them and
        the recommended plan: <Num fig={view.low} /> to <Num fig={view.high} />.
      </p>
      <Drawn spec={chart} />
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

export function Simulation({ view, of, charts }: {
  view: SimulationView; of: string; charts: { percentiles?: ChartSpec; thresholds?: ChartSpec; ranges?: ChartSpec };
}) {
  return (
    <Block title="Risk percentiles">
      <p className="text-xs text-maa-72">
        <Stored t={view.metric} /> across <Num fig={view.samples} /> samples.
      </p>
      <Drawn spec={charts.percentiles} />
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
      <Drawn spec={charts.thresholds} />
      <Drawn spec={charts.ranges} />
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

export function Prediction({ view, charts }: {
  view: PredictionView; charts: { measures?: ChartSpec; calibration?: ChartSpec; drivers?: ChartSpec };
}) {
  return (
    <Block title="Measured on later rows">
      <p className="text-xs text-maa-72">
        Models learned from earlier rows (<Num fig={view.trainRows} />) and were measured on later rows (
        <Num fig={view.testRows} />).
      </p>
      <Drawn spec={charts.measures} />
      <Drawn spec={charts.calibration} />
      <Drawn spec={charts.drivers} />
    </Block>
  );
}

export function Treatment({ view, chart }: { view: TreatmentView; chart?: ChartSpec }) {
  return (
    <Block title={view.earned ? 'Causal estimate' : 'Difference between the groups'}>
      <p className="text-sm">
        Outcome <Stored t={view.outcome} /> by <Stored t={view.treatment} />: <Num fig={view.estimate} /> (
        <Num fig={view.level} />% interval <Num fig={view.low} /> to <Num fig={view.high} />).
      </p>
      <Drawn spec={chart} />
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
