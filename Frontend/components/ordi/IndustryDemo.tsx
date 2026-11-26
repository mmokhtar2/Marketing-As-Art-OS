// The body of /demo/ordi/<industry>: a wave A industry with its stored results, or a "coming soon" notice.
import React from 'react';
import Link from 'next/link';
import { samplesFor } from '@/lib/ordi-demo';
import { INDUSTRIES, WAVE_A, isWaveA, type IndustrySlug } from '@/lib/ordi-demo/industries';
import SampleCard from './SampleCard';
import SyntheticBadge from './SyntheticBadge';

const chip =
  'inline-block rounded-maa-control border border-maa px-3 py-2 text-sm hover:border-maa-accent-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

function Industries({ current }: { current: IndustrySlug }) {
  return (
    <nav aria-label="Demo industries">
      <ul className="flex flex-wrap gap-2">
        {WAVE_A.map((slug) => (
          <li key={slug}>
            <Link href={`/demo/ordi/${slug}/`} aria-current={slug === current ? 'page' : undefined}
              className={`${chip} ${slug === current ? 'border-maa-accent-strong text-maa-accent-light' : ''}`}>
              {INDUSTRIES[slug].title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function IndustryDemo({ slug }: { slug: IndustrySlug }) {
  const industry = INDUSTRIES[slug];
  const entries = isWaveA(slug) ? samplesFor(slug) : [];
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 px-4 py-8">
      <header className="space-y-3 rounded-maa-card border border-maa bg-maa-panel p-4 sm:p-6">
        <SyntheticBadge />
        <p className="text-xs uppercase tracking-wide text-maa-62">Decision intelligence demo</p>
        <h1 className="font-sora text-2xl font-bold sm:text-3xl">{industry.title}</h1>
        {industry.headline && <p className="text-maa-72">{industry.headline}</p>}
        {isWaveA(slug) && (
          <p className="text-sm text-maa-72">
            These results were computed in advance from generated data. Nothing is computed on this page, and no
            customer data is used.
          </p>
        )}
        {industry.disclaimer && <p className="text-sm">{industry.disclaimer}</p>}
        {industry.notes.map((note) => <p key={note} className="text-sm">{note}</p>)}
        {industry.humanReview && <p className="text-sm font-semibold">Human review is required before any decision.</p>}
      </header>

      <Industries current={slug} />

      {isWaveA(slug) ? (
        <>
          <nav aria-label="Results on this page">
            <ul className="flex flex-wrap gap-2">
              {entries.map((e) => <li key={e.id}><a href={`#${e.model}`} className={chip}>{e.title}</a></li>)}
            </ul>
          </nav>
          {entries.map((entry) => <SampleCard key={entry.id} entry={entry} />)}
        </>
      ) : (
        <div className="rounded-maa-card border border-maa bg-maa-panel p-6">
          <h2 className="font-sora text-xl font-semibold">Coming soon</h2>
          <p className="mt-2 text-sm text-maa-72">
            The {industry.title} demo is not available yet. The industries listed above are.
          </p>
        </div>
      )}
    </main>
  );
}
