// One chart: its text alternative, the picture, and the same values as a table. Server component.
import React from 'react';
import { tableOf, type ChartSpec } from '@/lib/ordi-demo/chart-view';
import ChartFrame, { Legend, Notes } from './ChartFrame';
import ChartHost from './ChartHost';
import { Exact, Line, td, th } from './Figures';

function DataTable({ spec }: { spec: ChartSpec }) {
  return (
    <details data-chart-table="">
      <summary className="cursor-pointer text-xs text-maa-72">
        Data table<span className="sr-only">: {spec.title}</span>
      </summary>
      <div className="mt-2 space-y-3">
        {spec.views.map((view, i) => {
          const { head, rows } = tableOf(view);
          const name = `${spec.id}:table:${i}`;
          return (
            <div key={i} data-table-view={i} className="max-h-80 max-w-full overflow-auto rounded-maa-chip border border-maa-soft"
              tabIndex={0} role="group" aria-labelledby={name}>
              <table className="w-full border-collapse text-left text-xs">
                <caption id={name} className="px-2 py-1 text-left text-maa-72">
                  {spec.title}
                  {spec.choice && <> ({spec.choice.label}: <Line parts={spec.choice.options[i]} />)</>}
                </caption>
                <thead>
                  <tr>{head.map((cell, c) => <th key={c} scope="col" className={th}><Line parts={cell} /></th>)}</tr>
                </thead>
                <tbody>
                  {rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => (
                        <td key={c} className={td}>
                          {cell === null ? 'none' : Array.isArray(cell) ? <Line parts={cell} />
                            : <span className="font-mono"><Exact fig={cell.exact} /></span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {view.notes && <div className="px-2 py-1"><Notes view={view} /></div>}
            </div>
          );
        })}
      </div>
    </details>
  );
}

export default function Chart({ spec }: { spec: ChartSpec }) {
  const view = spec.views[0];
  return (
    <div data-chart={spec.id} className="min-w-0 space-y-2">
      <p data-chart-text="" className="break-words text-xs text-maa-72"><Line parts={spec.text} /></p>
      <ChartHost spec={spec}>
        <div className="min-w-0 space-y-2">
          {view.series.length > 1 && view.kind !== 'lanes' && <Legend series={view.series} />}
          <ChartFrame view={view} />
          <Notes view={view} />
        </div>
      </ChartHost>
      <DataTable spec={spec} />
    </div>
  );
}
