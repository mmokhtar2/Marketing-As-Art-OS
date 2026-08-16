'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { LayoutGrid, ArrowUpRight, ArrowDownRight, Target, Users, MousePointer2, CreditCard, Menu, Trophy, Filter } from 'lucide-react';

interface KPICard {
  label: string;
  val: string;
  trend: string;
  up: boolean;
}

interface MatrixRow {
  source: string;
  imp: string;
  conv: string;
  spend: string;
  rev: string;
  eff: string;
}

interface KPIResponse {
  cards: KPICard[];
  matrix: MatrixRow[];
}

interface ROICard {
  campaign_id: string;
  name: string;
  platform: string;
  rank: number;
  revenue: number;
  recommended_action: string;
}

interface FunnelChannel {
  channel: string;
  stages: Record<string, number>;
  total: number;
}

import { MAA_CONSTANTS, supabase } from '@/lib/supabase';
const BACKEND_URL = MAA_CONSTANTS.BACKEND_URL;

// /api/kpi-matrix requires a valid Supabase bearer token (Backend/app/core/auth.py
// get_current_user). Pull the real session token, same pattern as campaigns/page.tsx.
async function getAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchWithRetry(url: string, options: RequestInit, retries = 3, delay = 1000): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        ...options,
        headers: { ...(await getAuthHeaders()), ...(options.headers || {}) },
      });
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      return res;
    } catch (e) {
      if (i === retries - 1) throw e;
      await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
    }
  }
  throw new Error('Max retries reached');
}

const iconMapping: Record<string, React.ElementType> = {
  'Customer Acquisition Cost': Target,
  'Lifetime Value (LTV)': Users,
  'Click-Through Rate': MousePointer2,
  'ROAS (Aggregated)': CreditCard,
  'Default': LayoutGrid
};

