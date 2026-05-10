'use client';
import React, { useState, useCallback } from 'react';
import {
  Cpu, Zap, Target, BrainCircuit, BarChart3, ChevronRight, Menu,
  Sparkles, AlertCircle, CheckCircle, RefreshCw, Calendar, DollarSign,
  Users, TrendingUp, Database, ArrowRight, Shield, Star, FileDown,
} from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ─── Type Definitions ─────────────────────────────────────────────────────────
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

type StrategyScore = {
  overall_score: number;
  grade: string;
  dimensions: Array<{ label: string; score: number }>;
  recommendations: string[];
  confidence: number;
};

type CompetitorInsight = {
  gap: string;
  tactic: string;
  priority: 'High' | 'Medium' | 'Low';
};

// ─── Constants ────────────────────────────────────────────────────────────────
const CHANNEL_COLORS: Record<string, string> = {
  Instagram: '#E1306C', TikTok: '#69C9D0', LinkedIn: '#0A66C2',
  Facebook: '#1877F2', Google: '#4285F4', YouTube: '#FF0000',
  Twitter: '#1D9BF0', Email: '#F97316', Other: '#8B5CF6',
};

// ─── Fetch helper ─────────────────────────────────────────────────────────────
async function apiFetch<T>(endpoint: string, payload: object, retries = 2): Promise<T> {
  let lastErr: Error = new Error('Unknown error');
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BACKEND}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as { detail?: string }).detail ?? `Error ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// ─── PDF Export ──────────────────────────────────────────────────────────────
function exportStrategyPDF(strategy: StrategyData, brandName: string, score: StrategyScore | null) {
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  const riskColor = (p: string) =>
    p === 'High' ? '#dc2626' : p === 'Medium' ? '#d97706' : '#16a34a';

  const weeksHTML = (strategy.week_by_week_actions ?? []).map(w => `
    <div class="week-block">
      <div class="week-header">
        <span class="week-label">Week ${w.week}</span>
        <span class="week-focus">${w.focus}</span>
        <span class="week-budget">${w.budget_this_week}</span>
      </div>
      <ul class="action-list">
        ${(w.actions ?? []).map(a => `<li>${a}</li>`).join('')}
      </ul>
      <div class="expected">Expected: ${w.expected_output}</div>
    </div>
  `).join('');

  const channelsHTML = (strategy.channel_tactics ?? []).map(ch => `
    <div class="channel-block">
      <div class="channel-name">${ch.channel} — ${ch.budget_percent}% of budget</div>
      <div class="channel-detail"><strong>Frequency:</strong> ${ch.posting_frequency}</div>
      <div class="channel-detail"><strong>KPI:</strong> ${ch.target_metric}</div>
      <div class="channel-detail"><strong>First Step:</strong> ${ch.first_30_day_action}</div>
      <div class="channel-detail"><strong>Content Types:</strong> ${(ch.specific_content_types ?? []).join(', ')}</div>
    </div>
  `).join('');

  const budgetHTML = Object.entries(strategy.budget_breakdown ?? {}).map(([k, v]) => `
    <tr><td>${k.replace(/_/g, ' ')}</td><td>${v}</td></tr>
  `).join('');

  const kpisHTML = Object.entries(strategy.kpi_targets ?? {}).map(([period, targets]) => `
    <div class="kpi-period">
      <div class="kpi-period-label">${period.replace('_', ' ').toUpperCase()}</div>
      ${Object.entries(targets as Record<string, string>).map(([k, v]) =>
        `<div class="kpi-item"><span>${k.replace(/_/g, ' ')}</span><strong>${v}</strong></div>`
      ).join('')}
    </div>
  `).join('');

  const risksHTML = (strategy.risk_factors ?? []).map(r => `
    <div class="risk-item">
      <div class="risk-header">
        <span>${r.risk}</span>
        <span class="risk-badge" style="background:${riskColor(r.probability)}20;color:${riskColor(r.probability)};border:1px solid ${riskColor(r.probability)}40">${r.probability}</span>
      </div>
      <div class="risk-mitigation">Mitigation: ${r.mitigation}</div>
    </div>
  `).join('');

  const scoreHTML = score ? `
    <div class="section">
      <h2>Nemotron Strategy Score — ${score.grade} · ${score.overall_score.toFixed(1)}/10</h2>
      <p style="color:#666;margin-bottom:12px">${score.confidence}% model confidence</p>
      ${score.dimensions.map(d => `
        <div class="score-dim">
          <span>${d.label}</span>
          <div class="score-bar-bg"><div class="score-bar-fill" style="width:${(d.score/10)*100}%"></div></div>
          <strong>${d.score.toFixed(1)}</strong>
        </div>
      `).join('')}
      <div style="margin-top:16px">
        <strong>Recommendations:</strong>
        <ol style="margin-top:8px;padding-left:20px">
          ${(score.recommendations ?? []).map(r => `<li style="margin-bottom:6px;color:#444">${r}</li>`).join('')}
        </ol>
      </div>
    </div>
  ` : '';

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${brandName} — Marketing Strategy</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Georgia', serif; color: #1a1a1a; background: #fff; padding: 48px; font-size: 13px; line-height: 1.6; }
  .header { border-bottom: 3px solid #1a1a1a; padding-bottom: 24px; margin-bottom: 32px; }
  .header h1 { font-size: 28px; font-weight: 900; text-transform: uppercase; letter-spacing: -0.5px; }
  .header .brand { font-size: 14px; color: #666; margin-top: 4px; }
  .header .meta { font-size: 11px; color: #999; margin-top: 8px; font-family: monospace; }
  .executive { background: #f8f8f8; border-left: 4px solid #1a1a1a; padding: 16px 20px; margin-bottom: 32px; font-size: 14px; line-height: 1.7; }
  .quick-wins { margin-bottom: 32px; }
  .quick-wins h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #666; margin-bottom: 12px; }
  .quick-wins ol { padding-left: 20px; }
  .quick-wins li { margin-bottom: 6px; font-weight: 600; }
  .section { margin-bottom: 40px; page-break-inside: avoid; }
  .section h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #666; border-bottom: 1px solid #e5e5e5; padding-bottom: 8px; margin-bottom: 16px; }
  .week-block { border: 1px solid #e5e5e5; border-radius: 8px; padding: 14px 16px; margin-bottom: 12px; }
  .week-header { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
  .week-label { background: #1a1a1a; color: #fff; font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.1em; padding: 3px 8px; border-radius: 4px; }
  .week-focus { font-weight: 700; flex: 1; }
  .week-budget { font-size: 11px; color: #666; font-family: monospace; }
  .action-list { padding-left: 18px; margin-bottom: 8px; }
  .action-list li { margin-bottom: 4px; font-size: 12px; }
  .expected { font-size: 11px; color: #16a34a; font-weight: 600; }
  .channel-block { border: 1px solid #e5e5e5; border-radius: 8px; padding: 14px 16px; margin-bottom: 10px; }
  .channel-name { font-weight: 900; font-size: 14px; margin-bottom: 8px; }
  .channel-detail { font-size: 12px; color: #444; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 10px 12px; border-bottom: 1px solid #f0f0f0; font-size: 13px; }
  td:first-child { text-transform: capitalize; color: #666; width: 200px; }
  td:last-child { font-weight: 700; }
  .kpi-period { margin-bottom: 20px; }
  .kpi-period-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.15em; color: #666; margin-bottom: 10px; font-weight: 700; }
  .kpi-item { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f0f0f0; font-size: 12px; }
  .risk-item { border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; }
  .risk-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; font-weight: 600; }
  .risk-badge { font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; padding: 2px 8px; border-radius: 20px; font-weight: 700; }
  .risk-mitigation { font-size: 12px; color: #666; }
  .gaps-list { list-style: none; }
  .gaps-list li { padding: 8px 0; border-bottom: 1px solid #f0f0f0; font-size: 12px; }
  .gaps-list li::before { content: "→ "; font-weight: 900; }
  .score-dim { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
  .score-dim span { width: 160px; font-size: 12px; color: #444; }
  .score-bar-bg { flex: 1; height: 6px; background: #f0f0f0; border-radius: 3px; }
  .score-bar-fill { height: 100%; background: #1a1a1a; border-radius: 3px; }
  .score-dim strong { width: 30px; text-align: right; font-size: 12px; }
  .footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid #e5e5e5; font-size: 10px; color: #999; font-family: monospace; }
  @media print { body { padding: 24px; } .section { page-break-inside: avoid; } }
</style>
</head>
<body>
<div class="header">
  <div class="brand">${brandName} · Marketing Strategy Report</div>
  <h1>${strategy.strategy_title || 'Marketing Strategy'}</h1>
  <div class="meta">Generated ${date} · MAA Neural OS · openai/gpt-oss-120b</div>
</div>

<div class="executive">${strategy.executive_summary || ''}</div>

${(strategy.quick_wins_first_week ?? []).length > 0 ? `
<div class="quick-wins">
  <h2>🚀 Quick Wins — Do These This Week</h2>
  <ol>${(strategy.quick_wins_first_week ?? []).map(w => `<li>${w}</li>`).join('')}</ol>
