'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';

/**
 * Day 2 (Sprint 2.5) — Quality-score badge.
 * Renders the Nemotron quality gate score (0.0-1.0) that every generation
 * endpoint now returns from Backend main.py's run_generation_pipeline().
 * Color bands mirror ml_infrastructure/config.py thresholds:
 *   >= 0.70 high_quality, >= 0.50 acceptable, >= 0.35 low_quality, < 0.35 reject
 */
export default function QualityScoreBadge({
  score,
  modelUsed,
  complexity,
  compact = false,
}: {
  score?: number | null;
  modelUsed?: string | null;
  complexity?: string | null;
  compact?: boolean;
}) {
  if (score === undefined || score === null) return null;

  const pct = Math.round(score * 100);
  const band =
    score >= 0.7
      ? { label: 'High Quality', color: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/30' }
      : score >= 0.5
      ? { label: 'Acceptable', color: 'text-cyan-400 bg-cyan-400/10 border-cyan-400/30' }
      : score >= 0.35
      ? { label: 'Low Quality', color: 'text-amber-400 bg-amber-400/10 border-amber-400/30' }
      : { label: 'Regenerate Suggested', color: 'text-red-400 bg-red-400/10 border-red-400/30' };

  if (compact) {
    return (
      <span
        className={`inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border ${band.color}`}
        title={modelUsed ? `Model: ${modelUsed}` : undefined}
      >
        <Sparkles size={9} /> {pct}%
      </span>
    );
  }

  return (
    <div
      className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-full border ${band.color}`}
    >
      <Sparkles size={11} />
      <span>{band.label}</span>
      <span className="opacity-70">{pct}%</span>
      {complexity && <span className="opacity-50 normal-case font-mono">· {complexity}</span>}
      {modelUsed && <span className="opacity-40 normal-case font-mono">· {modelUsed.split('/').pop()}</span>}
    </div>
  );
}
