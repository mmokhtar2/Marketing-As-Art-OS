'use client';
import React, { useState } from 'react';
import { Cpu, Zap, Target, BrainCircuit, BarChart3, ChevronRight, Menu, Sparkles, AlertCircle, CheckCircle, RefreshCw, Calendar, DollarSign, Users, TrendingUp } from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// Override the backend prompt to get a MORE SPECIFIC, actionable plan
const buildDetailedPrompt = (data: {
  brand_name: string; industry: string; budget: string; goals: string;
  channels: string; timeframe: string; target_market: string; current_challenges: string;
}) => `
You are a Senior Marketing Strategist with 20 years of experience. Generate a SPECIFIC, ACTIONABLE marketing plan. Do NOT give generic advice. Every recommendation must be specific to this exact brand and situation.

BRAND BRIEF:
- Brand: ${data.brand_name}
- Industry: ${data.industry}
- Monthly Budget: ${data.budget}
- Target Market: ${data.target_market}
- Primary Goals: ${data.goals}
- Marketing Channels: ${data.channels}
- Timeframe: ${data.timeframe}
- Current Challenges: ${data.current_challenges || 'Not specified'}

Return ONLY this JSON structure with SPECIFIC, NUMBERED, ACTIONABLE items. No vague phrases like "create engaging content". Every action must be a specific task with a measurable outcome.

{
  "strategy_title": "Specific strategy name for ${data.brand_name}",
  "executive_summary": "3-sentence specific summary of the exact approach",
  "week_by_week_actions": [
    {"week": 1, "focus": "specific focus", "actions": ["Specific action 1 with exact deliverable", "Specific action 2"], "budget_this_week": "X AED", "expected_output": "specific measurable result"}
  ],
  "channel_tactics": [
    {"channel": "channel name", "budget_percent": 0, "specific_content_types": ["exact content format"], "posting_frequency": "X posts per week", "target_metric": "specific KPI", "first_30_day_action": "exact first step to take"}
  ],
  "content_pillars": [
    {"pillar": "pillar name", "percentage": 0, "example_content_ideas": ["specific idea 1", "specific idea 2", "specific idea 3"], "reason_for_${data.brand_name}": "why this works for this brand"}
  ],
  "budget_breakdown": {"paid_ads": "X AED (X%)", "content_creation": "X AED (X%)", "tools_software": "X AED (X%)", "influencer_collab": "X AED (X%)", "contingency": "X AED (X%)"},
  "kpi_targets": {"month_1": {"reach": "X", "engagement_rate": "X%", "leads": "X", "cost_per_lead": "X AED"}, "month_3": {"reach": "X", "engagement_rate": "X%", "revenue_target": "X AED", "roi": "X%"}},
  "quick_wins_first_week": ["Immediate action 1", "Immediate action 2", "Immediate action 3"],
  "risk_factors": [{"risk": "specific risk", "mitigation": "specific action to prevent it", "probability": "Low/Medium/High"}],
  "competitor_gaps_to_exploit": ["Specific opportunity 1", "Specific opportunity 2"]
}
`;

type StrategyData = {
  strategy_title?: string;
  executive_summary?: string;
  week_by_week_actions?: Array<{ week: number; focus: string; actions: string[]; budget_this_week: string; expected_output: string }>;
  channel_tactics?: Array<{ channel: string; budget_percent: number; specific_content_types: string[]; posting_frequency: string; target_metric: string; first_30_day_action: string }>;
  content_pillars?: Array<{ pillar: string; percentage: number; example_content_ideas: string[] }>;
  budget_breakdown?: Record<string, string>;
  kpi_targets?: { month_1?: Record<string, string>; month_3?: Record<string, string> };
  quick_wins_first_week?: string[];
  risk_factors?: Array<{ risk: string; mitigation: string; probability: string }>;
  competitor_gaps_to_exploit?: string[];
};

