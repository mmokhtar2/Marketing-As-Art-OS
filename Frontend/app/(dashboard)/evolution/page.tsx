'use client';

import React, { useState, useEffect } from 'react';
import { Milestone, ShieldCheck, Zap, History, ChevronRight, Menu, Sparkles, TrendingUp, AlertCircle, RefreshCw, Database, Gauge } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';

const BACKEND       = MAA_CONSTANTS.BACKEND_URL;
const SUPABASE_URL  = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

type Strategy = { id: string; brand_name: string; strategy_data: Record<string, unknown>; created_at: string };
type ScoreResult = { reward_score: string; comparison: string } | null;
type CorpusStats = {
  corpus_size: number;
  avg_quality_score: number | null;
  quality_trend: string;
  injected_examples_eligible: number;
  lora_progress: { current: number; target: number; percent: number };
} | null;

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

function ScoreBadge({ score }: { score: string }) {
  const val = parseFloat(score);
  const color = val > 0 ? 'text-emerald-400 border-emerald-400/40 bg-emerald-400/10'
    : val < 0 ? 'text-red-400 border-red-400/40 bg-red-400/10'
    : 'text-amber-400 border-amber-400/40 bg-amber-400/10';
  return (
    <span className={`text-xs font-black font-mono px-3 py-1 rounded-full border ${color}`}>
      {val > 0 ? '+' : ''}{score}
    </span>
  );
}

