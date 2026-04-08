import React from 'react';
import { Card } from './Card';

interface StrategyProps {
  tier: 'Creator' | 'Growth' | 'Pro' | 'Enterprise';
}

export const AIStrategyPanel: React.FC<StrategyProps> = ({ tier }) => {
  return (
    <div className="p-6 bg-black text-gold border border-gold/20 rounded-lg shadow-2xl">
      <h2 className="text-2xl font-bold tracking-widest uppercase mb-4">
        AI Strategy Engine // {tier}
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 border border-gold/10 bg-gold/5 rounded">
          <p className="text-xs opacity-50">PREDICTIVE MODELING</p>
          <p className="text-xl text-green-400">+24.6% Conversion Forecast</p>
        </div>
        <div className="p-4 border border-gold/10 bg-gold/5 rounded">
          <p className="text-xs opacity-50">SYSTEM STATUS</p>
          <p className="text-xl">Operational // 99.96% Uptime</p>
        </div>
      </div>
      {/* Visual representation of the SWOT Radar or Strategy Tree */}
      <div className="mt-8 h-64 bg-neural-pattern bg-contain bg-center opacity-80" />
    </div>
  );
};