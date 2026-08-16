'use client';

/**
 * Growth Forecast — Day 4.2.
 * Two things added this sprint:
 *  1. Scenario sliders wired to POST /api/forecast/scenario (deterministic,
 *     instant — real AI calls are too slow for live slider drag). Fixes a
 *     real contract bug: this page has called /api/forecast/predict since
 *     Day 2 but its response shape ({predictions:[...]}) never matched what
 *     setProjections() expected ({projections:[{year,val,rev}]}), so the
 *     chart has only ever shown hardcoded placeholder bars.
 *  2. A vs-actuals accuracy trend strip from GET /api/forecast/accuracy-trend.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BarChart3, TrendingUp, BrainCircuit, Calendar, DollarSign, Activity, Menu, SlidersHorizontal } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';

interface ForecastProjection {
  year: string;
  val: number;
  rev: string;
}

interface DynamicVariable {
  name: string;
  status: string;
}

interface ForecastResponse {
  projections: ForecastProjection[];
  confidenceScore: number;
  variables: DynamicVariable[];
}

interface AccuracyPoint {
  accuracy: number;
  sample_size: number;
  created_at: string;
}

const BACKEND_URL = MAA_CONSTANTS.BACKEND_URL;

async function fetchWithRetry(url: string, options: RequestInit, retries = 3, delay = 1000): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      return res;
    } catch (e) {
      if (i === retries - 1) throw e;
      await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
    }
  }
  throw new Error('Max retries reached');
}

export default function GrowthForecast() {
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [projections, setProjections] = useState<ForecastProjection[]>([
    { year: '2024 (Actual)', val: 40, rev: '$480K' },
    { year: '2025 (Pred)', val: 65, rev: '$1.2M' },
    { year: '2026 (Pred)', val: 85, rev: '$2.8M' },
    { year: '2027 (Pred)', val: 100, rev: '$5.4M' }
  ]);
  const [confidence, setConfidence] = useState<number>(94);
  const [variables, setVariables] = useState<DynamicVariable[]>([
    { name: 'Ad Spend Velocity', status: 'Tracked' },
    { name: 'Market Sentiment', status: 'Tracked' },
    { name: 'Seasonal Volatility', status: 'Tracked' }
  ]);

  // Day 4.2: scenario sliders
  const [budgetMultiplier, setBudgetMultiplier] = useState(1.0);
  const [aggressiveness, setAggressiveness] = useState(0.5);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Day 4.2: vs-actuals accuracy trend
  const [accuracyTrend, setAccuracyTrend] = useState<AccuracyPoint[]>([]);

  // Truthfulness tracking: are we showing placeholder bars or real forecast data?
  const [isUsingPlaceholders, setIsUsingPlaceholders] = useState<boolean>(true);

  const loadScenario = useCallback(async (budget: number, aggr: number) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/forecast/scenario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ budget_multiplier: budget, growth_aggressiveness: aggr }),
      });
      if (!res.ok) return;
      const data: ForecastResponse = await res.json();
      if (data.projections?.length) {
        setProjections(data.projections);
        setIsUsingPlaceholders(false); // Mark: real data loaded from backend
      }
      if (data.confidenceScore) setConfidence(data.confidenceScore);
      if (data.variables?.length) setVariables(data.variables);
    } catch {
      // scenario sliders are best-effort live UX; ignore transient errors
      setIsUsingPlaceholders(true); // Ensure flag is set on error
    }
  }, []);

  const onSliderChange = (budget: number, aggr: number) => {
    setBudgetMultiplier(budget);
    setAggressiveness(aggr);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => loadScenario(budget, aggr), 120);
  };

  const loadForecastData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchWithRetry(`${BACKEND_URL}/api/forecast/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await response.json();
      // predict_intelligence() returns {predictions:[...]}, not the chart
      // shape -- surface it as opportunities/threats context instead of
      // silently discarding it (Day 4.2 fix).
      if (Array.isArray(data.opportunities) || Array.isArray(data.threats)) {
        setAiContext({ opportunities: data.opportunities || [], threats: data.threats || [] });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to recalibrate engine');
    } finally {
      setLoading(false);
    }
  }, []);

  const [aiContext, setAiContext] = useState<{ opportunities: string[]; threats: string[] } | null>(null);

  useEffect(() => {
    loadScenario(1.0, 0.5);
    loadForecastData();
    fetch(`${BACKEND_URL}/api/forecast/accuracy-trend`)
      .then((r) => (r.ok ? r.json() : { trend: [] }))
      .then((d) => setAccuracyTrend(d.trend || []))
      .catch(() => setAccuracyTrend([]));
  }, [loadForecastData, loadScenario]);

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Wealth-Flow', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/9.jpg')",
          backgroundSize: 'cover',
        }}
      />

      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#10B981]" />
        </div>
      </div>

      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-8 px-8 pt-20 pb-8">

            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-center text-[#F8FAFC] flex items-center gap-4">
                <BrainCircuit className="text-[#10B981]" size={36}/> Growth Forecast
              </h1>
              <div className="flex gap-4 mt-4">
                <button
                  onClick={loadForecastData}
                  disabled={loading}
                  className={`px-6 py-2 bg-[#10B981] text-[#064E3B] font-black text-[10px] rounded-full uppercase italic hover:scale-105 transition-transform shadow-lg ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {loading ? 'Recalibrating...' : 'Recalibrate Engine (AI)'}
                </button>
              </div>
              {error && <p className="text-red-400 text-xs mt-2 font-mono">{error}</p>}
            </div>

            <div className="grid grid-cols-12 gap-6">
              {isUsingPlaceholders && (
                <div className="col-span-12 p-4 border border-amber-500/30 bg-amber-500/10 rounded-lg">
                  <p className="text-amber-400 font-mono text-sm leading-relaxed">
                    📊 LOCAL SIMULATION · These projections are placeholder estimates based on historical patterns.
                    Adjust the sliders below or connect to the forecast backend to see live model predictions.
                  </p>
                </div>
              )}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8">
                <h3 className="text-[11px] font-black text-[#D1FAE5]/60 uppercase tracking-[0.2em] mb-10 flex items-center gap-2">
                  <DollarSign size={14} className="text-[#10B981]"/> Projected Revenue Curve
                </h3>
                <div className="h-[300px] w-full flex items-end justify-between gap-4 relative">
                  <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:100%_40px]" />
                  {projections.map((bar, i) => (
                    <div key={i} className="flex-1 flex flex-col items-center group relative z-10">
                      <div className="text-[10px] font-mono text-[#10B981] mb-2 opacity-0 group-hover:opacity-100 transition-opacity">{bar.rev}</div>
                      <div
                        className="w-full bg-gradient-to-t from-[#10B981]/20 to-[#10B981]/60 border-t border-[#10B981]/50 rounded-t-lg transition-all duration-300"
                        style={{ height: `${bar.val * 2.5}px` }}
                      />
                      <div className="text-[10px] font-mono text-[#D1FAE5]/50 mt-4 uppercase tracking-widest">{bar.year}</div>
                    </div>
                  ))}
                </div>

                {/* Day 4.2: scenario sliders */}
                <div className="mt-10 pt-6 border-t border-white/10 space-y-6">
                  <h4 className="text-[10px] font-black text-[#D1FAE5]/60 uppercase tracking-[0.2em] flex items-center gap-2">
                    <SlidersHorizontal size={12} className="text-[#10B981]" /> Scenario Sliders
                  </h4>
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-[#D1FAE5]/70 mb-1">
                      <span>Ad Spend Velocity</span><span>{budgetMultiplier.toFixed(1)}x</span>
                    </div>
                    <input
                      type="range" min={0.5} max={3} step={0.1} value={budgetMultiplier}
                      onChange={(e) => onSliderChange(parseFloat(e.target.value), aggressiveness)}
                      className="w-full accent-[#10B981]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-mono text-[#D1FAE5]/70 mb-1">
                      <span>Growth Aggressiveness</span><span>{Math.round(aggressiveness * 100)}%</span>
                    </div>
                    <input
                      type="range" min={0} max={1} step={0.05} value={aggressiveness}
                      onChange={(e) => onSliderChange(budgetMultiplier, parseFloat(e.target.value))}
                      className="w-full accent-[#10B981]"
                    />
                  </div>
                </div>

                {/* Day 4.2: vs-actuals accuracy trend */}
                {accuracyTrend.length > 0 && (
                  <div className="mt-8 pt-6 border-t border-white/10">
                    <h4 className="text-[10px] font-black text-[#D1FAE5]/60 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                      <TrendingUp size={12} className="text-[#10B981]" /> Forecast Accuracy vs. Actuals
                    </h4>
                    <div className="h-16 flex items-end gap-1">
                      {accuracyTrend.map((p, i) => (
                        <div key={i} className="flex-1 bg-[#10B981]/40 rounded-t" style={{ height: `${Math.max(p.accuracy, 4)}%` }} title={`${p.accuracy}% (n=${p.sample_size})`} />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="col-span-12 lg:col-span-4 space-y-6">
                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                  <h3 className="text-[11px] font-black text-[#10B981] uppercase tracking-widest mb-4">
                    {isUsingPlaceholders ? 'Sample Confidence' : 'AI Confidence Score'}
                  </h3>
                  <div className="text-5xl font-black italic text-[#F8FAFC] mb-2">
                    {confidence}<span className="text-2xl text-[#D1FAE5]/40">%</span>
                  </div>
                  <p className="text-[10px] text-[#D1FAE5]/60 font-mono leading-relaxed">
                    {isUsingPlaceholders
                      ? 'Placeholder estimate · adjust sliders to recalibrate'
                      : 'Recalculated live from the scenario sliders above.'
                    }
                  </p>
                </div>

                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                  <h3 className="text-[11px] font-black text-[#D1FAE5]/60 uppercase tracking-widest mb-4">Dynamic Variables</h3>
                  <div className="space-y-4">
                    {variables.map((v, i) => (
                      <div key={i} className="flex justify-between items-center">
                        <span className="text-xs text-[#D1FAE5]/80">{v.name}</span>
                        <span className="text-[10px] font-mono text-[#10B981] uppercase">{v.status}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {aiContext && (
                  <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
                    <h3 className="text-[11px] font-black text-[#D1FAE5]/60 uppercase tracking-widest mb-4">AI Analysis</h3>
                    {aiContext.opportunities.slice(0, 3).map((o, i) => (
                      <p key={i} className="text-[10px] text-[#D1FAE5]/70 mb-1">+ {o}</p>
                    ))}
                    {aiContext.threats.slice(0, 2).map((t, i) => (
                      <p key={i} className="text-[10px] text-red-300/70 mb-1">- {t}</p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