export default function BrandEvolution() {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [loading, setLoading]       = useState(true);
  const [scoring, setScoring]       = useState(false);
  const [score, setScore]           = useState<ScoreResult>(null);
  const [error, setError]           = useState<string | null>(null);
  const [expanded, setExpanded]     = useState<string | null>(null);
  const [corpus, setCorpus]         = useState<CorpusStats>(null);

  useEffect(() => { fetchStrategies(); }, []);
  useEffect(() => {
    fetchWithRetry(`${BACKEND}/api/evolution/corpus-stats`, {})
      .then(r => r.json()).then(setCorpus).catch(() => setCorpus(null));
  }, []);

  const fetchStrategies = async () => {
    setLoading(true);
    try {
      const res = await fetchWithRetry(
        `${SUPABASE_URL}/rest/v1/strategies?select=*&order=created_at.desc&limit=10`,
        { headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${SUPABASE_ANON}` } }
      );
      const data = await res.json();
      setStrategies(Array.isArray(data) ? data : []);
    } catch { setError('Failed to load strategy history'); }
    finally { setLoading(false); }
  };

  const scoreLatest = async () => {
    if (strategies.length < 2) { setError('Need at least 2 strategies to compare.'); return; }
    setScoring(true); setError(null); setScore(null);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/optimize/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_a: JSON.stringify(strategies[1].strategy_data),
          strategy_b: JSON.stringify(strategies[0].strategy_data),
        }),
      });
      const data = await res.json();
      setScore({ reward_score: data.reward_score || '0', comparison: `${strategies[1].brand_name} vs ${strategies[0].brand_name}` });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Scoring failed');
    } finally { setScoring(false); }
  };

  const equityScore = strategies.length > 0 ? Math.min(99, 60 + strategies.length * 8) : 0;
  const circumference = 2 * Math.PI * 70;
  const offset = circumference - (equityScore / 100) * circumference;

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Bio-Metric', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/13.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/35" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#84CC16]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic text-white">Brand Evolution</h1>
              <p className="text-[#84CC16] font-mono text-[10px] mt-2 tracking-[0.3em] uppercase">
                AI Learning & Strategy Progression — nemotron-70b-reward
              </p>
              <div className="flex items-center gap-4 bg-white/10 border border-white/20 px-4 py-2 rounded-full mt-4">
                <span className="text-[10px] font-bold text-[#ECFCCB]/60 uppercase">Strategies Logged:</span>
                <span className="text-xs font-black text-[#84CC16]">{strategies.length}</span>
                <button onClick={fetchStrategies} className="text-[#84CC16]/60 hover:text-[#84CC16] transition-colors">
                  <RefreshCw size={12} />
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                <AlertCircle size={14} className="text-red-400 shrink-0" />
                <p className="text-red-300 text-xs">{error}</p>
              </div>
            )}

            <div className="grid grid-cols-12 gap-6">

              {/* Equity Score */}
              <div className="col-span-12 lg:col-span-4 bg-white/8 backdrop-blur-md border border-white/20 rounded-2xl p-8 flex flex-col items-center justify-center relative overflow-hidden">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[#84CC16]/50 to-transparent" />
                <h3 className="text-[11px] font-black text-[#ECFCCB]/60 uppercase tracking-widest mb-6">Equity Growth Index</h3>
                <div className="relative w-44 h-44 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 160 160">
                    <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                    <circle cx="80" cy="80" r="70" fill="none" stroke="#84CC16" strokeWidth="6"
                      strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
                      style={{ transition: 'stroke-dashoffset 1.5s ease' }} />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-5xl font-black italic text-white">{equityScore}</span>
                    <span className="text-[10px] font-mono text-[#84CC16]">+{strategies.length * 8}% growth</span>
                  </div>
                </div>

                {/* Score button */}
                <button onClick={scoreLatest} disabled={scoring || strategies.length < 2}
                  className="mt-6 w-full py-3 bg-[#84CC16]/20 border border-[#84CC16]/40 text-[#84CC16] font-black uppercase text-[10px] tracking-widest rounded-xl hover:bg-[#84CC16]/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                  {scoring ? <><Sparkles size={13} className="animate-spin" /> Scoring...</> : <><TrendingUp size={13} /> Score Latest vs Previous</>}
                </button>

                {score && (
                  <div className="mt-4 w-full bg-white/5 border border-white/15 rounded-xl p-4 text-center">
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-2">Reward Score</p>
                    <ScoreBadge score={score.reward_score} />
                    <p className="text-[9px] text-white/30 font-mono mt-2">{score.comparison}</p>
                  </div>
                )}

                <p className="text-[10px] text-[#ECFCCB]/50 font-mono mt-4 text-center italic leading-relaxed">
                  {loading ? 'Loading strategy history...' : strategies.length === 0 ? 'No strategies generated yet. Run Strategy Engine first.' : '"Brand authority evolving with each AI iteration."'}
                </p>
              </div>

              {/* Timeline */}
              <div className="col-span-12 lg:col-span-8 bg-white/8 backdrop-blur-md border border-white/20 rounded-2xl p-8">
                <h3 className="text-[11px] font-black text-[#84CC16] uppercase tracking-widest mb-6 flex items-center gap-2">
                  <History size={14} /> Strategy Progression Timeline
                </h3>

                {loading ? (
                  <div className="flex items-center justify-center h-48">
                    <Sparkles size={24} className="text-[#84CC16] animate-spin" />
                  </div>
                ) : strategies.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 gap-3">
                    <Zap size={32} className="text-[#84CC16]/30" />
                    <p className="text-white/40 text-sm">No strategies yet — go to Strategy Engine and generate your first one.</p>
                  </div>
                ) : (
                  <div className="space-y-4 overflow-y-auto max-h-[400px] pr-2">
                    {strategies.map((s, i) => {
                      const data = s.strategy_data as Record<string, unknown>;
                      const isExpanded = expanded === s.id;
                      return (
                        <div key={s.id} onClick={() => setExpanded(isExpanded ? null : s.id)}
                          className={`flex items-start gap-6 p-5 rounded-xl border cursor-pointer transition-all ${
                            i === 0 ? 'border-[#84CC16]/40 bg-[#84CC16]/8' : 'border-white/15 bg-white/5 hover:bg-white/8'
                          }`}>
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                            i === 0 ? 'bg-[#84CC16]/20 text-[#84CC16] animate-pulse' : 'bg-white/10 text-white/40'
                          }`}>
                            {i === 0 ? <Zap size={18} /> : <ShieldCheck size={18} />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-center mb-1">
                              <h4 className="text-sm font-black uppercase text-white truncate">{s.brand_name}</h4>
                              <span className="text-[9px] font-mono text-[#ECFCCB]/40 shrink-0 ml-2">
                                {new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-xs text-[#ECFCCB]/60 leading-relaxed">
                              {String(data.executive_summary || data.strategy_title || 'Strategy generated')}
                            </p>
                            {isExpanded && Boolean(data.kpi_targets) && (
                              <div className="mt-3 grid grid-cols-3 gap-2">
                                {Object.entries(data.kpi_targets as Record<string, string>).slice(0, 3).map(([k, v]) => (
                                  <div key={k} className="bg-white/5 border border-white/10 rounded-lg p-2 text-center">
                                    <p className="text-[8px] text-white/30 uppercase tracking-widest">{k.replace(/_/g, ' ')}</p>
                                    <p className="text-[11px] font-black text-[#84CC16] mt-0.5">{String(v)}</p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <ChevronRight size={16} className={`text-[#ECFCCB]/30 self-center shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Day 4.2: Learning Corpus / LoRA progress */}
            {corpus && (
              <div className="bg-white/8 backdrop-blur-md border border-white/20 rounded-2xl p-8">
                <h3 className="text-[11px] font-black text-[#84CC16] uppercase tracking-widest mb-6 flex items-center gap-2">
                  <Database size={14} /> Learning Corpus
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-6">
                  <div>
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1">Corpus Size</p>
                    <p className="text-2xl font-black text-white">{corpus.corpus_size}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1">Avg Quality</p>
                    <p className="text-2xl font-black text-white">{corpus.avg_quality_score ?? '--'}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1">Trend</p>
                    <p className="text-sm font-black text-[#84CC16] uppercase mt-2">{corpus.quality_trend}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1">Few-Shot Eligible</p>
                    <p className="text-2xl font-black text-white">{corpus.injected_examples_eligible}</p>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[10px] font-mono text-[#ECFCCB]/60 mb-2">
                    <span className="flex items-center gap-1"><Gauge size={11} /> NeMo LoRA Fine-Tuning Progress</span>
                    <span>{corpus.lora_progress.current} / {corpus.lora_progress.target} ({corpus.lora_progress.percent}%)</span>
                  </div>
                  <div className="w-full h-3 bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-[#84CC16]/50 to-[#84CC16] transition-all duration-1000"
                      style={{ width: `${corpus.lora_progress.percent}%` }} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}