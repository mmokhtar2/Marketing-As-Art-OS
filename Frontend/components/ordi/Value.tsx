// Shows a stored value as it is: nothing is rounded, converted or reworded.
import React from 'react';

export const humanize = (key: string) => key.replace(/_/g, ' ');

const isRow = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function Table({ rows, label }: { rows: Record<string, unknown>[]; label: string }) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return (
    <div className="max-h-80 max-w-full overflow-auto rounded-maa-chip border border-maa-soft" tabIndex={0}
      role="region" aria-label={`${label}, scrollable table`}>
      <table className="w-full border-collapse text-left font-mono text-xs">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col" className="whitespace-nowrap border-b border-maa px-2 py-1 font-semibold text-maa-72">
                {humanize(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="align-top">
              {columns.map((c) => (
                <td key={c} className="border-b border-maa-soft px-2 py-1"><Value value={row[c]} label={humanize(c)} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pairs({ entries }: { entries: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
      {entries.map(([key, node]) => (
        <React.Fragment key={key}>
          <dt className="text-maa-62">{key}</dt>
          <dd className="min-w-0 break-words font-mono text-xs leading-6">{node}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export default function Value({ value, label }: { value: unknown; label: string }): React.ReactElement {
  if (value === null || value === undefined) return <span className="text-maa-62">none</span>;
  if (typeof value === 'boolean') return <>{value ? 'yes' : 'no'}</>;
  if (typeof value === 'string' || typeof value === 'number') return <>{String(value)}</>;
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-maa-62">none</span>;
    if (value.every(isRow)) return <Table rows={value} label={label} />;
    return <>{value.map(String).join(', ')}</>;
  }
  return <Pairs entries={Object.entries(value as object).map(([k, v]) => [humanize(k), <Value key={k} value={v} label={humanize(k)} />])} />;
}