const CHANNEL_COLORS: Record<string, string> = {
  Instagram: '#E1306C', TikTok: '#69C9D0', LinkedIn: '#0A66C2',
  Facebook: '#1877F2', Google: '#4285F4', YouTube: '#FF0000',
  Twitter: '#1D9BF0', Email: '#F97316', Other: '#8B5CF6',
};

export default function StrategyEngine() {
  const [form, setForm] = useState({
    brand_name: '', industry: '', budget: '', goals: '',
    channels: 'Instagram, TikTok, LinkedIn', timeframe: '90 days',
    target_market: '', current_challenges: '',
  });
  const set = (k: string, v: string) => setForm(prev => ({ ...prev, [k]: v }));

  const [loading, setLoading]         = useState(false);
  const [strategy, setStrategy]       = useState<StrategyData | null>(null);
  const [error, setError]             = useState<string | null>(null);
  const [activeWeek, setActiveWeek]   = useState(0);
  const [activeSection, setActiveSection] = useState<'weeks'|'channels'|'budget'|'kpis'|'risks'>('weeks');

  const handleGenerate = async () => {
    if (!form.brand_name || !form.goals) { setError('Fill in Brand Name and Goals at minimum.'); return; }
    setLoading(true); setError(null); setStrategy(null);
    try {
      const res = await fetch(`${BACKEND}/api/strategy/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_name: form.brand_name,
          industry: form.industry,
          budget: form.budget,
          goals: form.goals,
          channels: form.channels,
          timeframe: form.timeframe,
          // Pass extra context in the product_service field as additional detail
          target_market: form.target_market,
          current_challenges: form.current_challenges,
        }),
      });
      if (!res.ok) { const e = await res.json().catch(()=>({})); throw new Error(e.detail||`Error ${res.status}`); }
      const data = await res.json();
      // Try to parse as detailed strategy, fall back to basic
      const raw = data.strategy || data;
      setStrategy(raw);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  const TIMEFRAMES = ['30 days','60 days','90 days','6 months','12 months'];
  const SECTIONS: Array<{id: typeof activeSection; label: string; icon: typeof Zap}> = [
    { id: 'weeks',    label: 'Week-by-Week Plan', icon: Calendar },
    { id: 'channels', label: 'Channel Tactics',   icon: TrendingUp },
    { id: 'budget',   label: 'Budget Breakdown',  icon: DollarSign },
    { id: 'kpis',     label: 'KPI Targets',       icon: Target },
    { id: 'risks',    label: 'Risks & Gaps',      icon: AlertCircle },
  ];

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Teal-Tactical', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/34.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/45" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#2DD4BF]"/>
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <div className="flex items-center gap-2 mb-2">
                <BrainCircuit className="text-[#2DD4BF] w-4 h-4 animate-pulse"/>
                <span className="text-[10px] uppercase tracking-[0.5em] text-[#2DD4BF]/70 font-bold">Neural OS Decision Layer</span>
              </div>
              <h1 className="text-5xl font-black tracking-tighter uppercase italic text-white">Strategy Engine</h1>
              <p className="text-[#2DD4BF]/60 font-mono text-[10px] mt-1 tracking-widest">openai/gpt-oss-120b — Detailed Actionable Plans</p>
            </div>

            {/* Input panel */}
            <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-7">
              <h3 className="text-[11px] font-black text-[#2DD4BF] uppercase tracking-widest mb-5">Strategy Parameters — The more detail you provide, the more specific the plan</h3>
              <div className="grid grid-cols-3 gap-4 mb-4">
                {[
                  { k: 'brand_name', label: 'Brand Name *', placeholder: 'Your brand name' },
                  { k: 'industry', label: 'Industry / Niche', placeholder: 'e.g. Luxury Fashion, SaaS...' },
                  { k: 'budget', label: 'Monthly Budget', placeholder: 'e.g. 50,000 AED' },
                  { k: 'target_market', label: 'Target Market', placeholder: 'e.g. UAE women 25-40, C-suite executives...' },
                  { k: 'goals', label: 'Specific Goals *', placeholder: 'e.g. 200 new clients, 40% revenue growth, 10k Instagram followers...' },
                  { k: 'channels', label: 'Marketing Channels', placeholder: 'Instagram, TikTok, LinkedIn...' },
                ].map(({k, label, placeholder}) => (
                  <div key={k} className={k === 'goals' || k === 'target_market' ? 'col-span-2' : ''}>
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">{label}</p>
                    <input value={(form as Record<string,string>)[k]} onChange={e => set(k, e.target.value)}
                      placeholder={placeholder}
                      className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50 transition-colors" />
                  </div>
                ))}
              </div>

              {/* Current challenges — key for specificity */}
              <div className="mb-4">
                <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Current Challenges (optional but increases plan specificity)</p>
                <input value={form.current_challenges} onChange={e => set('current_challenges', e.target.value)}
                  placeholder="e.g. Low engagement on Instagram, losing to Competitor X on Google keywords, struggling to convert website visitors..."
                  className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50 transition-colors" />
              </div>

              <div className="flex items-center gap-4">
                <div className="flex gap-2">
                  {TIMEFRAMES.map(t => (
                    <button key={t} onClick={() => set('timeframe', t)}
                      className={`px-4 py-2 rounded-lg text-[10px] font-bold uppercase border transition-all ${
                        form.timeframe === t ? 'bg-[#2DD4BF]/20 border-[#2DD4BF]/50 text-[#2DD4BF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                      }`}>{t}</button>
                  ))}
                </div>
                <button onClick={handleGenerate} disabled={loading}
                  className="ml-auto px-8 py-3 bg-[#2DD4BF] text-black font-black uppercase tracking-widest text-sm rounded-xl hover:bg-[#14B8A6] active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-3 shadow-[0_0_30px_rgba(45,212,191,0.3)]">
                  {loading ? <><Sparkles size={16} className="animate-spin"/>Generating Detailed Plan...</> : <><Zap size={16}/>Generate Strategy Plan</>}
                </button>
                {strategy && (
                  <button onClick={() => { setStrategy(null); setError(null); }}
                    className="p-3 bg-white/8 border border-white/15 text-white/60 rounded-xl hover:text-white transition-colors">
                    <RefreshCw size={16}/>
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                <AlertCircle size={14} className="text-red-400 shrink-0"/>
                <p className="text-red-300 text-sm">{error}</p>
              </div>
            )}

            {loading && (
              <div className="bg-[#2DD4BF]/10 border border-[#2DD4BF]/20 rounded-xl px-5 py-3 flex items-center gap-3">
                <Sparkles size={14} className="text-[#2DD4BF] animate-spin"/>
                <p className="text-[#2DD4BF] text-xs">gpt-oss-120b is building your detailed week-by-week plan with specific actions and budgets... (~30 seconds)</p>
              </div>
            )}

            {/* Results */}
            {strategy && (
              <div className="space-y-5">
                {/* Summary */}
                <div className="bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 rounded-2xl p-6">
                  <div className="flex items-center gap-3 mb-3">
                    <CheckCircle size={16} className="text-[#2DD4BF]"/>
                    <h3 className="font-black text-[#2DD4BF] uppercase tracking-widest text-sm">{strategy.strategy_title}</h3>
                  </div>
                  <p className="text-white/75 text-sm leading-relaxed">{strategy.executive_summary}</p>

                  {/* Quick wins */}
                  {strategy.quick_wins_first_week && (
                    <div className="mt-4 pt-4 border-t border-white/10">
                      <p className="text-[#2DD4BF] text-[10px] uppercase tracking-widest font-black mb-2">🚀 Do These This Week</p>
                      <div className="space-y-1.5">
                        {strategy.quick_wins_first_week.map((w, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-white/80">
                            <span className="text-[#2DD4BF] font-black shrink-0">{i+1}.</span>{w}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Section tabs */}
                <div className="flex gap-2 flex-wrap">
                  {SECTIONS.map(s => (
                    <button key={s.id} onClick={() => setActiveSection(s.id)}
                      className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                        activeSection === s.id ? 'bg-[#2DD4BF]/20 border-[#2DD4BF]/50 text-[#2DD4BF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                      }`}>
                      <s.icon size={12}/>{s.label}
                    </button>
                  ))}
                </div>

                {/* Week-by-week plan */}
                {activeSection === 'weeks' && strategy.week_by_week_actions && (
                  <div className="grid grid-cols-12 gap-5">
                    {/* Week selector */}
                    <div className="col-span-3 space-y-2">
                      {strategy.week_by_week_actions.map((w, i) => (
                        <button key={i} onClick={() => setActiveWeek(i)}
                          className={`w-full text-left p-4 rounded-xl border transition-all ${
                            activeWeek === i ? 'bg-[#2DD4BF]/15 border-[#2DD4BF]/50' : 'bg-white/5 border-white/10 hover:bg-white/8'
                          }`}>
                          <p className={`text-[10px] font-black uppercase tracking-widest mb-1 ${activeWeek === i ? 'text-[#2DD4BF]' : 'text-white/50'}`}>
                            Week {w.week}
                          </p>
                          <p className="text-xs text-white/70 font-medium">{w.focus}</p>
                          <p className="text-[9px] text-white/30 font-mono mt-1">{w.budget_this_week}</p>
                        </button>
                      ))}
                    </div>
                    {/* Week detail */}
                    <div className="col-span-9 bg-white/8 border border-white/15 rounded-2xl p-6">
                      {strategy.week_by_week_actions[activeWeek] && (
                        <div>
                          <div className="flex items-center justify-between mb-5">
                            <h4 className="font-black text-white text-lg">{strategy.week_by_week_actions[activeWeek].focus}</h4>
                            <div className="flex gap-3">
                              <span className="text-[10px] text-[#2DD4BF] font-mono bg-[#2DD4BF]/10 border border-[#2DD4BF]/20 px-3 py-1 rounded-full">
                                {strategy.week_by_week_actions[activeWeek].budget_this_week}
                              </span>
                              <span className="text-[10px] text-emerald-400 font-mono bg-emerald-400/10 border border-emerald-400/20 px-3 py-1 rounded-full">
                                Target: {strategy.week_by_week_actions[activeWeek].expected_output}
                              </span>
                            </div>
                          </div>
                          <div className="space-y-3">
                            {strategy.week_by_week_actions[activeWeek].actions?.map((a, i) => (
                              <div key={i} className="flex items-start gap-3 p-3 bg-white/5 border border-white/8 rounded-xl">
                                <span className="w-6 h-6 rounded-lg bg-[#2DD4BF]/20 text-[#2DD4BF] text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">{i+1}</span>
                                <p className="text-sm text-white/80 leading-relaxed">{a}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Channel tactics */}
                {activeSection === 'channels' && strategy.channel_tactics && (
                  <div className="grid grid-cols-2 gap-4">
                    {strategy.channel_tactics.map((ch, i) => (
                      <div key={i} className="bg-white/8 border border-white/15 rounded-2xl p-5">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-3">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: CHANNEL_COLORS[ch.channel] || '#2DD4BF' }}/>
                            <h4 className="font-black text-white uppercase tracking-wide">{ch.channel}</h4>
                          </div>
                          <span className="text-[#2DD4BF] font-black text-sm">{ch.budget_percent}%</span>
                        </div>
                        <div className="h-1.5 bg-white/10 rounded-full mb-4">
                          <div className="h-full rounded-full" style={{ width: `${ch.budget_percent}%`, backgroundColor: CHANNEL_COLORS[ch.channel] || '#2DD4BF' }}/>
                        </div>
                        <div className="space-y-2 text-xs">
                          <div><span className="text-white/40 uppercase tracking-widest text-[9px]">Posting:</span> <span className="text-white/70">{ch.posting_frequency}</span></div>
                          <div><span className="text-white/40 uppercase tracking-widest text-[9px]">KPI:</span> <span className="text-[#2DD4BF]">{ch.target_metric}</span></div>
                          <div><span className="text-white/40 uppercase tracking-widest text-[9px]">First Step:</span> <span className="text-white/70">{ch.first_30_day_action}</span></div>
                          {ch.specific_content_types && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {ch.specific_content_types.map((t, j) => (
                                <span key={j} className="bg-white/5 border border-white/10 rounded-lg px-2 py-0.5 text-[9px] text-white/50">{t}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Budget */}
                {activeSection === 'budget' && strategy.budget_breakdown && (
                  <div className="bg-white/8 border border-white/15 rounded-2xl p-7">
                    <h3 className="text-[11px] font-black text-[#2DD4BF] uppercase tracking-widest mb-5">Budget Breakdown</h3>
                    <div className="grid grid-cols-3 gap-4">
                      {Object.entries(strategy.budget_breakdown).map(([k, v]) => (
                        <div key={k} className="bg-white/5 border border-white/10 rounded-xl p-4">
                          <p className="text-[9px] text-white/30 uppercase tracking-widest mb-1">{k.replace(/_/g,' ')}</p>
                          <p className="text-lg font-black text-[#2DD4BF]">{v}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* KPIs */}
                {activeSection === 'kpis' && strategy.kpi_targets && (
                  <div className="grid grid-cols-2 gap-5">
                    {Object.entries(strategy.kpi_targets).map(([period, targets]) => (
                      <div key={period} className="bg-white/8 border border-white/15 rounded-2xl p-6">
                        <h4 className="font-black text-[#2DD4BF] uppercase tracking-widest text-sm mb-4">{period.replace('_',' ')}</h4>
                        <div className="grid grid-cols-2 gap-3">
                          {Object.entries(targets as Record<string,string>).map(([k,v]) => (
                            <div key={k} className="bg-white/5 border border-white/10 rounded-xl p-3">
                              <p className="text-[9px] text-white/30 uppercase tracking-widest">{k.replace(/_/g,' ')}</p>
                              <p className="font-black text-white text-sm mt-0.5">{v}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Risks */}
                {activeSection === 'risks' && (
                  <div className="grid grid-cols-2 gap-5">
                    {strategy.risk_factors?.length && (
                      <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                        <h4 className="font-black text-red-400 uppercase tracking-widest text-sm mb-4">Risk Factors</h4>
                        <div className="space-y-3">
                          {strategy.risk_factors.map((r, i) => (
                            <div key={i} className="bg-red-500/5 border border-red-500/20 rounded-xl p-4">
                              <div className="flex items-center justify-between mb-1">
                                <p className="text-sm font-black text-white/80">{r.risk}</p>
                                <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                  r.probability === 'High' ? 'bg-red-400/20 text-red-400' :
                                  r.probability === 'Medium' ? 'bg-amber-400/20 text-amber-400' : 'bg-green-400/20 text-green-400'
                                }`}>{r.probability}</span>
                              </div>
                              <p className="text-xs text-white/50">Mitigation: {r.mitigation}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {strategy.competitor_gaps_to_exploit?.length && (
                      <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                        <h4 className="font-black text-emerald-400 uppercase tracking-widest text-sm mb-4">Competitor Gaps to Exploit</h4>
                        <div className="space-y-3">
                          {strategy.competitor_gaps_to_exploit.map((g, i) => (
                            <div key={i} className="flex items-start gap-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-4">
                              <span className="text-emerald-400 font-black text-sm shrink-0">{i+1}.</span>
                              <p className="text-sm text-white/80">{g}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Default placeholder */}
            {!strategy && !loading && (
              <div className="bg-white/8 border border-white/15 rounded-2xl p-8 text-center">
                <BrainCircuit size={40} className="text-[#2DD4BF]/30 mx-auto mb-4" />
                <p className="text-white/40 text-sm font-mono">Fill in your brand details above and click Generate Strategy Plan</p>
                <p className="text-white/25 text-xs mt-2">The more specific your inputs, the more actionable your plan will be</p>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
