'use client';
// Chooses between the stored runs of a What-If grid: scenario cards, two sliders that settle on stored points, the
// chosen run, its objective along one lever, and two scenarios side by side. Nothing is computed from other runs.
import React, { useState } from 'react';
import { isStored, keyStep, nearestStep, pointAt, type WhatIfBlock, type WhatIfPoint } from '@/lib/ordi-demo/what-if';
import { Scroll, td, th } from './Figures';
import { Diff, N, T, card, control, heading } from './WhatIfFigures';

/** What the tab shows before anyone touches it. A test renders every choice through this. */
export interface Choice {
  at?: [number, number];
  /** A slider held between stored points: its lever and position. */
  held?: { lever: number; position: number } | null;
  axis?: number;
  a?: string;
  b?: string;
}

const NOW = 'now';
const STATUS: Record<string, string> = {
  succeeded: 'Plan found', infeasible: 'No plan meets every rule', failed: 'No plan found',
  insufficient_data: 'Not enough data',
};

function Summary({ point }: { point: WhatIfPoint }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {point.summary.map((line, i) => <li key={i}><T path={`points.${point.index}.summary.${i}`} text={line} /></li>)}
    </ul>
  );
}

function Run({ block, point }: { block: WhatIfBlock; point: WhatIfPoint }) {
  const p = `points.${point.index}`;
  return (
    <div className="space-y-4" data-run={point.index}>
      <p className="text-xs uppercase tracking-wide text-maa-62">
        <T path="objective.name" text={block.objective.name} />, <T path="objective.unit" text={block.objective.unit} />
      </p>
      {point.objective === null ? (
        <p className="font-sora text-lg font-semibold text-maa-warning">{STATUS[point.status] ?? point.status}</p>
      ) : (
        <p className="break-words font-sora text-3xl font-bold text-maa-accent-light">
          <N path={`${p}.objective`} value={point.objective} />
        </p>
      )}
      {point.delta && point.index !== block.base_point && (
        <p className="text-xs text-maa-72">
          Difference from Base: <N path={`${p}.delta.objective`} value={point.delta.objective} />{' '}
          <T path="objective.unit" text={block.objective.unit} />
          {point.delta.percent !== null && <> (<N path={`${p}.delta.percent`} value={point.delta.percent} /> percent)</>}
        </p>
      )}
      <div className="space-y-1">
        <h4 className={heading}>What changed and why</h4>
        <Summary point={point} />
      </div>
      {point.outputs.length > 0 && (
        <Scroll label="Key outputs of the chosen run">
          <thead>
            <tr>
              <th scope="col" className={th}>Key output</th>
              <th scope="col" className={th}>This run</th>
              <th scope="col" className={th}>Against Base</th>
              <th scope="col" className={th}>Unit</th>
            </tr>
          </thead>
          <tbody>
            {point.outputs.map((o, i) => (
              <tr key={o.id}>
                <th scope="row" className={`${td} font-normal`}><T path={`${p}.outputs.${i}.name`} text={o.name} /></th>
                <td className={td}><N path={`${p}.outputs.${i}.value`} value={o.value} /></td>
                <td className={td}>{o.delta === null ? 'none' : <N path={`${p}.outputs.${i}.delta`} value={o.delta} />}</td>
                <td className={td}><T path={`${p}.outputs.${i}.unit`} text={o.unit} /></td>
              </tr>
            ))}
          </tbody>
        </Scroll>
      )}
      {point.plan && point.plan.examples.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs text-maa-72">First changes against the Base plan</summary>
          <Scroll label="Changes against the Base plan">
            <thead>
              <tr>
                <th scope="col" className={th}>Name</th>
                <th scope="col" className={th}>Base</th>
                <th scope="col" className={th}>This run</th>
              </tr>
            </thead>
            <tbody>
              {point.plan.examples.map((e, i) => (
                <tr key={e.id}>
                  <th scope="row" className={`${td} font-normal`}><T path={`${p}.plan.examples.${i}.id`} text={e.id} /></th>
                  <td className={td}><T path={`${p}.plan.examples.${i}.base`} text={e.base} /></td>
                  <td className={td}><T path={`${p}.plan.examples.${i}.value`} text={e.value} /></td>
                </tr>
              ))}
            </tbody>
          </Scroll>
        </details>
      )}
    </div>
  );
}

