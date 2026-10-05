'use client';

import React, { useState } from 'react';
import { RoadmapLabel } from '@/components/maa';

interface ABVariantEntry {
  variant: string;
  caption: string;
  caption_ar?: string;
  hashtags?: string[];
  cta?: string;
  cta_ar?: string;
}

interface ABVariantPickerProps {
  variants: ABVariantEntry[];
}

/**
 * Lets the user flip between generated A/B caption variants for a content
 * piece. Operates purely on real data passed in via props (no fabricated
 * performance numbers — there is no A/B testing backend yet in Backend/main.py,
 * so this is local-state variant selection only, not a results comparator).
 */
export default function ABVariantPicker({ variants }: ABVariantPickerProps) {
  const [activeIdx, setActiveIdx] = useState(0);

  if (!variants || variants.length === 0) return null;

  const active = variants[Math.min(activeIdx, variants.length - 1)];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        {variants.map((v, i) => (
          <button
            key={v.variant || i}
            type="button"
            onClick={() => setActiveIdx(i)}
            className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-all ${
              i === activeIdx
                ? 'bg-[#7ce0a0]/20 border-[#7ce0a0]/60 text-[#7ce0a0]'
                : 'bg-white/5 border-white/10 text-white/40 hover:text-white/70'
            }`}
          >
            {v.variant || `Variant ${i + 1}`}
          </button>
        ))}
        <RoadmapLabel feature="A/B testing results" />
      </div>

      <p className="text-sm text-white/85 leading-relaxed flex-1">{active.caption}</p>
      {active.caption_ar && (
        <p
          className="text-sm text-[#7ce0a0]/70 leading-relaxed flex-1 text-right font-arabic border-t border-white/10 pt-3"
          dir="rtl"
        >
          {active.caption_ar}
        </p>
      )}
      {active.hashtags && active.hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {active.hashtags.slice(0, 6).map((h, i) => (
            <span key={i} className="text-[10px] text-white/40">
              #{h.replace('#', '')}
            </span>
          ))}
        </div>
      )}
      {active.cta && (
        <span className="text-[10px] text-white/40 italic">
          CTA: {active.cta}
          {active.cta_ar ? ` · ${active.cta_ar}` : ''}
        </span>
      )}
    </div>
  );
}
