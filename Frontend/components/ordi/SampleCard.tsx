// One stored result with everything it says about itself. Server component: no state, no requests.
import React from 'react';
import type { DemoEntry, DemoResult } from '@/lib/ordi-demo';
import { earned } from '@/lib/ordi-demo/wording';
import Outputs from './Outputs';
import SyntheticBadge from './SyntheticBadge';
import Value, { Pairs, Table } from './Value';

const KINDS: Record<string, string> = {
  allocate: 'Allocation',
  schedule: 'Schedule',
  route: 'Routes',
  forecast: 'Forecast',
  simulate: 'Simulation',
  predict: 'Prediction',
};

function kind(result: DemoResult): string {
  if (result.capability !== 'causal') return KINDS[result.capability] ?? result.capability;
  if (result.status === 'insufficient_data') return 'Not enough data';
  return earned(result) ? 'Causal estimate' : 'Associational comparison';
}

function Section({ name, title, children }: { name: string; title: string; children: React.ReactNode }) {
  return (
    <section data-section={name} className="min-w-0 space-y-2">
      <h3 className="font-sora text-sm font-semibold text-maa-accent-label">{title}</h3>
      {children}
    </section>
  );
}

function Lines({ lines, label }: { lines: string[]; label: string }) {
  if (!lines.length) return <p className="text-sm">None stated.</p>;
  return (
    <>
      <p className="text-xs text-maa-62">{lines.length} listed</p>
      <ul className="max-h-56 list-disc space-y-1 overflow-auto break-words pl-5 text-sm" tabIndex={0} aria-label={label}>
        {lines.map((line, i) => <li key={i}>{line}</li>)}
      </ul>
    </>
  );
}

/** Scalar bounds read as one range; a bound per period becomes one row per period. */
function Interval({ interval }: { interval: Record<string, unknown> }) {
  const lists = Object.entries(interval).filter(([, v]) => Array.isArray(v)) as [string, unknown[]][];
  const plain = Object.entries(interval).filter(([, v]) => !Array.isArray(v));
  return (
    <div className="space-y-1 rounded-maa-chip border border-maa-soft p-2">
      <Pairs entries={plain.map(([k, v]) => [k, <Value key={k} value={v} label={k} />])} />
      {lists.length > 0 && (
        <Table label={`${String(interval.level)} percent interval`}
          rows={lists[0][1].map((_, i) => ({ period: i + 1, ...Object.fromEntries(lists.map(([k, v]) => [k, v[i]])) }))} />
      )}
    </div>
  );
}

function Uncertainty({ uncertainty }: { uncertainty: DemoResult['uncertainty'] }) {
  const { intervals, scenarios, n_samples: samples, seed } = uncertainty;
  return (
    <>
      <p className="font-mono text-xs">Samples: {samples ?? 'not stated'}</p>
      <p className="font-mono text-xs">Seed: {seed ?? 'not stated'}</p>
      {intervals?.length
        ? intervals.map((interval, i) => <Interval key={i} interval={interval} />)
        : <p className="text-sm">No interval is stored for this result.</p>}
      {scenarios?.length ? (
        <>
          <p className="text-sm text-maa-72">Scenarios</p>
          <Table rows={scenarios} label="Scenarios" />
        </>
      ) : <p className="text-sm">No scenarios are stored for this result.</p>}
    </>
  );
}

export default function SampleCard({ entry }: { entry: DemoEntry }) {
  const { result, planted_effect: planted } = entry.sample;
  const reason = result.outputs.fallback_reason;
  return (
    <article id={entry.model} aria-labelledby={`${entry.model}-title`}
      className="min-w-0 scroll-mt-4 space-y-5 rounded-maa-card border border-maa bg-maa-panel p-4 sm:p-6">
      <header className="space-y-2">
        <section data-section="synthetic-label"><SyntheticBadge /></section>
        <p className="text-xs uppercase tracking-wide text-maa-62">{kind(result)}</p>
        <h2 id={`${entry.model}-title`} className="font-sora text-xl font-semibold">{entry.title}</h2>
      </header>

      <Section name="solver-status" title="Solver status">
        <Pairs entries={[
          ['solver status', result.method.solver_status],
          ['result status', result.status],
          ['method', result.method.name],
          ['version', result.method.version],
          ['provenance', result.provenance],
          ['rows used as input', result.inputs.row_count],
          ['dataset hash', result.inputs.dataset_hash],
        ]} />
      </Section>

      <Section name="explanation" title="Stored explanation (templated, shown as stored)">
        <p data-testid="explanation" className="whitespace-pre-line break-words rounded-maa-chip bg-maa-cell p-3 text-sm leading-6">
          {result.explanation}
        </p>
      </Section>

      <Section name="outputs" title="Outputs">
        <Outputs outputs={result.outputs} />
        {planted !== undefined && (
          <p className="text-sm text-maa-72">Value built into the synthetic data: {planted}</p>
        )}
      </Section>

      <Section name="uncertainty" title="Uncertainty">
        <Uncertainty uncertainty={result.uncertainty} />
      </Section>

      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2">
        <Section name="data-sufficiency" title="Data sufficiency">
          <p className="font-mono text-xs">Level: {result.data_sufficiency.level}</p>
          {result.data_sufficiency.checks.length ? (
            <ul className="max-h-56 space-y-1 overflow-auto break-words text-sm" tabIndex={0} aria-label="Data checks">
              {result.data_sufficiency.checks.map((check, i) => (
                <li key={i}>
                  <span className={check.passed ? 'text-maa-success' : 'text-maa-warning'}>
                    {check.passed ? 'passed' : 'not passed'}
                  </span>{' '}
                  — {check.name}{check.detail && `: ${check.detail}`}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm">No checks are listed.</p>}
        </Section>

        <Section name="fallback" title="Fallback">
          <p className="font-mono text-xs">Fallback used: {result.fallback_used ? 'yes' : 'no'}</p>
          {typeof reason === 'string' && <p className="break-words text-sm">{reason}</p>}
        </Section>

        <Section name="assumptions" title="Assumptions">
          <Lines lines={result.assumptions} label="Assumptions" />
        </Section>

        <Section name="constraints" title="Constraints">
          <Lines lines={result.constraints} label="Constraints" />
        </Section>

        <Section name="unknowns" title="Unknowns">
          <Lines lines={result.unknowns} label="Unknowns" />
        </Section>
      </div>
    </article>
  );
}