</div>
` : ''}

${weeksHTML ? `<div class="section"><h2>Week-by-Week Action Plan</h2>${weeksHTML}</div>` : ''}
${channelsHTML ? `<div class="section"><h2>Channel Tactics</h2>${channelsHTML}</div>` : ''}

${budgetHTML ? `
<div class="section">
  <h2>Budget Breakdown</h2>
  <table>${budgetHTML}</table>
</div>` : ''}

${kpisHTML ? `<div class="section"><h2>KPI Targets</h2>${kpisHTML}</div>` : ''}

${risksHTML ? `<div class="section"><h2>Risk Factors</h2>${risksHTML}</div>` : ''}

${(strategy.competitor_gaps_to_exploit ?? []).length > 0 ? `
<div class="section">
  <h2>Competitor Gaps to Exploit</h2>
  <ul class="gaps-list">
    ${(strategy.competitor_gaps_to_exploit ?? []).map(g => `<li>${g}</li>`).join('')}
  </ul>
</div>` : ''}

${scoreHTML}

<div class="footer">MAA Neural OS · Strategy Engine · ${date}</div>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=960,height=800');
  if (!w) return;
  w.document.write(html);
  w.document.close();
  setTimeout(() => w.print(), 600);
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function StrategyEngine() {
  const [form, setForm] = useState({
    brand_name: '', industry: '', budget: '', goals: '',
    channels: 'Instagram, TikTok, LinkedIn', timeframe: '90 days',
    target_market: '', current_challenges: '',
  });
  const set = (k: string, v: string) => setForm(prev => ({ ...prev, [k]: v }));

  const [loading, setLoading]             = useState(false);
  const [strategy, setStrategy]           = useState<StrategyData | null>(null);
  const [error, setError]                 = useState<string | null>(null);
  const [activeWeek, setActiveWeek]       = useState(0);
  const [activeSection, setActiveSection] = useState<'weeks' | 'channels' | 'budget' | 'kpis' | 'risks'>('weeks');

  const [loadingScore, setLoadingScore]   = useState(false);
  const [strategyScore, setStrategyScore] = useState<StrategyScore | null>(null);
  const [errorScore, setErrorScore]       = useState<string | null>(null);

  const [loadingCompetitor, setLoadingCompetitor]   = useState(false);
  const [competitorInsights, setCompetitorInsights] = useState<CompetitorInsight[] | null>(null);
  const [errorCompetitor, setErrorCompetitor]       = useState<string | null>(null);

  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [campaignSuccess, setCampaignSuccess]   = useState<string | null>(null);
  const [errorCampaigns, setErrorCampaigns]     = useState<string | null>(null);

  const [loadingIntelligence, setLoadingIntelligence] = useState(false);
  const [intelligenceLoaded, setIntelligenceLoaded]   = useState(false);

  const TIMEFRAMES = ['30 days', '60 days', '90 days', '6 months', '12 months'];
  const SECTIONS: Array<{ id: typeof activeSection; label: string; icon: typeof Zap }> = [
    { id: 'weeks',    label: 'Week-by-Week Plan', icon: Calendar },
    { id: 'channels', label: 'Channel Tactics',   icon: TrendingUp },
    { id: 'budget',   label: 'Budget Breakdown',  icon: DollarSign },
    { id: 'kpis',     label: 'KPI Targets',       icon: Target },
    { id: 'risks',    label: 'Risks & Gaps',      icon: AlertCircle },
  ];

  const handleGenerate = async () => {
    if (!form.brand_name || !form.goals) {
      setError('Fill in Brand Name and Goals at minimum.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let intel = null;
      try {
        intel = await apiFetch<any>('/api/intelligence/latest', { brand_name: form.brand_name });
      } catch (e) {
        console.warn("Intelligence layer unavailable, proceeding with base parameters.");
      }

      const strategyRes = await apiFetch<any>('/api/strategy/generate', {
        ...form,
        intelligence_context: intel?.summary || "No prior intelligence found.",
        persona_context: intel?.personas || "General target market."
      });

      const baseStrategy = strategyRes.strategy || strategyRes;

      const scoreData = await apiFetch<StrategyScore>('/api/strategy/score', {
        brand_name: form.brand_name,
        strategy: baseStrategy,
        model: 'nvidia/nemotron-3-super-120b-a12b',
      });

      setStrategy(baseStrategy);
      setStrategyScore(scoreData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Neural layer connection failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadIntelligence = useCallback(async () => {
    if (!form.brand_name) { setError('Enter Brand Name first to load Intelligence data.'); return; }
    setLoadingIntelligence(true);
    try {
      const data = await apiFetch<{ market_segment?: string; keywords?: string; summary?: string }>(
        '/api/intelligence/latest',
        { brand_name: form.brand_name },
      );
      if (data.summary) {
        set('current_challenges', form.current_challenges
          ? `${form.current_challenges}\n[Intelligence context: ${data.summary}]`
          : `[Intelligence context: ${data.summary}]`);
      }
      setIntelligenceLoaded(true);
      setTimeout(() => setIntelligenceLoaded(false), 3000);
    } catch {
      setIntelligenceLoaded(false);
    } finally {
      setLoadingIntelligence(false);
    }
  }, [form.brand_name, form.current_challenges]);

  const handleScoreStrategy = useCallback(async () => {
    if (!strategy) return;
    setLoadingScore(true); setErrorScore(null); setStrategyScore(null);
    try {
      const data = await apiFetch<StrategyScore>('/api/strategy/score', {
        brand_name: form.brand_name,
        strategy,
        model: 'nvidia/nemotron-3-super-120b-a12b',
      });
      setStrategyScore(data);
    } catch (err) {
      setErrorScore(err instanceof Error ? err.message : 'Scoring failed');
    } finally {
      setLoadingScore(false);
    }
  }, [strategy, form.brand_name]);

  const handleCompetitorLogic = useCallback(async () => {
    if (!strategy) return;
    setLoadingCompetitor(true); setErrorCompetitor(null); setCompetitorInsights(null);
    try {
      const data = await apiFetch<{ competitor_insights: CompetitorInsight[] }>('/api/intelligence/analyze', {
        brand_name:       form.brand_name,
        industry:         form.industry,
        strategy_context: strategy.competitor_gaps_to_exploit ?? [],
        analysis_type:    'competitor_counter_strategy',
        model: 'deepseek-ai/deepseek-v3.2',
      });
      setCompetitorInsights(data.competitor_insights ?? []);
    } catch (err) {
      setErrorCompetitor(err instanceof Error ? err.message : 'Competitor analysis failed');
    } finally {
      setLoadingCompetitor(false);
    }
  }, [strategy, form]);

  const handleForwardToCampaigns = useCallback(async () => {
    if (!strategy) return;
    setLoadingCampaigns(true); setErrorCampaigns(null); setCampaignSuccess(null);
    try {
      const data = await apiFetch<{ campaign_id?: string; status?: string }>('/api/campaigns/create', {
        brand_name:     form.brand_name,
        industry:       form.industry,
        budget:         form.budget,
        goals:          form.goals,
        channels:       form.channels,
        timeframe:      form.timeframe,
        strategy,
        strategy_score: strategyScore ?? null,
        source:         'strategy-engine',
      });
      setCampaignSuccess(data.campaign_id
        ? `Campaign created — ID: ${data.campaign_id}`
        : 'Strategy forwarded to Campaigns successfully!');
    } catch (err) {
      setErrorCampaigns(err instanceof Error ? err.message : 'Failed to forward to campaigns');
    } finally {
      setLoadingCampaigns(false);
    }
  }, [strategy, form, strategyScore]);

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
          <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <div className="flex items-center gap-2 mb-2">
                <BrainCircuit className="text-[#2DD4BF] w-4 h-4 animate-pulse" />
                <span className="text-[10px] uppercase tracking-[0.5em] text-[#2DD4BF]/70 font-bold">Neural OS Decision Layer</span>
              </div>
              <h1 className="text-5xl font-black tracking-tighter uppercase italic text-white">Strategy Engine</h1>
              <p className="text-[#2DD4BF]/60 font-mono text-[10px] mt-1 tracking-widest">openai/gpt-oss-120b — Detailed Actionable Plans</p>
            </div>

            {/* Intelligence Import Banner */}
            <div className="bg-white/5 border border-white/10 rounded-xl px-5 py-3 flex items-center gap-4">
              <Database size={13} className="text-[#2DD4BF]/60 shrink-0" />
              <p className="text-[9px] text-white/30 uppercase tracking-widest flex-1">
                Load intelligence data from the Intelligence Hub to enrich this strategy
              </p>
              <button
                onClick={handleLoadIntelligence}
                disabled={loadingIntelligence}
                className="flex items-center gap-2 px-4 py-1.5 bg-[#2DD4BF]/10 border border-[#2DD4BF]/25 text-[#2DD4BF] text-[10px] font-black uppercase tracking-widest rounded-lg hover:bg-[#2DD4BF]/20 transition-all disabled:opacity-50"
              >
                {loadingIntelligence
                  ? <><Sparkles size={11} className="animate-spin" />Loading...</>
                  : intelligenceLoaded
                    ? <><CheckCircle size={11} />Intelligence Loaded!</>
                    : <><Database size={11} />Import Intelligence</>}
              </button>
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
                ].map(({ k, label, placeholder }) => (
                  <div key={k} className={k === 'goals' || k === 'target_market' ? 'col-span-2' : ''}>
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">{label}</p>
                    <input value={(form as Record<string, string>)[k]} onChange={e => set(k, e.target.value)}
                      placeholder={placeholder}
                      className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50 transition-colors" />
                  </div>
                ))}
              </div>

              <div className="mb-4">
                <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Current Challenges (optional but increases plan specificity)</p>
                <input value={form.current_challenges} onChange={e => set('current_challenges', e.target.value)}
                  placeholder="e.g. Low engagement on Instagram, losing to Competitor X on Google keywords..."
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
                  {loading ? <><Sparkles size={16} className="animate-spin" />Generating Detailed Plan...</> : <><Zap size={16} />Generate Strategy Plan</>}
                </button>
                {strategy && (
                  <button onClick={() => { setStrategy(null); setError(null); setStrategyScore(null); setCompetitorInsights(null); setCampaignSuccess(null); }}
                    className="p-3 bg-white/8 border border-white/15 text-white/60 rounded-xl hover:text-white transition-colors">
                    <RefreshCw size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Error banner */}
            {error && (
              <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                <AlertCircle size={14} className="text-red-400 shrink-0" />
                <p className="text-red-300 text-sm">{error}</p>
              </div>
            )}

            {/* Loading hint */}
            {loading && (
              <div className="bg-[#2DD4BF]/10 border border-[#2DD4BF]/20 rounded-xl px-5 py-3 flex items-center gap-3">
                <Sparkles size={14} className="text-[#2DD4BF] animate-spin" />
                <p className="text-[#2DD4BF] text-xs">gpt-oss-120b is building your detailed week-by-week plan with specific actions and budgets... (~30 seconds)</p>
              </div>
            )}

            {/* Results */}
            {strategy && (
              <div className="space-y-5">
                {/* Summary card */}
                <div className="bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 rounded-2xl p-6">
                  <div className="flex items-center gap-3 mb-3">
                    <CheckCircle size={16} className="text-[#2DD4BF]" />
                    <h3 className="font-black text-[#2DD4BF] uppercase tracking-widest text-sm flex-1">{strategy.strategy_title}</h3>
                    {/* ── PDF EXPORT BUTTON ── */}
                    <button
                      onClick={() => exportStrategyPDF(strategy, form.brand_name, strategyScore)}
                      className="flex items-center gap-2 px-4 py-1.5 bg-white/8 border border-white/20 text-white/60 text-[10px] font-black uppercase tracking-widest rounded-lg hover:text-white hover:border-white/40 transition-all"
                    >
                      <FileDown size={11} />Export PDF
                    </button>
                  </div>
                  <p className="text-white/75 text-sm leading-relaxed">{strategy.executive_summary}</p>

                  {strategy.quick_wins_first_week && (
                    <div className="mt-4 pt-4 border-t border-white/10">
                      <p className="text-[#2DD4BF] text-[10px] uppercase tracking-widest font-black mb-2">🚀 Do These This Week</p>
                      <div className="space-y-1.5">
                        {strategy.quick_wins_first_week.map((w, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-white/80">
                            <span className="text-[#2DD4BF] font-black shrink-0">{i + 1}.</span>{w}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* AI Action bar */}
                <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center gap-3 flex-wrap">
                  <span className="text-[9px] text-white/30 uppercase tracking-widest font-black">AI Actions:</span>

                  <button onClick={handleScoreStrategy} disabled={loadingScore}
                    className="flex items-center gap-2 px-5 py-2 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-amber-500/20 transition-all disabled:opacity-50">
                    {loadingScore
                      ? <><Sparkles size={12} className="animate-spin" />Scoring...</>
                      : strategyScore
                        ? <><Star size={12} />Rescored: {strategyScore.grade} ({strategyScore.overall_score.toFixed(1)}/10)</>
                        : <><Target size={12} />Score Strategy (Nemotron)</>}
                  </button>

                  <button onClick={handleCompetitorLogic} disabled={loadingCompetitor}
                    className="flex items-center gap-2 px-5 py-2 bg-blue-500/10 border border-blue-500/30 text-blue-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-blue-500/20 transition-all disabled:opacity-50">
                    {loadingCompetitor
                      ? <><Sparkles size={12} className="animate-spin" />Analyzing...</>
                      : <><Shield size={12} />Competitor Counter-Logic (DeepSeek)</>}
                  </button>

                  <button onClick={handleForwardToCampaigns} disabled={loadingCampaigns}
                    className="ml-auto flex items-center gap-2 px-6 py-2 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-emerald-500/30 transition-all disabled:opacity-50 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
                    {loadingCampaigns
                      ? <><Sparkles size={12} className="animate-spin" />Forwarding...</>
                      : campaignSuccess
                        ? <><CheckCircle size={12} />Sent to Campaigns!</>
                        : <><ArrowRight size={12} />Approve & Forward to Campaigns</>}
                  </button>
                </div>

                {errorScore && (
                  <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                    <AlertCircle size={13} className="text-red-400 shrink-0" />
                    <p className="text-red-300 text-xs">Scoring: {errorScore}</p>
                  </div>
                )}
                {errorCompetitor && (
                  <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                    <AlertCircle size={13} className="text-red-400 shrink-0" />
                    <p className="text-red-300 text-xs">Competitor analysis: {errorCompetitor}</p>
                  </div>
                )}
                {errorCampaigns && (
                  <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                    <AlertCircle size={13} className="text-red-400 shrink-0" />
                    <p className="text-red-300 text-xs">Campaigns: {errorCampaigns}</p>
                  </div>
                )}
                {campaignSuccess && (
                  <div className="flex items-center gap-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-5 py-3">
                    <CheckCircle size={13} className="text-emerald-400 shrink-0" />
                    <p className="text-emerald-300 text-xs">{campaignSuccess}</p>
                  </div>
                )}

                {/* Nemotron Score Panel */}
                {strategyScore && (
                  <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-5">
                    <div className="flex items-center gap-3 mb-4">
                      <Star size={14} className="text-amber-400" />
                      <h4 className="text-[11px] font-black text-amber-400 uppercase tracking-widest">
                        Nemotron Strategy Score — {strategyScore.grade} · {strategyScore.overall_score.toFixed(1)}/10
                      </h4>
                      <span className="text-[9px] text-white/30 font-mono ml-auto">{strategyScore.confidence}% confidence</span>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        {(strategyScore.dimensions ?? []).map((dim, i) => (
                          <div key={i}>
                            <div className="flex justify-between mb-0.5">
                              <p className="text-[9px] text-white/40 uppercase tracking-widest">{dim.label}</p>
                              <p className="text-[9px] text-amber-400 font-mono">{dim.score.toFixed(1)}</p>
                            </div>
                            <div className="h-1.5 bg-white/10 rounded-full">
                              <div className="h-full rounded-full bg-amber-400" style={{ width: `${(dim.score / 10) * 100}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-2">
                        {(strategyScore.recommendations ?? []).slice(0, 3).map((rec, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-white/60 bg-white/3 rounded-xl p-2">
                            <span className="text-amber-400 font-black shrink-0 text-[9px]">{i + 1}.</span>
                            <p>{rec}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* DeepSeek Competitor Panel */}
                {competitorInsights && competitorInsights.length > 0 && (
                  <div className="bg-blue-500/5 border border-blue-500/20 rounded-2xl p-5">
                    <div className="flex items-center gap-3 mb-4">
                      <Shield size={14} className="text-blue-400" />
                      <h4 className="text-[11px] font-black text-blue-400 uppercase tracking-widest">DeepSeek Competitor Counter-Tactics</h4>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {competitorInsights.map((insight, i) => (
                        <div key={i} className="bg-white/5 border border-white/8 rounded-xl p-4">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-sm font-black text-white/80">{insight.gap}</p>
                            <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              insight.priority === 'High' ? 'bg-red-400/20 text-red-400' :
                              insight.priority === 'Medium' ? 'bg-amber-400/20 text-amber-400' : 'bg-green-400/20 text-green-400'
                            }`}>{insight.priority}</span>
                          </div>
                          <p className="text-xs text-white/50 leading-relaxed">Tactic: {insight.tactic}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section tabs */}
                <div className="flex gap-2 flex-wrap">
                  {SECTIONS.map(s => (
                    <button key={s.id} onClick={() => setActiveSection(s.id)}
                      className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                        activeSection === s.id ? 'bg-[#2DD4BF]/20 border-[#2DD4BF]/50 text-[#2DD4BF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                      }`}>
                      <s.icon size={12} />{s.label}
                    </button>
                  ))}
                </div>

                {/* Week-by-week */}
                {activeSection === 'weeks' && strategy.week_by_week_actions && (
                  <div className="grid grid-cols-12 gap-5">
                    <div className="col-span-3 space-y-2">
                      {strategy.week_by_week_actions.map((w, i) => (
                        <button key={i} onClick={() => setActiveWeek(i)}
                          className={`w-full text-left p-4 rounded-xl border transition-all ${
                            activeWeek === i ? 'bg-[#2DD4BF]/15 border-[#2DD4BF]/50' : 'bg-white/5 border-white/10 hover:bg-white/8'
                          }`}>
                          <p className={`text-[10px] font-black uppercase tracking-widest mb-1 ${activeWeek === i ? 'text-[#2DD4BF]' : 'text-white/50'}`}>Week {w.week}</p>
                          <p className="text-xs text-white/70 font-medium">{w.focus}</p>
                          <p className="text-[9px] text-white/30 font-mono mt-1">{w.budget_this_week}</p>
                        </button>
                      ))}
                    </div>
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
                                <span className="w-6 h-6 rounded-lg bg-[#2DD4BF]/20 text-[#2DD4BF] text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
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
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: CHANNEL_COLORS[ch.channel] || '#2DD4BF' }} />
                            <h4 className="font-black text-white uppercase tracking-wide">{ch.channel}</h4>
                          </div>
                          <span className="text-[#2DD4BF] font-black text-sm">{ch.budget_percent}%</span>
                        </div>
                        <div className="h-1.5 bg-white/10 rounded-full mb-4">
                          <div className="h-full rounded-full" style={{ width: `${ch.budget_percent}%`, backgroundColor: CHANNEL_COLORS[ch.channel] || '#2DD4BF' }} />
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
                          <p className="text-[9px] text-white/30 uppercase tracking-widest mb-1">{k.replace(/_/g, ' ')}</p>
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
                        <h4 className="font-black text-[#2DD4BF] uppercase tracking-widest text-sm mb-4">{period.replace('_', ' ')}</h4>
                        <div className="grid grid-cols-2 gap-3">
                          {Object.entries(targets as Record<string, string>).map(([k, v]) => (
                            <div key={k} className="bg-white/5 border border-white/10 rounded-xl p-3">
                              <p className="text-[9px] text-white/30 uppercase tracking-widest">{k.replace(/_/g, ' ')}</p>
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
                    {(strategy.risk_factors?.length ?? 0) > 0 && (
                      <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                        <h4 className="font-black text-red-400 uppercase tracking-widest text-sm mb-4">Risk Factors</h4>
                        <div className="space-y-3">
                          {strategy.risk_factors!.map((r, i) => (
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
                    {(strategy.competitor_gaps_to_exploit?.length ?? 0) > 0 && (
                      <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                        <h4 className="font-black text-emerald-400 uppercase tracking-widest text-sm mb-4">Competitor Gaps to Exploit</h4>
                        <div className="space-y-3">
                          {strategy.competitor_gaps_to_exploit!.map((g, i) => (
                            <div key={i} className="flex items-start gap-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-4">
                              <span className="text-emerald-400 font-black text-sm shrink-0">{i + 1}.</span>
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