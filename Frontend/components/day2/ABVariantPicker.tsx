'use client';

import React, { useState } from 'react';
import { Hash, Copy, Check } from 'lucide-react';

export interface ABVariant {
  variant: string; // 'A' | 'B' | 'C'
  caption: string;
  caption_ar?: string;
  hashtags?: string[];
  cta?: string;
  cta_ar?: string;
}

/**
 * Day 2 (Sprint 2.5) — A/B variant picker.
 * Renders the 3 variants a content-generation call returns (see
 * Backend main.py /api/content/generate -> ab_variants) as selectable tabs,
 * so the user can pick a winner before publishing/scheduling.
 */
export default function ABVariantPicker({
  variants,
  onSelect,
}: {
  variants: ABVariant[];
  onSelect?: (variant: ABVariant) => void;
}) {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);

  if (!variants || variants.length === 0) return null;
  const current = variants[active];

  const copy = () => {
    navigator.clipboard.writeText(
      `${current.caption}\n\n${(current.hashtags || []).map((h) => `#${h.replace('#', '')}`).join(' ')}`,
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5">
        {variants.map((v, i) => (
          <button
            key={v.variant || i}
            onClick={() => {
              setActive(i);
              onSelect?.(v);
            }}
            className={`text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full border transition-all ${
              i === active
                ? 'bg-[#00D1FF]/20 border-[#00D1FF]/50 text-[#00D1FF]'
                : 'bg-white/5 border-white/15 text-white/50 hover:border-white/30'
            }`}
          >
            Variant {v.variant || String.fromCharCode(65 + i)}
          </button>
        ))}
        <button
          onClick={copy}
          className="ml-auto flex items-center gap-1 text-[10px] text-white/40 hover:text-white/80 transition-colors"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      <p className="text-sm text-white/85 leading-relaxed">{current.caption}</p>
      {current.caption_ar && (
        <p
          className="text-sm text-[#00D1FF]/70 leading-relaxed text-right border-t border-white/10 pt-3"
          dir="rtl"
        >
          {current.caption_ar}
        </p>
      )}
      {(current.hashtags?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {current.hashtags!.slice(0, 6).map((h, i) => (
            <span
              key={i}
              className="flex items-center gap-0.5 text-[10px] text-[#00D1FF]/70 bg-[#00D1FF]/5 border border-[#00D1FF]/15 rounded-full px-2 py-0.5"
            >
              <Hash size={8} />
              {h.replace('#', '')}
            </span>
          ))}
        </div>
      )}
      {current.cta && (
        <div className="text-[11px] font-bold text-white/70 pt-2 border-t border-white/10">
          CTA: {current.cta}
        </div>
      )}
    </div>
  );
}
