'use client';

import React from 'react';
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
} from 'recharts';

interface DominanceRadarProps {
  data?: Record<string, number>;
}

/**
 * Renders the "Market Dominance Radar" (8 dimensions) from the real
 * `strategy.dominance_radar` object the strategy-engine page already
 * receives — no fabricated dimensions or scores.
 */
export default function DominanceRadar({ data }: DominanceRadarProps) {
  if (!data || Object.keys(data).length === 0) {
    return <p className="text-xs text-white/40">No dominance data available.</p>;
  }

  const chartData = Object.entries(data).map(([dimension, value]) => ({
    dimension,
    value,
  }));

  return (
    <div className="w-full h-72">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={chartData} outerRadius="75%">
          <PolarGrid stroke="rgba(255,255,255,0.1)" />
          <PolarAngleAxis
            dataKey="dimension"
            tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 10 }}
          />
          <PolarRadiusAxis angle={30} tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 9 }} />
          <Radar
            dataKey="value"
            stroke="#7ce0a0"
            fill="#7ce0a0"
            fillOpacity={0.35}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
