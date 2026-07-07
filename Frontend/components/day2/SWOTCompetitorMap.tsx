'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';

export interface SWOTCompetitor {
  name: string;
  strengths?: string[];
  weaknesses?: string[];
  threat_level?: 'HIGH' | 'MEDIUM' | 'LOW' | string;
}

const THREAT_STYLES: Record<string, string> = {
  HIGH: 'border-red-400/40 bg-red-400/10 text-red-400',
  MEDIUM: 'border-amber-400/40 bg-amber-400/10 text-amber-400',
  LOW: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-400',
};

/**
 * Day 2 (Sprint 2.5) — SWOT Competitor Map.
 * Renders the `competitors` array from Backend /api/swot/analyze
 * (each entry: name, strengths[], weaknesses[], threat_level) as a grid of
 * competitor cards ranked by threat level, instead of a plain bullet list.
 */
export default function SWOTCompetitorMap({ competitors }: { competitors: SWOTCompetitor[] }) {
  if (!competitors || competitors.length === 0) return null;

  const order: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const sorted = [...competitors].sort(
    (a, b) => (order[a.threat_level ?? 'LOW'] ?? 3) - (order[b.threat_level ?? 'LOW'] ?? 3),
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {sorted.map((c, i) => {
        const style = THREAT_STYLES[c.threat_level ?? ''] ?? 'border-white/20 bg-white/5 text-white/60';
        return (
          <div
            key={c.name + i}
            className={`rounded-2xl border p-5 flex flex-col gap-3 ${style.split(' ')[0]} ${style.split(' ')[1]}`}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black text-white">{c.name}</h4>
              <span
                className={`flex items-center gap-1 text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border ${style}`}
              >
                <AlertTriangle size={9} /> {c.threat_level ?? 'N/A'}
              </span>
            </div>
            {(c.strengths?.length ?? 0) > 0 && (
              <div>
                <div className="text-[9px] uppercase tracking-widest text-emerald-400/70 font-mono mb-1">
                  Strengths
                </div>
                <ul className="text-xs text-white/70 space-y-0.5 list-disc list-inside">
                  {c.strengths!.slice(0, 3).map((s, si) => (
                    <li key={si}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
            {(c.weaknesses?.length ?? 0) > 0 && (
              <div>
                <div className="text-[9px] uppercase tracking-widest text-red-400/70 font-mono mb-1">
                  Weaknesses
                </div>
                <ul className="text-xs text-white/70 space-y-0.5 list-disc list-inside">
                  {c.weaknesses!.slice(0, 3).map((w, wi) => (
                    <li key={wi}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
