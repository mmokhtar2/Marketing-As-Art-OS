// The Dashboard tab: what was computed, in pictures. Server component; all of it comes from buildViewModel.
import React from 'react';
import { samplesFor } from '@/lib/ordi-demo';
import type { IndustrySlug } from '@/lib/ordi-demo/industries';
import { buildViewModel, type ViewModel } from '@/lib/ordi-demo/view-model';
import {
  Allocation, Baseline, Constraints, Forecast, Prediction, Routes, Sensitivity, Simulation, Stances, Timeline,
  Treatment,
} from './Charts';
import { Line, card } from './Figures';
import Guardrails from './Guardrails';

function Sample({ view }: { view: ViewModel }) {
  return (
    <section id={`dash-${view.model}`} data-sample={view.id} aria-labelledby={`dash-${view.model}-title`} className={card}>
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-maa-62">{view.kind}</p>
        <h2 id={`dash-${view.model}-title`} className="font-sora text-xl font-semibold">{view.title}</h2>
        <p data-checked="" className="inline-block rounded-maa-chip border border-maa bg-maa-cell px-2 py-1 text-xs">
          {view.checked}
        </p>
      </header>
      {view.forecast && <Forecast view={view.forecast} of={view.title} />}
      {view.allocation && <Allocation view={view.allocation} />}
      {view.timeline && <Timeline view={view.timeline} of={view.title} />}
      {view.routes && <Routes rows={view.routes} of={view.title} />}
      {view.simulation && <Simulation view={view.simulation} of={view.title} />}
      {view.prediction && <Prediction view={view.prediction} of={view.title} />}
      {view.treatment && <Treatment view={view.treatment} />}
      {view.baseline && <Baseline view={view.baseline} />}
      {view.stances && <Stances {...view.stances} of={view.title} />}
      {view.constraints && <Constraints view={view.constraints} of={view.title} />}
      {view.sensitivity && <Sensitivity view={view.sensitivity} />}
    </section>
  );
}

export default function Dashboard({ slug }: { slug: IndustrySlug }) {
  const views = samplesFor(slug).map(buildViewModel);
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 px-4 py-6">
      <Guardrails slug={slug} heading="Dashboard" />
      <section aria-label="Headline figures">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {views.filter((v) => v.tile).map((v) => (
            <li key={v.id} data-sample={v.id} data-tile="" className="min-w-0 rounded-maa-card border border-maa bg-maa-panel p-4">
              <p className="text-xs uppercase tracking-wide text-maa-62">{v.title}</p>
              <p className="text-xs text-maa-72"><Line parts={v.tile!.caption} /></p>
              <p className="break-words font-sora text-2xl font-bold text-maa-accent-light"><Line parts={[v.tile!.value]} /></p>
              {v.tile!.note.length > 0 && <p className="break-words text-xs text-maa-62"><Line parts={v.tile!.note} /></p>}
              <a href={`#dash-${v.model}`} className="mt-1 inline-block text-xs underline focus-visible:outline focus-visible:outline-2">
                Details<span className="sr-only">: {v.title}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      {views.map((view) => <Sample key={view.id} view={view} />)}
    </main>
  );
}
