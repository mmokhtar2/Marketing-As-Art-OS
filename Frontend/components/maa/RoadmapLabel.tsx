import * as React from 'react';

/**
 * RoadmapLabel: the one shared label for a screen or section that has no
 * working backend yet (T05).
 *
 * Every Roadmap entry in docs/screen-inventory.md is either kept out of the
 * navigation or renders this label, and `feature` is exactly the inventory's
 * section text ("Whole screen" for an entire route). The test in
 * __tests__/screenInventory.test.ts checks that pairing, so do not reword one
 * without the other.
 */
export interface RoadmapLabelProps {
  /** What is not built yet, e.g. "Anomaly detection" or "Whole screen". */
  feature: string;
  className?: string;
}

export function RoadmapLabel({ feature, className = '' }: RoadmapLabelProps) {
  const whole = feature === 'Whole screen';
  const text = whole
    ? 'This screen is on the roadmap. It has no working backend yet.'
    : `${feature} is on the roadmap. It has no working backend yet.`;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-maa-chip border border-maa-accent bg-[rgba(232,176,75,0.08)] px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em] text-maa-accent-label ${className}`}
      title={text}
      data-roadmap-feature={feature}
    >
      <span aria-hidden="true">{whole ? 'Roadmap' : `Roadmap · ${feature}`}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
