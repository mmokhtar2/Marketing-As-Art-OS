// The industry's heading and guardrails, as the pack states them, above the Dashboard and Decisions tabs.
import React from 'react';
import { INDUSTRIES, type IndustrySlug } from '@/lib/ordi-demo/industries';
import SyntheticBadge from './SyntheticBadge';

export default function Guardrails({ slug, heading }: { slug: IndustrySlug; heading: string }) {
  const industry = INDUSTRIES[slug];
  return (
    <div data-guardrails="" className="space-y-2 rounded-maa-card border border-maa bg-maa-panel p-4 sm:p-6">
      <SyntheticBadge />
      <p className="text-xs uppercase tracking-wide text-maa-62">{heading}</p>
      <h1 className="font-sora text-2xl font-bold sm:text-3xl">{industry.title}</h1>
      {industry.disclaimer && <p className="text-sm">{industry.disclaimer}</p>}
      {industry.notes.map((note) => <p key={note} className="text-sm">{note}</p>)}
      {industry.humanReview && <p className="text-sm font-semibold">Human review is required before any decision.</p>}
    </div>
  );
}
