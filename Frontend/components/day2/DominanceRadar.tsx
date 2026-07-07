'use client';

import React from 'react';

export interface DominanceRadarData {
  brand_awareness?: number;
  content_quality?: number;
  channel_coverage?: number;
  engagement_rate?: number;
  conversion_efficiency?: number;
  share_of_voice?: number;
  innovation_score?: number;
  customer_loyalty?: number;
  [key: string]: number | undefined;
}

const DIMENSION_LABELS: Record<string, string> = {
  brand_awareness: 'Brand Awareness',
  content_quality: 'Content Quality',
  channel_coverage: 'Channel Coverage',
  engagement_rate: 'Engagement Rate',
  conversion_efficiency: 'Conversion Efficiency',
  share_of_voice: 'Share of Voice',
  innovation_score: 'Innovation',
  customer_loyalty: 'Customer Loyalty',
};

/**
 * Day 2 (Sprint 2.5) — 8-dimension Dominance Radar.
 * Renders the `dominance_radar` object returned by Backend
 * /api/strategy/generate (Backend/app/engines/strategy.py + main.py inline
 * fallback) as an SVG spider chart. Pure SVG, no chart library dependency.
 */
export default function DominanceRadar({ data, size = 320 }: { data: DominanceRadarData; size?: number }) {
  const keys = Object.keys(DIMENSION_LABELS).filter((k) => data && data[k] !== undefined);
  const axes = keys.length >= 3 ? keys : Object.keys(DIMENSION_LABELS);
  const n = axes.length;
  const center = size / 2;
  const radius = size * 0.36;
  const levels = 4;

  const angleFor = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const pointFor = (i: number, value: number) => {
    const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
    const angle = angleFor(i);
    return [center + r * Math.cos(angle), center + r * Math.sin(angle)];
  };

  const dataPoints = axes.map((k, i) => pointFor(i, data?.[k] ?? 0));
  const polygonPoints = dataPoints.map(([x, y]) => `${x},${y}`).join(' ');

  return (
    <div className="flex flex-col items-center gap-3">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        {/* grid rings */}
        {Array.from({ length: levels }).map((_, li) => {
          const r = (radius * (li + 1)) / levels;
          const ringPoints = axes
            .map((_, i) => {
              const angle = angleFor(i);
              return `${center + r * Math.cos(angle)},${center + r * Math.sin(angle)}`;
            })
            .join(' ');
          return (
            <polygon
              key={li}
              points={ringPoints}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth={1}
            />
          );
        })}

        {/* axis lines + labels */}
        {axes.map((k, i) => {
          const angle = angleFor(i);
          const x2 = center + radius * Math.cos(angle);
          const y2 = center + radius * Math.sin(angle);
          const lx = center + (radius + 22) * Math.cos(angle);
          const ly = center + (radius + 22) * Math.sin(angle);
          return (
            <g key={k}>
              <line x1={center} y1={center} x2={x2} y2={y2} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
              <text
                x={lx}
                y={ly}
                fontSize={9}
                fill="rgba(255,255,255,0.55)"
                textAnchor="middle"
                dominantBaseline="middle"
                fontFamily="monospace"
                letterSpacing={0.5}
              >
                {DIMENSION_LABELS[k] ?? k}
              </text>
            </g>
          );
        })}

        {/* data polygon */}
        <polygon
          points={polygonPoints}
          fill="rgba(0,209,255,0.18)"
          stroke="#00D1FF"
          strokeWidth={2}
        />
        {dataPoints.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={3} fill="#00D1FF" />
        ))}
      </svg>

      <div className="grid grid-cols-4 gap-2 w-full max-w-md">
        {axes.map((k) => (
          <div key={k} className="text-center">
            <div className="text-[9px] uppercase tracking-widest text-white/40 font-mono">
              {(DIMENSION_LABELS[k] ?? k).split(' ')[0]}
            </div>
            <div className="text-sm font-black text-[#00D1FF]">{Math.round(data?.[k] ?? 0)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
