'use client';
import React, { useState } from 'react';
import { Cpu, Zap, Target, BrainCircuit, BarChart3, ChevronRight, Menu, Sparkles, AlertCircle, CheckCircle, RefreshCw } from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

const CHANNEL_COLORS: Record<string, string> = {
  Instagram:  '#E1306C', TikTok: '#69C9D0', LinkedIn: '#0A66C2',
  Facebook:   '#1877F2', Google:  '#4285F4', YouTube: '#FF0000',
  Twitter:    '#1D9BF0', Email:   '#F97316', Other: '#8B5CF6',
};

type StrategyData = {
  strategy_title?: string;
  executive_summary?: string;
  channels?: Array<{ channel: string; budget_percent: number; primary_goal: string; tactics: string[] }>;
  content_mix?: Record<string, number>;
  monthly_roadmap?: Array<{ month: number; focus: string; key_actions: string[]; kpi_target: string }>;
  budget_allocation?: Record<string, string>;
  kpi_targets?: Record<string, string>;
};

export default function StrategyEngine() {
  // Inputs
  const [brandName, setBrandName]     = useState('');
  const [industry, setIndustry]       = useState('');
  const [budget, setBudget]           = useState('');
  const [goals, setGoals]             = useState('');
  const [channels, setChannels]       = useState('Instagram, TikTok, LinkedIn');
  const [timeframe, setTimeframe]     = useState('90 days');

  // State
  const [loading, setLoading]         = useState(false);
  const [strategy, setStrategy]       = useState<StrategyData | null>(null);
  const [error, setError]             = useState<string | null>(null);
  const [activeMonth, setActiveMonth] = useState(0);

  const handleGenerate = async () => {
    if (!brandName || !goals) { setError('Fill in Brand Name and Goals at minimum.'); return; }
    setLoading(true); setError(null); setStrategy(null);
    try {
      const res = await fetch(`${BACKEND}/api/strategy/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand_name: brandName, industry, budget, goals, channels, timeframe }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || `Error ${res.status}`); }
      const data = await res.json();
      setStrategy(data.strategy || data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Teal-Tactical', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/34.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/45" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#2DD4BF]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-7 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <div className="flex items-center gap-2 mb-2">
                <BrainCircuit className="text-[#2DD4BF] w-4 h-4 animate-pulse" />
                <span className="text-[10px] uppercase tracking-[0.5em] text-[#2DD4BF]/70 font-bold">Neural OS Decision Layer</span>
              </div>
              <h1 className="text-5xl font-black tracking-tighter uppercase italic text-white">Strategy Engine</h1>
              <p className="text-[#2DD4BF]/60 font-mono text-[10px] mt-1 tracking-widest">openai/gpt-oss-120b via NVIDIA NIM</p>
            </div>

            {/* Input panel */}
            <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-7">
              <h3 className="text-[11px] font-black text-[#2DD4BF] uppercase tracking-widest mb-5">Configure Strategy Parameters</h3>
              <div className="grid grid-cols-3 gap-5">
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Brand Name *</p>
                  <input value={brandName} onChange={e => setBrandName(e.target.value)} placeholder="Your brand..."
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50" />
                </div>
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Industry</p>
                  <input value={industry} onChange={e => setIndustry(e.target.value)} placeholder="e.g. Luxury Fashion..."
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50" />
                </div>
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Monthly Budget</p>
                  <input value={budget} onChange={e => setBudget(e.target.value)} placeholder="e.g. 50,000 AED..."
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50" />
                </div>
                <div className="col-span-2">
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Goals *</p>
                  <input value={goals} onChange={e => setGoals(e.target.value)} placeholder="e.g. 200 new clients, 40% revenue growth, brand awareness in UAE..."
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50" />
                </div>
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Channels</p>
                  <input value={channels} onChange={e => setChannels(e.target.value)}
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white outline-none focus:border-[#2DD4BF]/50" />
                </div>
              </div>

              <div className="flex items-center gap-4 mt-5">
                <div className="flex gap-2">
                  {['30 days','60 days','90 days','6 months','12 months'].map(t => (
                    <button key={t} onClick={() => setTimeframe(t)}
                      className={`px-4 py-2 rounded-lg text-[10px] font-bold uppercase border transition-all ${
                        timeframe === t ? 'bg-[#2DD4BF]/20 border-[#2DD4BF]/50 text-[#2DD4BF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                      }`}>{t}</button>
                  ))}
                </div>
                <button onClick={handleGenerate} disabled={loading}
                  className="ml-auto px-8 py-3 bg-[#2DD4BF] text-black font-black uppercase tracking-widest text-sm rounded-xl hover:bg-[#14B8A6] active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-3 shadow-[0_0_30px_rgba(45,212,191,0.3)]">
                  {loading ? <><Sparkles size={16} className="animate-spin" /> Generating...</> : <><Zap size={16} /> Generate Strategy</>}
                </button>
                {strategy && (
                  <button onClick={() => { setStrategy(null); setError(null); }}
                    className="px-4 py-3 bg-white/8 border border-white/15 text-white/60 rounded-xl hover:text-white transition-colors">
                    <RefreshCw size={16} />
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                <AlertCircle size={14} className="text-red-400 shrink-0" />
                <p className="text-red-300 text-sm">{error}</p>
              </div>
            )}

            {/* Results */}
            {strategy && (
              <div className="space-y-6">
                {/* Summary header */}
                <div className="bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 rounded-2xl p-6">
                  <div className="flex items-center gap-3 mb-3">
                    <CheckCircle size={16} className="text-[#2DD4BF]" />
                    <h3 className="font-black text-[#2DD4BF] uppercase tracking-widest text-sm">{strategy.strategy_title || 'Strategy Generated'}</h3>
                  </div>
                  <p className="text-white/70 text-sm leading-relaxed">{strategy.executive_summary}</p>
                </div>

                {/* KPI Cards */}
                {strategy.kpi_targets && (
                  <div className="grid grid-cols-4 gap-4">
                    {[
                      { label: 'Reach Target',  icon: BarChart3, val: strategy.kpi_targets.reach },
                      { label: 'Engagement',    icon: Target,    val: strategy.kpi_targets.engagement_rate },
                      { label: 'Conversions',   icon: Zap,       val: strategy.kpi_targets.conversions },
                      { label: 'Revenue',       icon: Cpu,       val: strategy.kpi_targets.revenue_target },
                    ].map((m, i) => (
                      <div key={i} className="bg-white/8 border border-white/15 p-5 rounded-2xl hover:border-[#2DD4BF]/40 transition-all">
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-[9px] text-[#F0FDFA]/50 uppercase font-bold tracking-widest">{m.label}</span>
                          <m.icon size={12} className="text-[#2DD4BF]/60" />
                        </div>
                        <p className="text-lg font-black tracking-widest italic text-white">{m.val || '—'}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-12 gap-6">
                  {/* Channels */}
                  {Array.isArray(strategy.channels) && (
                    <div className="col-span-5 bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h3 className="text-[11px] font-black text-[#2DD4BF] uppercase tracking-widest mb-5">Channel Mix</h3>
                      <div className="space-y-4">
                        {strategy.channels.map((ch, i) => (
                          <div key={i}>
                            <div className="flex justify-between text-xs mb-1.5">
                              <span className="text-white font-bold">{ch.channel}</span>
                              <span className="text-[#2DD4BF] font-mono font-black">{ch.budget_percent}%</span>
                            </div>
                            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                              <div className="h-full rounded-full transition-all duration-1000"
                                style={{ width: `${ch.budget_percent}%`, backgroundColor: CHANNEL_COLORS[ch.channel] || '#2DD4BF' }} />
                            </div>
                            <p className="text-[9px] text-white/30 mt-1">{ch.primary_goal}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Monthly roadmap */}
                  {Array.isArray(strategy.monthly_roadmap) && (
                    <div className="col-span-7 bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h3 className="text-[11px] font-black text-[#2DD4BF] uppercase tracking-widest mb-5">Roadmap</h3>
                      <div className="flex gap-2 mb-4 flex-wrap">
                        {strategy.monthly_roadmap.map((m, i) => (
                          <button key={i} onClick={() => setActiveMonth(i)}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                              activeMonth === i ? 'bg-[#2DD4BF]/20 border-[#2DD4BF]/50 text-[#2DD4BF]' : 'bg-white/5 border-white/10 text-white/40 hover:text-white'
                            }`}>
                            Month {m.month}
                          </button>
                        ))}
                      </div>
                      {strategy.monthly_roadmap[activeMonth] && (
                        <div className="bg-white/5 border border-white/10 rounded-xl p-5">
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="font-black text-white text-sm">{strategy.monthly_roadmap[activeMonth].focus}</h4>
                            <span className="text-[10px] text-[#2DD4BF] font-mono bg-[#2DD4BF]/10 border border-[#2DD4BF]/20 px-2 py-0.5 rounded-full">
                              KPI: {strategy.monthly_roadmap[activeMonth].kpi_target}
                            </span>
                          </div>
                          <ul className="space-y-2">
                            {strategy.monthly_roadmap[activeMonth].key_actions?.map((a, i) => (
                              <li key={i} className="flex items-start gap-2 text-xs text-white/60">
                                <ChevronRight size={12} className="text-[#2DD4BF] mt-0.5 shrink-0" />
                                {a}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Default table when no strategy yet */}
            {!strategy && !loading && (
              <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl overflow-hidden">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-white/8 text-[10px] uppercase tracking-[0.3em] text-[#2DD4BF]/80">
                      <th className="p-5 font-black">Priority</th>
                      <th className="p-5 font-black">Strategy Vector</th>
                      <th className="p-5 font-black">Logic Path</th>
                      <th className="p-5 font-black text-right">Target</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs">
                    {[
                      { p: 'Critical', s: 'Micro-Targeting Refinement',  l: 'High bounce rate in Tier 2 cities indicates creative misalignment.', o: '+14% CTR' },
                      { p: 'High',     s: 'LTV Expansion',               l: 'Post-purchase sequence lacks automated upsell logic.',              o: '2.1x AOV' },
                      { p: 'Medium',   s: 'Brand Sentiment Shift',       l: 'Competitor X winning on sustainability keywords.',                   o: 'Sentiment Parity' },
                      { p: 'Optimal',  s: 'Neural Content Scaling',      l: 'High-performing assets under-leveraged in KSA markets.',            o: '+30% Reach' },
                    ].map((r, i) => (
                      <tr key={i} className="border-t border-white/8 hover:bg-[#2DD4BF]/5 transition-all group">
                        <td className="p-5"><div className={`w-2 h-2 rounded-full ${i === 0 ? 'bg-[#2DD4BF]' : 'bg-white/20'}`} /></td>
                        <td className="p-5"><span className="font-black text-white text-sm uppercase italic group-hover:text-[#2DD4BF] transition-colors">{r.s}</span></td>
                        <td className="p-5 text-[#F0FDFA]/60 italic leading-relaxed font-light">{r.l}</td>
                        <td className="p-5 text-right font-black text-[#2DD4BF] text-sm italic">{r.o}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="text-center py-4 text-white/30 text-xs font-mono">
                  Configure parameters above and click Generate Strategy to get live AI output
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
