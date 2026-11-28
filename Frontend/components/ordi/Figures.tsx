// Every figure and stored sentence on the Dashboard and Decisions tabs is rendered here, with where it came from.
import React from 'react';
import { exact } from '@/lib/ordi-demo/chart-view';
import { isFig, type Fig, type Part, type Txt } from '@/lib/ordi-demo/view-model';

export function Num({ fig }: { fig: Fig }) {
  return <span data-num={JSON.stringify([fig.op, fig.paths])}>{fig.text}</span>;
}

/** The stored number in full, for tooltips and data tables. A derived figure is shown as Num shows it. */
export function Exact({ fig }: { fig: Fig }) {
  if (fig.op !== 'value') return <Num fig={fig} />;
  return <span data-num={JSON.stringify([fig.op, fig.paths])} data-exact="">{exact(fig.value)}</span>;
}

export function Stored({ t }: { t: Txt }) {
  return <span data-text={t.path}>{t.text}</span>;
}

export function Line({ parts }: { parts: Part[] }) {
  return (
    <>
      {parts.map((part, i) =>
        typeof part === 'string' ? <React.Fragment key={i}>{part}</React.Fragment>
          : isFig(part) ? <Num key={i} fig={part} /> : <Stored key={i} t={part} />)}
    </>
  );
}

export function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="font-sora text-sm font-semibold text-maa-accent-label">{title}</h3>
      {children}
    </section>
  );
}

/** A table that scrolls inside its own box, so a narrow screen never scrolls sideways. */
export function Scroll({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="max-h-80 max-w-full overflow-auto rounded-maa-chip border border-maa-soft" tabIndex={0}
      role="region" aria-label={`${label}, scrollable table`}>
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  );
}

export const th = 'border-b border-maa px-2 py-1 font-semibold text-maa-72';
export const td = 'border-b border-maa-soft px-2 py-1 align-top break-words';
export const card = 'min-w-0 space-y-5 rounded-maa-card border border-maa bg-maa-panel p-4 sm:p-6';
