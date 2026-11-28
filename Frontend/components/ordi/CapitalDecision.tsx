'use client';
// One total divided across named dimensions: the allocation that meets the stated policy, the alternatives beside it,
// and what each trades. Every allocation is a stored solve.
import React, { useState } from 'react';
import type { CapitalDecisionBlock } from '@/lib/ordi-demo/what-if';
import { Scroll, td, th } from './Figures';
import { N, T, card, control, heading } from './WhatIfFigures';

const at = 'capital_decision';

export default function CapitalDecision({ decision, chosen }: { decision: CapitalDecisionBlock; chosen?: string }) {
  const [shown, setShown] = useState(chosen ?? decision.recommended);
  const k = Math.max(0, decision.runs.findIndex((r) => r.id === shown));
  const run = decision.runs[k];
  const widest = Math.max(...decision.dimensions.map((d) => d.ceiling));
  const solved = decision.runs.map((r, i) => [r, i] as const).filter(([r]) => r.status === 'succeeded');
  return (
    <section aria-labelledby="wi-capital-title" data-capital="" className={card}>
      <h2 id="wi-capital-title" className="font-sora text-xl font-semibold">
        <T path={`${at}.title`} text={decision.title} />
      </h2>
      <p className="text-sm">
        Total: <N path={`${at}.total`} value={decision.total} /> <T path={`${at}.unit`} text={decision.unit} />. Months
        covered: <N path={`${at}.horizon_months`} value={decision.horizon_months} />.
      </p>
      <p className="text-sm"><T path={`${at}.note`} text={decision.note} /></p>
      <ul data-recommendation="" className="list-disc space-y-1 pl-5 text-sm font-semibold">
        {decision.recommendation.map((line, i) => (
          <li key={i}><T path={`${at}.recommendation.${i}`} text={line} /></li>
        ))}
      </ul>

      <div role="group" aria-label="Allocation shown" className="flex flex-wrap gap-2">
        {decision.runs.map((r, i) => (
          <button key={r.id} type="button" data-allocation={r.id} aria-pressed={k === i} onClick={() => setShown(r.id)}
            className={control}>
            <T path={`${at}.runs.${i}.name`} text={r.name} />
            {r.id === decision.recommended && ' (recommended)'}
          </button>
        ))}
      </div>
      <p className="text-sm"><T path={`${at}.runs.${k}.description`} text={run.description} /></p>
      <ul aria-label="The chosen allocation" className="space-y-1">
        {run.shares.map((share, i) => (
          <li key={share.id} className="grid grid-cols-[7.5rem_minmax(0,1fr)_3rem] items-center gap-2 text-xs">
            <span className="break-words"><T path={`${at}.dimensions.${i}.name`} text={decision.dimensions[i].name} /></span>
            <span className="ordi-track block h-3 rounded-maa-chip" aria-hidden="true">
              <span className="ordi-mark ordi-fill ordi-tone-1 block h-3 rounded-maa-chip"
                style={{ width: `${(100 * share.amount) / widest}%` }} />
            </span>
            <span className="text-right font-mono"><N path={`${at}.runs.${k}.shares.${i}.amount`} value={share.amount} /></span>
          </li>
        ))}
      </ul>

      <h3 className={heading}>Side by side</h3>
      <Scroll label="Every allocation side by side">
        <thead>
          <tr>
            <th scope="col" className={th}>Dimension (<T path={`${at}.unit`} text={decision.unit} />)</th>
            {solved.map(([r, i]) => (
              <th key={r.id} scope="col" className={th}><T path={`${at}.runs.${i}.name`} text={r.name} /></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {decision.dimensions.map((d, row) => (
            <tr key={d.id}>
              <th scope="row" className={`${td} font-normal`}><T path={`${at}.dimensions.${row}.name`} text={d.name} /></th>
              {solved.map(([r, i]) => (
                <td key={r.id} className={td}><N path={`${at}.runs.${i}.shares.${row}.amount`} value={r.shares[row].amount} /></td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row" className={`${td} font-semibold`}>Assumed value (<T path={`${at}.value_unit`} text={decision.value_unit} />)</th>
            {solved.map(([r, i]) => (
              <td key={r.id} className={`${td} font-semibold`}><N path={`${at}.runs.${i}.value`} value={r.value!} /></td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={`${td} font-normal`}>Meets the policy</th>
            {solved.map(([r]) => <td key={r.id} className={td}>{r.meets_policy ? 'yes' : 'no'}</td>)}
          </tr>
        </tbody>
      </Scroll>

      <h3 className={heading}>Trade-offs</h3>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {decision.runs.map((r, i) => (
          <li key={r.id} data-tradeoff={r.id} className="min-w-0 space-y-1 rounded-maa-chip border border-maa p-3">
            <h4 className="font-sora text-sm font-semibold"><T path={`${at}.runs.${i}.name`} text={r.name} /></h4>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {r.summary.map((line, j) => <li key={j}><T path={`${at}.runs.${i}.summary.${j}`} text={line} /></li>)}
            </ul>
          </li>
        ))}
      </ul>

      <h3 className={heading}>The assumptions</h3>
      <Scroll label="Assumed value, floor and ceiling of each dimension">
        <thead>
          <tr>
            <th scope="col" className={th}>Dimension</th>
            <th scope="col" className={th}>Assumed points per unit</th>
            <th scope="col" className={th}>Floor</th>
            <th scope="col" className={th}>Ceiling</th>
          </tr>
        </thead>
        <tbody>
          {decision.dimensions.map((d, row) => (
            <tr key={d.id}>
              <th scope="row" className={`${td} font-normal`}><T path={`${at}.dimensions.${row}.name`} text={d.name} /></th>
              <td className={td}><N path={`${at}.dimensions.${row}.value`} value={d.value} /></td>
              <td className={td}><N path={`${at}.dimensions.${row}.floor`} value={d.floor} /></td>
              <td className={td}><N path={`${at}.dimensions.${row}.ceiling`} value={d.ceiling} /></td>
            </tr>
          ))}
        </tbody>
      </Scroll>
    </section>
  );
}
