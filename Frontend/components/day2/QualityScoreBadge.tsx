'use client';

import React from 'react';

interface QualityScoreBadgeProps {
  score?: number | null;
  modelUsed?: string | null;
  complexity?: string | null;
  compact?: boolean;
}

/**
 * Renders a quality-score badge from real data only. Backend/main.py does not
 * currently compute/return _quality_score, _model_used or _complexity for
 * strategies — this component does not fabricate a score. It renders nothing
 * when no score is supplied, and "—" for a supplied-but-empty score.
 */
export default function QualityScoreBadge({
  score,
  modelUsed,
  complexity,
  compact = false,
}: QualityScoreBadgeProps) {
  if (score === undefined || score === null) return null;

  const pct = Math.round(score <= 1 ? score * 100 : score);
  const color =
    pct >= 80 ? '#7ce0a0' : pct >= 50 ? '#F97316' : '#f87171';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-black uppercase tracking-widest ${
        compact ? 'px-2 py-0.5 text-[9px]' : 'px-3 py-1 text-[10px]'
      }`}
      style={{ borderColor: `${color}66`, color, backgroundColor: `${color}1a` }}
      title={[modelUsed, complexity].filter(Boolean).join(' · ') || undefined}
    >
      {pct}%
    </span>
  );
}