export default function KPIMatrix() {
  const [timeframe, setTimeframe] = useState<'Daily' | 'Weekly' | 'Monthly'>('Daily');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [cards, setCards] = useState<KPICard[]>([]);

  const [roiCards, setRoiCards] = useState<ROICard[]>([]);
  const [funnel, setFunnel] = useState<FunnelChannel[]>([]);

  const [matrixData, setMatrixData] = useState<MatrixRow[]>([]);

  const loadKPIData = useCallback(async (selectedTimeframe: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchWithRetry(`${BACKEND_URL}/api/kpi-matrix?timeframe=${selectedTimeframe.toLowerCase()}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });
      const data: KPIResponse = await response.json();
      
      if (data.cards?.length) setCards(data.cards);
      if (data.matrix?.length) setMatrixData(data.matrix);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch KPI matrix');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKPIData(timeframe);
  }, [timeframe, loadKPIData]);

  // NOTE: /api/analytics/roi-cards and /api/analytics/funnel do not exist in
  // Backend/main.py (grep confirms no matching @app route) — these calls always
  // 404 and roiCards/funnel stay empty, which just hides the two optional
  // sections below (they only render when length > 0). DECISION REQUIRED:
  // build real endpoints for ranked ROI cards / per-channel funnel, or remove
  // the dead UI sections — not done here since it needs new backend logic.
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/analytics/roi-cards`).then(r => r.ok ? r.json() : { cards: [] })
      .then(d => setRoiCards(d.cards || [])).catch(() => setRoiCards([]));
    fetch(`${BACKEND_URL}/api/analytics/funnel`).then(r => r.ok ? r.json() : { funnel: [] })
      .then(d => setFunnel(d.funnel || [])).catch(() => setFunnel([]));
  }, []);

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Sky-Horizon', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      {/* Background - Full frame cover */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/40.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#38BDF8]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto h-full gap-6 px-8 pt-20 pb-8">
            
            {/* HEADER - Centered Title */}
            <div className="flex-shrink-0 flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-[#FFFFFF] text-center">KPI Matrix</h1>
              <p className="text-[#38BDF8] font-mono text-[10px] mt-2 tracking-[0.3em] uppercase text-center">Deep-Core Performance Attribution</p>
              
              {error && <p className="text-red-400 text-xs mt-2 font-mono">{error}</p>}
              
              <div className="flex bg-white/10 backdrop-blur-[2px] rounded-full p-1 border border-white/20 mt-4">
                {(['Daily', 'Weekly', 'Monthly'] as const).map(tf => (
                  <button 
                    key={tf}
                    onClick={() => setTimeframe(tf)}
                    className={`px-4 py-1.5 rounded-full text-[10px] font-bold uppercase transition-all ${
                      timeframe === tf 
                        ? 'bg-[#38BDF8] text-[#0C4A6E]' 
                        : 'text-[#E0F2FE]/60 hover:text-[#FFFFFF]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>

            {/* TOP KPI CARDS - Minimum Blur */}
            {!loading && cards.length === 0 && (
              <div className="flex-shrink-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 text-center">
                <span className="text-xs font-mono uppercase tracking-widest text-[#E0F2FE]/50">
                  {error ? `NOT CONNECTED · ${error}` : 'NO DATA AVAILABLE · No KPI data recorded yet'}
                </span>
              </div>
            )}
            <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 flex-shrink-0 transition-opacity duration-300 ${loading ? 'opacity-50' : 'opacity-100'}`}>
              {cards.map((card, i) => {
                const Icon = iconMapping[card.label] || iconMapping['Default'];
                return (
                  <div key={i} className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 hover:bg-white/15 transition-all group">
                    <div className="flex justify-between mb-4">
                      <div className="p-3 bg-[#38BDF8]/20 rounded-xl text-[#38BDF8] group-hover:scale-110 transition-transform duration-500">
                        <Icon size={20}/>
                      </div>
                      <div className={`flex items-center gap-1 text-[10px] font-black ${card.up ? 'text-[#38BDF8]' : 'text-[#F43F5E]'}`}>
                        {card.up ? <ArrowUpRight size={14} className="animate-bounce" /> : <ArrowDownRight size={14}/>} {card.trend}
                      </div>
                    </div>
                    <span className="text-[10px] text-[#E0F2FE]/60 uppercase tracking-widest mb-1 block font-bold">{card.label}</span>
                    <span className="text-4xl font-black font-mono tracking-tighter text-[#FFFFFF]">{card.val}</span>
                  </div>
                );
              })}
            </div>

            {/* DETAILED MATRIX TABLE - Minimum Blur */}
            <div className={`flex-1 min-h-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl overflow-hidden flex flex-col transition-opacity duration-300 ${loading ? 'opacity-50' : 'opacity-100'}`}>
              <div className="overflow-y-auto flex-1">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-20">
                    <tr className="bg-white/15 text-[10px] uppercase tracking-widest text-[#E0F2FE]/80">
                      <th className="p-5 font-black border-b border-white/20">Platform Source</th>
                      <th className="p-5 font-black border-b border-white/20">Impressions</th>
                      <th className="p-5 font-black border-b border-white/20">Conversions</th>
                      <th className="p-5 font-black border-b border-white/20">Spend</th>
                      <th className="p-5 font-black border-b border-white/20">Rev Attribution</th>
                      <th className="p-5 font-black border-b border-white/20 text-right">Efficiency</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs font-mono">
                    {!loading && matrixData.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-[#E0F2FE]/40 uppercase tracking-widest">
                          {error ? `NOT CONNECTED · ${error}` : '— NO DATA AVAILABLE —'}
                        </td>
                      </tr>
                    )}
                    {matrixData.map((row, i) => (
                      <tr key={i} className="border-t border-white/10 hover:bg-white/10 transition-colors group">
                        <td className="p-5 font-black text-[#FFFFFF] italic group-hover:text-[#38BDF8]">{row.source}</td>
                        <td className="p-5 text-[#E0F2FE]/70">{row.imp}</td>
                        <td className="p-5 text-[#E0F2FE]/70">{row.conv}</td>
                        <td className="p-5 text-[#E0F2FE]/70">{row.spend}</td>
                        <td className="p-5 text-[#38BDF8] font-bold">{row.rev}</td>
                        <td className="p-5 text-right font-black text-[#38BDF8] group-hover:animate-pulse">{row.eff}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Day 4.2: RANKED ROI ACTION CARDS */}
            {roiCards.length > 0 && (
              <div className="flex-shrink-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                <h3 className="text-[11px] font-black text-[#38BDF8] uppercase tracking-widest mb-4 flex items-center gap-2">
                  <Trophy size={14} /> Ranked ROI Action Cards
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
                  {roiCards.map((c) => (
                    <div key={c.campaign_id} className="bg-white/5 border border-white/10 rounded-xl p-4">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-[10px] font-black text-[#38BDF8]">#{c.rank}</span>
                        <span className="text-[9px] text-[#E0F2FE]/50 uppercase">{c.platform}</span>
                      </div>
                      <p className="text-xs font-bold text-white truncate mb-1">{c.name}</p>
                      <p className="text-[10px] text-[#38BDF8] font-mono mb-2">AED {Number(c.revenue).toLocaleString()}</p>
                      <p className="text-[9px] text-[#E0F2FE]/60 leading-tight">{c.recommended_action}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Day 4.2: FUNNEL PER CHANNEL */}
            {funnel.length > 0 && (
              <div className="flex-shrink-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                <h3 className="text-[11px] font-black text-[#38BDF8] uppercase tracking-widest mb-4 flex items-center gap-2">
                  <Filter size={14} /> Funnel Per Channel
                </h3>
                <div className="space-y-3">
                  {funnel.map((f) => (
                    <div key={f.channel} className="flex items-center gap-3">
                      <span className="text-[10px] w-28 truncate text-[#E0F2FE]/70 uppercase">{f.channel}</span>
                      <div className="flex-1 flex gap-1">
                        {Object.entries(f.stages).map(([stage, count]) => (
                          <div key={stage} className="flex-1 bg-[#38BDF8]/20 rounded text-center py-1" title={`${stage}: ${count}`}>
                            <span className="text-[9px] text-[#38BDF8] font-mono">{count}</span>
                          </div>
                        ))}
                      </div>
                      <span className="text-[10px] text-white font-black w-12 text-right">{f.total}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* FOOTER */}
            <div className="flex-shrink-0 text-center opacity-40 pb-2">
              <p className="text-[8px] font-mono tracking-[0.8em] uppercase italic text-[#FFFFFF]">
                Neural Performance Layer // Sync: 100%
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}