'use client';

import { friendlyMessage } from '@/lib/friendlyError';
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
 *
 * UI migration note: the design handoff marks this whole screen
 * "MODEL · NOT CONNECTED". That is NOT applied as a blanket chip here,
 * because /api/forecast/scenario is a real endpoint that returns real
 * projections. Disclosure is instead driven by `isUsingPlaceholders`, which
 * already tracks precisely which values have no backend source.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { TrendingUp, DollarSign, SlidersHorizontal } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import {
  ScreenHeader,
  MaaCard,
  MaaButton,
  FigureNote,
} from '@/components/maa';
import { authedFetch, getAuthHeaders } from '@/lib/api/authedFetch';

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
      const res = await authedFetch(`${BACKEND_URL}/api/forecast/scenario`, {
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

  /* HOOK ORDER FIX: this state was declared BELOW the effect that sets it.
     It happened to work because effects run after the component body is
     evaluated, but the linter is right that it is a temporal-dead-zone
     accident rather than a design. Declared before its first use. */
  const [aiContext, setAiContext] = useState<{ opportunities: string[]; threats: string[] } | null>(null);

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
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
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
      setError(friendlyMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);


  useEffect(() => {
    loadScenario(1.0, 0.5);
    loadForecastData();
    authedFetch(`${BACKEND_URL}/api/forecast/accuracy-trend`)
      .then((r) => (r.ok ? r.json() : { trend: [] }))
      .then((d) => setAccuracyTrend(d.trend || []))
      .catch(() => setAccuracyTrend([]));
  }, [loadForecastData, loadScenario]);

  const maxBar = Math.max(...projections.map(p => p.val), 1);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="ANALYTICS SYSTEM"
          route="/forecast"
          title="Growth Forecast"
          status={
            loading
              ? { text: 'RECALIBRATING', tone: 'warning' }
              : isUsingPlaceholders
                ? { text: 'SCENARIO NOT LOADED', tone: 'warning' }
                : { text: 'SCENARIO LIVE', tone: 'success' }
          }
        />

        <div className="flex flex-wrap items-center gap-3">
          <MaaButton onClick={loadForecastData} disabled={loading}>
            {loading ? 'Recalibrating…' : 'Recalibrate engine (AI)'}
          </MaaButton>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
            Sliders post live to /api/forecast/scenario
          </p>
        </div>

        {error ? (
          <p role="alert" className="font-mono text-[11px] text-maa-warning">
            {error}
          </p>
        ) : null}

        {/* Only the values that genuinely have no source get chipped. */}
        {isUsingPlaceholders && (
          <MaaCard highlighted className="flex flex-col gap-2.5">
            <FigureNote kind="local-simulation" className="self-start" />
            <p className="text-[12px] leading-relaxed text-maa-72">
              The scenario endpoint has not returned projections in this session, so the
              curve and confidence figure below are placeholder estimates, not model
              output. Move a slider to request a live scenario.
            </p>
          </MaaCard>
        )}

        <div className="grid grid-cols-12 gap-3.5">
          {/* ── Projected revenue curve + sliders ── */}
          <div className="col-span-12 lg:col-span-8">
            <MaaCard className="flex flex-col gap-8">
              <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                <DollarSign size={13} aria-hidden="true" /> Projected revenue curve
              </p>

              <ul className="flex h-[280px] w-full items-end justify-between gap-4">
                {projections.map((bar, i) => (
                  <li key={i} className="group relative flex flex-1 flex-col items-center">
                    <span className="mb-2 font-mono text-[10px] text-maa-accent-label opacity-0 transition-opacity group-hover:opacity-100">
                      {bar.rev}
                    </span>
                    <div
                      className="w-full rounded-t-[6px] border-t border-maa-accent bg-[linear-gradient(to_top,rgba(232,176,75,0.10),rgba(232,176,75,0.38))] transition-all duration-300"
                      style={{ height: `${(bar.val / maxBar) * 200}px` }}
                    />
                    <span className="mt-4 text-center font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                      {bar.year}
                    </span>
                    <span className="sr-only">{bar.rev}</span>
                  </li>
                ))}
              </ul>

              {/* Day 4.2: scenario sliders — real labelled range inputs */}
              <div className="flex flex-col gap-6 border-t border-maa pt-6">
                <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  <SlidersHorizontal size={12} aria-hidden="true" /> Scenario simulator
                </p>

                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <label
                      htmlFor="forecast-budget-multiplier"
                      className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
                    >
                      Ad spend velocity
                    </label>
                    <span className="font-mono text-[11px] text-maa-accent-label">
                      {budgetMultiplier.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    id="forecast-budget-multiplier"
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.1}
                    value={budgetMultiplier}
                    onChange={(e) => onSliderChange(parseFloat(e.target.value), aggressiveness)}
                    className="maa-focus w-full accent-[var(--maa-accent)]"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <label
                      htmlFor="forecast-aggressiveness"
                      className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
                    >
                      Growth aggressiveness
                    </label>
                    <span className="font-mono text-[11px] text-maa-accent-label">
                      {Math.round(aggressiveness * 100)}%
                    </span>
                  </div>
                  <input
                    id="forecast-aggressiveness"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={aggressiveness}
                    onChange={(e) => onSliderChange(budgetMultiplier, parseFloat(e.target.value))}
                    className="maa-focus w-full accent-[var(--maa-accent)]"
                  />
                </div>
              </div>

              {/* Day 4.2: vs-actuals accuracy trend */}
              {accuracyTrend.length > 0 && (
                <div className="flex flex-col gap-4 border-t border-maa pt-6">
                  <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                    <TrendingUp size={12} aria-hidden="true" /> Forecast accuracy vs. actuals
                  </p>
                  <ul className="flex h-16 items-end gap-1">
                    {accuracyTrend.map((p, i) => (
                      <li
                        key={i}
                        className="flex-1 rounded-t-[3px] bg-[rgba(232,176,75,0.42)]"
                        style={{ height: `${Math.max(p.accuracy, 4)}%` }}
                        title={`${p.accuracy}% (n=${p.sample_size})`}
                      >
                        <span className="sr-only">{`${p.accuracy}% accuracy, sample size ${p.sample_size}`}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </MaaCard>
          </div>

          {/* ── Side rail ── */}
          <div className="col-span-12 flex flex-col gap-3.5 lg:col-span-4">
            <MaaCard className="flex flex-col gap-2.5">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                {isUsingPlaceholders ? 'Sample confidence' : 'AI confidence score'}
              </p>
              <p className="font-sora text-[40px] font-light leading-none text-white">
                {confidence}
                <span className="text-[20px] text-maa-45">%</span>
              </p>
              <p className="text-[11px] leading-relaxed text-maa-55">
                {isUsingPlaceholders
                  ? 'Placeholder estimate · adjust sliders to recalibrate'
                  : 'Recalculated live from the scenario sliders above.'}
              </p>
              {isUsingPlaceholders ? (
                <FigureNote kind="local-simulation" className="self-start" />
              ) : null}
            </MaaCard>

            <MaaCard className="flex flex-col gap-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Dynamic variables
              </p>
              <ul className="flex flex-col gap-3.5">
                {variables.map((v, i) => (
                  <li key={i} className="flex items-center justify-between gap-3">
                    <span className="text-[13px] text-maa-72">{v.name}</span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                      {v.status}
                    </span>
                  </li>
                ))}
              </ul>
              {isUsingPlaceholders ? (
                <FigureNote kind="local-simulation" className="self-start" />
              ) : null}
            </MaaCard>

            {aiContext && (
              <MaaCard className="flex flex-col gap-3">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  AI analysis
                </p>
                <ul className="flex flex-col gap-1.5">
                  {aiContext.opportunities.slice(0, 3).map((o, i) => (
                    <li key={`o-${i}`} className="text-[12px] leading-relaxed text-maa-72">
                      <span className="text-maa-success">+</span> {o}
                    </li>
                  ))}
                  {aiContext.threats.slice(0, 2).map((t, i) => (
                    <li key={`t-${i}`} className="text-[12px] leading-relaxed text-maa-62">
                      <span className="text-maa-warning">−</span> {t}
                    </li>
                  ))}
                </ul>
              </MaaCard>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
