'use client';
/**
 * NVIDIA Inspection Banner
 * ─────────────────────────────────────────────────────────────────────────
 * The ONLY new UI surface introduced by the /Nvidia/* public inspection
 * routes. It is a thin, collapsible strip rendered ABOVE the real MAA page
 * component — it does not alter, wrap, resize, or restyle that page in any
 * way. The MAA product remains visually dominant; this is deliberately
 * small and out of the way once read.
 *
 * Content policy (per the NVIDIA submission's scope-honesty rule): every
 * technology claim here is bucketed as Currently used / Integrated —
 * available / Being evaluated. Nothing is asserted as "currently used"
 * unless it is verified running in production as of this build.
 */
import React, { useState } from 'react';
import { Cpu, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';

type TechRow = { label: string; status: 'live' | 'integrated' | 'evaluating'; note: string };

const STATUS_STYLE: Record<TechRow['status'], { bg: string; text: string; label: string }> = {
  live: { bg: 'bg-emerald-500/15', text: 'text-emerald-400', label: 'Currently used' },
  integrated: { bg: 'bg-amber-500/15', text: 'text-amber-400', label: 'Integrated — available' },
  evaluating: { bg: 'bg-sky-500/15', text: 'text-sky-400', label: 'Being evaluated' },
};

const TECH_ROWS: TechRow[] = [
  { label: 'NVIDIA NIM inference backbone', status: 'live', note: 'Primary path for production model calls; two other providers serve as availability fallback.' },
  { label: 'Nemotron Super 120B (reasoning tier)', status: 'live', note: 'Primary model for strategy, campaigns, and market-analysis generation.' },
  { label: 'Nemotron Nano 30B (classification tier)', status: 'live', note: 'Request complexity routing.' },
  { label: 'Nemotron 3.5 Content Safety', status: 'live', note: 'Independent of the governed pipeline by design.' },
  { label: 'NeMo per-brand fine-tuning', status: 'evaluating', note: 'Configuration committed; no checkpoint trained yet.' },
  { label: 'Hosted Nemotron reward model', status: 'evaluating', note: 'Retired upstream by NVIDIA; a judge-model substitute is live and scores governed outputs.' },
];

export default function NvidiaInspectionBanner({ productName }: { productName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full border-b border-white/10 bg-black/60 backdrop-blur-sm text-white text-sm">
      <div className="flex items-center justify-between px-4 py-2 gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck size={16} className="text-[#76B900] shrink-0" />
          <span className="font-semibold whitespace-nowrap">MAA Product Inspection</span>
          <span className="text-white/40 hidden sm:inline">·</span>
          <span className="text-white/60 truncate">
            Live MAA production interface — {productName}.
          </span>
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1 shrink-0 rounded-md px-2 py-1 text-xs font-medium text-white/70 hover:text-white hover:bg-white/10 transition"
        >
          <Cpu size={13} />
          Architecture notes
          {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {open && (
        <div className="px-4 pb-4 pt-1 border-t border-white/10 space-y-3">
          <p className="text-white/70 leading-relaxed max-w-3xl">
            This page is the actual production {productName} interface, generating real output
            against the MAA-SKB (our in-house Scientific Knowledge Base) through the same governed
            pipeline every customer request runs through: five in-house ML layers, ten validation
            gates, and NVIDIA-hosted multi-model inference — not a mockup or a static screenshot.
          </p>
          <div className="grid gap-1.5">
            {TECH_ROWS.map((row) => {
              const s = STATUS_STYLE[row.status];
              return (
                <div key={row.label} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`px-1.5 py-0.5 rounded ${s.bg} ${s.text} font-medium shrink-0`}>
                    {s.label}
                  </span>
                  <span className="font-medium text-white/90">{row.label}</span>
                  <span className="text-white/50">— {row.note}</span>
                </div>
              );
            })}
          </div>
          <p className="text-white/40 text-xs pt-1">
            Validation currently runs in enhance mode (the checks score every governed output and
            trigger one guided rewrite; no check yet blocks delivery). This is disclosed here for the same reason it is disclosed
            in our written submission: we would rather this survive inspection than look complete.
          </p>
        </div>
      )}
    </div>
  );
}
