// The Decisions tab: what a result shows, what to decide, what was recommended, and how it was made.
import React from 'react';
import { REFUSAL_SAMPLES, samplesFor } from '@/lib/ordi-demo';
import type { IndustrySlug } from '@/lib/ordi-demo/industries';
import { buildViewModel, type DecisionView, type Txt, type ViewModel } from '@/lib/ordi-demo/view-model';
import { Block, Line, Num, Stored, card } from './Figures';
import Guardrails from './Guardrails';
import ReviewButton from './ReviewButton';

const PARTS = [['shows', 'What this shows'], ['decide', 'What to decide'], ['check', 'What to check']] as const;

function Lines({ lines, label }: { lines: Txt[]; label: string }) {
  if (!lines.length) return <p className="text-xs">None stated.</p>;
  return (
    <ul className="max-h-56 list-disc space-y-1 overflow-auto break-words pl-5 text-xs" tabIndex={0} aria-label={label}>
      {lines.map((line) => <li key={line.path}><Stored t={line} /></li>)}
    </ul>
  );
}

function Trace({ trace, title }: { trace: DecisionView['trace']; title: string }) {
  const row = (name: string, value: React.ReactNode) => (
    <React.Fragment key={name}>
      <dt className="text-maa-62">{name}</dt>
      <dd className="min-w-0 break-words font-mono">{value}</dd>
    </React.Fragment>
  );
  return (
    <details data-trace="" className="rounded-maa-chip border border-maa-soft px-3 py-2">
      <summary className="cursor-pointer text-sm font-semibold">Decision Trace<span className="sr-only">: {title}</span></summary>
      <div className="mt-3 space-y-4">
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-[max-content_minmax(0,1fr)]">
          {row('method', <Stored t={trace.method} />)}
          {row('version', <Stored t={trace.version} />)}
          {row('solver status', trace.solver ? <Stored t={trace.solver} /> : 'none: nothing was solved')}
          {row('result status', <Stored t={trace.status} />)}
          {row('provenance', <Stored t={trace.provenance} />)}
          {row('rows used as input', <Num fig={trace.rows} />)}
          {row('dataset hash', <Stored t={trace.hash} />)}
          {row('fallback used', trace.fallback ? 'yes' : 'no')}
          {trace.fallbackReason && row('fallback reason', <Stored t={trace.fallbackReason} />)}
          {row('data sufficiency', <Stored t={trace.level} />)}
        </dl>
        <Block title="Data checks">
          {trace.checks.length ? (
            <ul className="space-y-1 break-words text-xs">
              {trace.checks.map((check) => (
                <li key={check.name.path}>
                  <span className={check.passed ? 'text-maa-success' : 'text-maa-warning'}>
                    {check.passed ? 'passed' : 'not passed'}
                  </span>
                  : <Stored t={check.name} />{check.detail.text && <> (<Stored t={check.detail} />)</>}
                </li>
              ))}
            </ul>
          ) : <p className="text-xs">No checks are listed.</p>}
        </Block>
        <Block title="Assumptions"><Lines lines={trace.assumptions} label={`Assumptions: ${title}`} /></Block>
        <Block title="Constraints"><Lines lines={trace.constraints} label={`Constraints: ${title}`} /></Block>
        <Block title="Unknowns"><Lines lines={trace.unknowns} label={`Unknowns: ${title}`} /></Block>
      </div>
    </details>
  );
}

function Decision({ view }: { view: ViewModel }) {
  const { summary, recommendation, trace } = view.decisions;
  const prefix = view.refused ? 'dec-refused' : 'dec';
  return (
    <section id={`${prefix}-${view.model}`} data-sample={view.id} data-refusal={view.refused ? '' : undefined}
      aria-labelledby={`${prefix}-${view.model}-title`} className={card}>
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-maa-62">{view.kind}</p>
        <h2 id={`${prefix}-${view.model}-title`} className="font-sora text-xl font-semibold">
          {view.title}{view.refused && ': refused'}
        </h2>
        <p data-checked="" className="inline-block rounded-maa-chip border border-maa bg-maa-cell px-2 py-1 text-xs">
          {view.checked}
        </p>
      </header>
      {summary ? (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3">
          {PARTS.map(([part, title]) => (
            <div key={part} data-summary={part} className="min-w-0 space-y-2 rounded-maa-chip border border-maa-soft bg-maa-cell p-3">
              <h3 className="font-sora text-sm font-semibold text-maa-accent-label">{title}</h3>
              <ul className="space-y-2 break-words text-sm">
                {summary[part].map((line) => <li key={line.path}><Stored t={line} /></li>)}
              </ul>
            </div>
          ))}
        </div>
      ) : <p className="text-sm">No plain summary is stored for this result.</p>}
      <Block title="Recommended option">
        {recommendation ? (
          <div data-recommendation="" className="space-y-2">
            <p className="text-sm font-semibold"><Line parts={recommendation.headline} /></p>
            <p className="text-xs text-maa-62">Stated trade-offs</p>
            <ul className="list-disc space-y-1 break-words pl-5 text-sm">
              {recommendation.tradeoffs.map((parts, i) => <li key={i}><Line parts={parts} /></li>)}
            </ul>
          </div>
        ) : <p className="text-sm">This result recommends no option. Use what it shows, with the checks listed.</p>}
      </Block>
      <Trace trace={trace} title={view.title} />
      {!view.refused && <ReviewButton title={view.title} />}
    </section>
  );
}

export default function Decisions({ slug }: { slug: IndustrySlug }) {
  const views = samplesFor(slug).map(buildViewModel);
  const refusals = REFUSAL_SAMPLES.filter((e) => e.sample.result.industry === slug).map(buildViewModel);
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 px-4 py-6">
      <Guardrails slug={slug} heading="Decisions" />
      {views.map((view) => <Decision key={view.id} view={view} />)}
      {refusals.map((view) => <Decision key={`refused-${view.id}`} view={view} />)}
    </main>
  );
}
