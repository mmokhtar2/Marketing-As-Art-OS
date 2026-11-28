// The What-If tab: the stored grid of one decision model, and for one industry its capital decision. Server component.
import React from 'react';
import { samplesFor } from '@/lib/ordi-demo';
import type { IndustrySlug } from '@/lib/ordi-demo/industries';
import CapitalDecision from './CapitalDecision';
import Guardrails from './Guardrails';
import WhatIfExplorer from './WhatIfExplorer';

export default function WhatIf({ slug }: { slug: IndustrySlug }) {
  const entry = samplesFor(slug).find((e) => e.sample.what_if);
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 px-4 py-6">
      <Guardrails slug={slug} heading="What-If" />
      {!entry && <p className="text-sm">No precomputed scenarios are stored for this industry.</p>}
      {entry && (
        <div data-sample={entry.id} className="min-w-0 space-y-6">
          <WhatIfExplorer block={entry.sample.what_if!} title={entry.title} />
          {entry.sample.what_if!.capital_decision && (
            <CapitalDecision decision={entry.sample.what_if!.capital_decision} />
          )}
        </div>
      )}
    </main>
  );
}
