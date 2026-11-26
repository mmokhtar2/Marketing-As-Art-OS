// The stored outputs. Small values are shown at once; long tables are folded away until asked for.
import React from 'react';
import type { DemoResult } from '@/lib/ordi-demo';
import Value, { humanize } from './Value';

// Labels that would otherwise read as more than the result says.
const LABELS: Record<string, string> = {
  drivers: 'inputs the model relies on',
  refutations: 'robustness checks',
};
const CHECK_NAMES: Record<string, string> = {
  placebo_treatment: 'shuffled treatment',
  random_common_cause: 'added random column',
  data_subset: 'subsets of the rows',
};

const readable = (key: string, value: unknown) =>
  key === 'refutations' && Array.isArray(value)
    ? value.map((r: Record<string, unknown>) => ({ ...r, name: CHECK_NAMES[String(r.name)] ?? r.name }))
    : value;

const isLong = (value: unknown) =>
  typeof value === 'object' && value !== null && (Array.isArray(value) ? value.length > 0 : Object.keys(value).length > 0);

export default function Outputs({ outputs }: { outputs: DemoResult['outputs'] }) {
  const entries = Object.entries(outputs);
  if (!entries.length) return <p className="text-sm">No outputs are stored.</p>;
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
        {entries.filter(([, v]) => !isLong(v)).map(([key, v]) => (
          <React.Fragment key={key}>
            <dt className="text-maa-62">{LABELS[key] ?? humanize(key)}</dt>
            <dd className="min-w-0 break-words font-mono text-xs leading-6"><Value value={v} label={humanize(key)} /></dd>
          </React.Fragment>
        ))}
      </dl>
      {entries.filter(([, v]) => isLong(v)).map(([key, v]) => (
        <details key={key} className="rounded-maa-chip border border-maa-soft px-3 py-2">
          <summary className="cursor-pointer text-sm text-maa-72">
            {LABELS[key] ?? humanize(key)}{Array.isArray(v) ? ` (${v.length})` : ''}
          </summary>
          <div className="mt-2 min-w-0"><Value value={readable(key, v)} label={LABELS[key] ?? humanize(key)} /></div>
        </details>
      ))}
    </div>
  );
}
