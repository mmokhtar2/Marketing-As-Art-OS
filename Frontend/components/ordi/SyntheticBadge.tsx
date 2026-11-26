import React from 'react';
import { SYNTHETIC_LABEL } from '@/lib/ordi-demo/validate';

export default function SyntheticBadge() {
  return (
    <p className="inline-block rounded-maa-chip border border-maa-accent-strong bg-maa-cell px-3 py-1 font-mono text-xs font-semibold tracking-wide text-maa-accent-light">
      {SYNTHETIC_LABEL}
    </p>
  );
}