/** The objective at each stored step of one lever, the other lever held where it is. Dots only: no line joins them. */
function AlongLever({ block, at, axis, onAxis, onPick }: {
  block: WhatIfBlock; at: [number, number]; axis: number; onAxis: (axis: number) => void;
  onPick: (step: number) => void;
}) {
  const other = 1 - axis;
  const lever = block.levers[axis];
  const points = lever.steps.map((_, i) => pointAt(block, axis === 0 ? [i, at[1]] : [at[0], i]));
  const solved = points.filter((p) => p.objective !== null);
  const values = solved.map((p) => p.objective!);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const height = (v: number) => (high === low ? 50 : 8 + (84 * (v - low)) / (high - low));
  const paths = solved.map((p) => `what_if.points.${p.index}.objective`);
  return (
    <section aria-label="Objective along one lever" className="space-y-3">
      <h3 className={heading}>Objective along one lever</h3>
      <div role="group" aria-label="Lever on the horizontal axis" className="flex flex-wrap gap-2">
        {block.levers.map((l, i) => (
          <button key={l.id} type="button" aria-pressed={axis === i} onClick={() => onAxis(i)} className={control}>
            <T path={`levers.${i}.name`} text={l.name} />
          </button>
        ))}
      </div>
      <p className="text-xs text-maa-62">
        <T path={`levers.${other}.name`} text={block.levers[other].name} /> held at{' '}
        <N path={`levers.${other}.steps.${at[other]}.value`} value={block.levers[other].steps[at[other]].value} />{' '}
        <T path={`levers.${other}.unit`} text={block.levers[other].unit} />. Each dot is one stored run.
      </p>
      {solved.length > 0 && (
        <p className="text-xs text-maa-62">
          The scale runs from <span data-num={JSON.stringify(['min', paths])}>{formatted(low)}</span> at the bottom to{' '}
          <span data-num={JSON.stringify(['max', paths])}>{formatted(high)}</span> at the top.
        </p>
      )}
      <ul className="grid grid-cols-5 gap-1">
        {points.map((p, i) => (
          <li key={p.index} className="min-w-0">
            <button type="button" aria-pressed={at[axis] === i} onClick={() => onPick(i)}
              className={`${control} flex w-full flex-col items-center gap-1 !px-1 !text-center`}>
              <span className="ordi-plot relative block h-32 w-full" aria-hidden="true">
                {p.objective !== null && (
                  <span className="ordi-dot ordi-tone-1" style={{ left: '50%', top: `${100 - height(p.objective)}%` }} />
                )}
              </span>
              <span className="w-full break-words font-mono text-[11px]">
                {p.objective === null ? 'no plan' : <N path={`points.${p.index}.objective`} value={p.objective} />}
              </span>
              <span className="w-full break-words text-[11px] text-maa-62">
                at <N path={`levers.${axis}.steps.${i}.value`} value={lever.steps[i].value} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const formatted = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(n);

function Compare({ block, at, a, b, onA, onB }: {
  block: WhatIfBlock; at: [number, number]; a: string; b: string; onA: (id: string) => void; onB: (id: string) => void;
}) {
  const find = (id: string) => (id === NOW ? pointAt(block, at)
    : block.points[(block.scenarios.find((s) => s.id === id) ?? block.scenarios[0]).point]);
  const left = find(a);
  const right = find(b);
  const name = (id: string) => {
    const k = block.scenarios.findIndex((s) => s.id === id);
    return k < 0 ? <>Sliders now</> : <T path={`scenarios.${k}.name`} text={block.scenarios[k].name} />;
  };
  const choose = (side: string, value: string, change: (id: string) => void) => (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-maa-72">
      {side}
      <select value={value} onChange={(e) => change(e.target.value)} className={`${control} ordi-select`}>
        {block.scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        <option value={NOW}>Sliders now</option>
      </select>
    </label>
  );
  const ids = [...new Set([...left.outputs, ...right.outputs].map((o) => o.id))];
  const cell = (point: WhatIfPoint, id: string) => {
    const i = point.outputs.findIndex((o) => o.id === id);
    return i < 0 ? 'none' : <N path={`points.${point.index}.outputs.${i}.value`} value={point.outputs[i].value} />;
  };
  const gap = (id: string) => {
    const l = left.outputs.findIndex((o) => o.id === id);
    const r = right.outputs.findIndex((o) => o.id === id);
    return l < 0 || r < 0 ? 'none' : (
      <Diff paths={[`points.${right.index}.outputs.${r}.value`, `points.${left.index}.outputs.${l}.value`]}
        values={[right.outputs[r].value, left.outputs[l].value]} />
    );
  };
  const limits = (point: WhatIfPoint) => (point.binding.length === 0 ? 'none' : point.binding.map((l, i) => (
    <React.Fragment key={l.name}>
      {i > 0 && ', '}<T path={`points.${point.index}.binding.${i}.name`} text={l.name} />
    </React.Fragment>
  )));
  return (
    <section aria-label="Compare two scenarios" className={card}>
      <h3 className={heading}>Compare two scenarios</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {choose('First', a, onA)}
        {choose('Second', b, onB)}
      </div>
      <Scroll label="Two scenarios side by side">
        <thead>
          <tr>
            <th scope="col" className={th}>Figure</th>
            <th scope="col" className={th}>{name(a)}</th>
            <th scope="col" className={th}>{name(b)}</th>
            <th scope="col" className={th}>Second minus first</th>
          </tr>
        </thead>
        <tbody>
          {block.levers.map((lever, i) => (
            <tr key={lever.id}>
              <th scope="row" className={`${td} font-normal`}>
                <T path={`levers.${i}.name`} text={lever.name} /> (<T path={`levers.${i}.unit`} text={lever.unit} />)
              </th>
              <td className={td}><N path={`points.${left.index}.settings.${i}.value`} value={left.settings[i].value} /></td>
              <td className={td}><N path={`points.${right.index}.settings.${i}.value`} value={right.settings[i].value} /></td>
              <td className={td}>
                <Diff paths={[`points.${right.index}.settings.${i}.value`, `points.${left.index}.settings.${i}.value`]}
                  values={[right.settings[i].value, left.settings[i].value]} />
              </td>
            </tr>
          ))}
          <tr>
            <th scope="row" className={`${td} font-normal`}>Outcome</th>
            <td className={td}>{STATUS[left.status] ?? left.status}</td>
            <td className={td}>{STATUS[right.status] ?? right.status}</td>
            <td className={td}>none</td>
          </tr>
          <tr>
            <th scope="row" className={`${td} font-normal`}>
              <T path="objective.name" text={block.objective.name} /> (<T path="objective.unit" text={block.objective.unit} />)
            </th>
            <td className={td}>{left.objective === null ? 'none' : <N path={`points.${left.index}.objective`} value={left.objective} />}</td>
            <td className={td}>{right.objective === null ? 'none' : <N path={`points.${right.index}.objective`} value={right.objective} />}</td>
            <td className={td}>
              {left.objective === null || right.objective === null ? 'none' : (
                <Diff paths={[`points.${right.index}.objective`, `points.${left.index}.objective`]}
                  values={[right.objective, left.objective]} />
              )}
            </td>
          </tr>
          {ids.map((id) => {
            const from = left.outputs.some((o) => o.id === id) ? left : right;
            const i = from.outputs.findIndex((o) => o.id === id);
            return (
              <tr key={id}>
                <th scope="row" className={`${td} font-normal`}>
                  <T path={`points.${from.index}.outputs.${i}.name`} text={from.outputs[i].name} />{' '}
                  (<T path={`points.${from.index}.outputs.${i}.unit`} text={from.outputs[i].unit} />)
                </th>
                <td className={td}>{cell(left, id)}</td>
                <td className={td}>{cell(right, id)}</td>
                <td className={td}>{gap(id)}</td>
              </tr>
            );
          })}
          <tr>
            <th scope="row" className={`${td} font-normal`}>Limits used in full</th>
            <td className={td}>{limits(left)}</td>
            <td className={td}>{limits(right)}</td>
            <td className={td}>none</td>
          </tr>
        </tbody>
      </Scroll>
    </section>
  );
}

export default function WhatIfExplorer({ block, title, choice = {} }: { block: WhatIfBlock; title: string; choice?: Choice }) {
  const baseAt = block.points[block.base_point].at as [number, number];
  const [at, setAt] = useState<[number, number]>(choice.at ?? baseAt);
  const [held, setHeld] = useState(choice.held ?? null);
  const [snapped, setSnapped] = useState(false);
  const [axis, setAxis] = useState(choice.axis ?? 0);
  const [a, setA] = useState(choice.a ?? 'base');
  const [b, setB] = useState(choice.b ?? block.scenarios[2].id);

  // The run on screen: while a slider is held between points, the closest stored one.
  const shownAt = [...at] as [number, number];
  if (held) shownAt[held.lever] = nearestStep(block.levers[held.lever], held.position);
  const point = pointAt(block, shownAt);
  const between = held !== null && !isStored(block.levers[held.lever], held.position);

  const settle = (next: [number, number], fromDrag = false) => {
    setAt(next);
    setHeld(null);
    setSnapped(fromDrag);
  };
  const release = () => {
    if (held) settle(shownAt, !isStored(block.levers[held.lever], held.position));
  };

  return (
    <>
      <section aria-labelledby="wi-title" className={card}>
        <p data-what-if-label="" className="inline-block rounded-maa-chip border border-maa-accent-strong bg-maa-cell px-3 py-2 text-sm font-semibold">
          <T path="label" text={block.label} />
        </p>
        <h2 id="wi-title" className="font-sora text-xl font-semibold">What-If: {title.toLowerCase()}</h2>
        <p className="text-sm">
          Each choice below shows a run that was solved before this page was built. Nothing is solved or estimated in
          your browser. Stored runs: <N path="solves" value={block.solves} />.
        </p>
        <ul aria-label="Scenarios" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {block.scenarios.map((s, k) => {
            const run = block.points[s.point];
            const chosen = point.index === s.point;
            return (
              <li key={s.id} className="min-w-0">
                <button type="button" data-scenario={s.id} aria-pressed={chosen}
                  onClick={() => settle(run.at as [number, number])}
                  className={`${control} flex h-full w-full flex-col gap-1`}>
                  <span className="font-sora text-sm font-semibold"><T path={`scenarios.${k}.name`} text={s.name} /></span>
                  <span><T path={`scenarios.${k}.description`} text={s.description} /></span>
                  <span className="font-mono">
                    {run.objective === null ? 'no plan' : <N path={`points.${s.point}.objective`} value={run.objective} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Sliders and the chosen run" className={card}>
        <h3 className={heading}>Move a lever</h3>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {block.levers.map((lever, l) => {
            const position = held?.lever === l ? held.position : lever.steps[at[l]].value;
            const first = lever.steps[0].value;
            const last = lever.steps[lever.steps.length - 1].value;
            return (
              <div key={lever.id} className="min-w-0 space-y-2">
                <label htmlFor={`wi-${lever.id}`} className="block text-sm font-semibold">
                  <T path={`levers.${l}.name`} text={lever.name} />
                </label>
                <input id={`wi-${lever.id}`} data-lever={l} type="range" className="ordi-range w-full"
                  // Any position: a step size would move a stored value off its own place.
                  min={first} max={last} step="any" value={position}
                  aria-valuetext={`${formatted(position)} ${lever.unit}`}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    // A browser rounds to the slider's own steps: a position that near a stored value is that value.
                    const near = lever.steps.find((s) => Math.abs(s.value - next) <= (last - first) / 1500);
                    setHeld({ lever: l, position: near ? near.value : next });
                    setSnapped(false);
                  }}
                  onPointerUp={release} onPointerCancel={release} onBlur={release}
                  onKeyDown={(e) => {
                    const step = keyStep(shownAt[l], e.key, lever.steps.length);
                    if (step === null) return;
                    e.preventDefault();
                    const next = [...shownAt] as [number, number];
                    next[l] = step;
                    settle(next);
                  }} />
                <ul aria-label="Stored points" className="flex flex-wrap justify-between gap-1">
                  {lever.steps.map((s, i) => (
                    <li key={s.value}>
                      <button type="button" aria-pressed={shownAt[l] === i}
                        className={`${control} !px-1.5 !py-1 font-mono`}
                        onClick={() => {
                          const next = [...shownAt] as [number, number];
                          next[l] = i;
                          settle(next);
                        }}>
                        <N path={`levers.${l}.steps.${i}.value`} value={s.value} />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-maa-62"><T path={`levers.${l}.unit`} text={lever.unit} /></p>
              </div>
            );
          })}
        </div>
        <div aria-live="polite">
          {between && held && (
            <p data-between="" className="rounded-maa-chip border border-maa-accent-strong bg-maa-cell px-3 py-2 text-sm">
              Closest stored scenario shown: the slider is between stored points. Showing{' '}
              <T path={`levers.${held.lever}.name`} text={block.levers[held.lever].name} /> at{' '}
              <N path={`levers.${held.lever}.steps.${shownAt[held.lever]}.value`}
                value={block.levers[held.lever].steps[shownAt[held.lever]].value} />.
            </p>
          )}
          {!held && snapped && (
            <p data-snapped="" className="rounded-maa-chip border border-maa bg-maa-cell px-3 py-2 text-sm">
              The slider was between stored points and has moved to the closest stored scenario.
            </p>
          )}
        </div>
        <Run block={block} point={point} />
        <AlongLever block={block} at={shownAt} axis={axis} onAxis={setAxis}
          onPick={(i) => {
            const next = [...shownAt] as [number, number];
            next[axis] = i;
            settle(next);
          }} />
      </section>

      <Compare block={block} at={shownAt} a={a} b={b} onA={setA} onB={setB} />
    </>
  );
}
