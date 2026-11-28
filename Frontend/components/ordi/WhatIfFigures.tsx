// A number or sentence of the What-If tab, written with the place it is stored (relative to the sample, under
// `what_if`), so that a test can find it there again.
import React from 'react';
import { exact } from '@/lib/ordi-demo/chart-view';

export function N({ path, value }: { path: string; value: number }) {
  return <span data-num={JSON.stringify(['value', [`what_if.${path}`]])} data-exact="">{exact(value)}</span>;
}

/** The first stored number minus the second. */
export function Diff({ paths, values }: { paths: [string, string]; values: [number, number] }) {
  const difference = Math.round((values[0] - values[1]) * 1e9) / 1e9 + 0;
  return (
    <span data-num={JSON.stringify(['diff', paths.map((p) => `what_if.${p}`)])}>
      {exact(difference)}
    </span>
  );
}

export function T({ path, text }: { path: string; text: string }) {
  return <span data-text={`what_if.${path}`}>{text}</span>;
}

export const card = 'min-w-0 space-y-4 rounded-maa-card border border-maa bg-maa-panel p-4 sm:p-6';
export const control = 'ordi-control rounded-maa-control border px-3 py-2 text-left text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';
export const heading = 'font-sora text-sm font-semibold text-maa-accent-label';
