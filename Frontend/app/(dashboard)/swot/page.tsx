'use client';

import React, { useState } from 'react';
import { FigureNote, RoadmapLabel } from '@/components/maa';
import {
  ShieldCheck, AlertTriangle, Lightbulb, Zap, BrainCircuit,
  Target, Menu, Map, Eye, BarChart2, RefreshCw, ChevronRight,
  TrendingUp, TrendingDown, Minus, Star, AlertCircle, CheckCircle
} from 'lucide-react';

const DEMO_SWOT_DATA = {
  quadrants: [
    {
      title: 'Strengths',
      icon: ShieldCheck,
      color: 'text-emerald-400',
      border: 'border-emerald-400/30',
      bg: 'bg-emerald-400/10',
      items: [
        'Proprietary ML Models trained on MENA market data',
        'High Brand Authority with 94% client retention rate',
        'Agile Content Cycles — 4x faster than industry average',
        'Bilingual AI (Arabic + English) with 98% accuracy',
        'Integrated analytics across 14 channels',
      ]
    },
    {
      title: 'Weaknesses',
      icon: AlertTriangle,
      color: 'text-amber-400',
      border: 'border-amber-400/30',
      bg: 'bg-amber-400/10',
      items: [
        'High Customer Acquisition Cost ($420 avg CAC)',
        'Initial Data Cold-Start for new brand onboarding',
        'Localized Scaling Gaps in Egypt & Iraq markets',
        'Limited physical-digital integration features',
        'Enterprise sales cycle averaging 45 days',
      ]
    },
    {
      title: 'Opportunities',
      icon: Lightbulb,
      color: 'text-cyan-400',
      border: 'border-cyan-400/30',
      bg: 'bg-cyan-400/10',
      items: [
        'GCC Enterprise Market Expansion — $4.2B untapped',
        'Phygital Integration with QR/NFC retail touchpoints',
        'Automated Micro-Influencer Networks (50K+ MENA accounts)',
        'Voice Search Optimization for Arabic audio content',
        'AI Creative Studio for branded visual generation',
      ]
    },
    {
      title: 'Threats',
      icon: Zap,
      color: 'text-red-400',
      border: 'border-red-400/30',
      bg: 'bg-red-400/10',
      items: [
        'Rapid Policy Changes in Meta/TikTok ad algorithms',
        'Competitor AI Parity — 3 funded rivals entering MENA',
        'Platform Algorithm Shifts reducing organic reach 40%',
        'Data privacy regulations tightening across GCC',
        'Global AI giants (OpenAI, Google) building local products',
      ]
    }
  ],
  competitors: [
    {
      name: 'Sprinklr',
      logo: '🟦',
      threat_level: 'HIGH',
      market_position: 'Enterprise social management with global reach',
      strengths: ['Fortune 500 client base', 'Advanced analytics suite', '$500M ARR'],
      weaknesses: ['No Arabic-first AI', 'Generic content with no brand memory', 'Complex onboarding (90+ days)'],
      overlap_score: 72,
      differentiator: 'Enterprise scale but zero MENA customization',
      positioning: 'Generic global platform',
    },
    {
      name: 'Hootsuite',
      logo: '🦉',
      threat_level: 'MEDIUM',
      market_position: 'Mid-market social scheduling and monitoring',
      strengths: ['Brand recognition', '200K+ customers', 'Easy UI'],
      weaknesses: ['Outdated AI capabilities', 'No Arabic NLP', 'No campaign creation engine'],
      overlap_score: 48,
      differentiator: 'Scheduling-only, no content creation or brand intelligence',
      positioning: 'Legacy scheduling tool',
    },
    {
      name: 'Jasper AI',
      logo: '🟣',
      threat_level: 'MEDIUM',
      market_position: 'AI content writing for marketers',
      strengths: ['Strong English content AI', 'Good brand voice memory', '100K+ users'],
      weaknesses: ['English-only effectively', 'No social publishing', 'No analytics or strategy layer'],
      overlap_score: 55,
      differentiator: 'Content-only tool with no marketing OS capabilities',
      positioning: 'Copywriting assistant',
    },
    {
      name: 'HubSpot Marketing Hub',
      logo: '🟠',
      threat_level: 'HIGH',
      market_position: 'Full-funnel marketing automation platform',
      strengths: ['Complete CRM integration', 'Strong automation workflows', '$2.2B revenue'],
      weaknesses: ['Very expensive ($800-$3,200/month)', 'No AI content creation', 'Not designed for MENA market'],
      overlap_score: 61,
      differentiator: 'CRM-first platform without AI-native content or creative layer',
      positioning: 'Marketing automation platform',
    },
    {
      name: 'Persado',
      logo: '🔵',
      threat_level: 'LOW',
      market_position: 'AI-powered persuasion and message optimization',
      strengths: ['Strong emotion AI', 'Enterprise clients', 'Proven lift metrics'],
      weaknesses: ['Very niche (copy only)', 'Extremely expensive', 'No Arabic capability'],
      overlap_score: 29,
      differentiator: 'Single-purpose emotional AI with no full marketing capabilities',
      positioning: 'Copy optimization niche',
    },
  ],
  insights: [
    {
      type: 'opportunity',
      title: 'Market Gap: Arabic AI Marketing OS',
      description: 'No competitor offers a fully integrated Arabic-first AI marketing OS. This gap represents a $4.2B+ untapped market in GCC alone. Your bilingual capability is your #1 moat.',
      impact: 'HIGH',
      confidence: 94,
    },
    {
      type: 'threat',
      title: 'Enterprise Rivals Entering MENA',
      description: 'Sprinklr and HubSpot are reportedly building MENA-localized teams in 2025. You have an 18-month first-mover window before their Arabic products reach market-ready state.',
      impact: 'HIGH',
      confidence: 87,
    },
    {
      type: 'opportunity',
      title: 'Agency White-Label Demand Surging',
      description: '2,400+ digital agencies in MENA currently patch together 6–10 disconnected tools. A white-label agency portal at $1,500–5,000/month would unlock a $36M annual revenue stream.',
      impact: 'HIGH',
      confidence: 91,
    },
    {
      type: 'warning',
      title: 'Algorithm Dependency Risk',
      description: 'Over 60% of current platform workflows depend on Meta and TikTok APIs. Recent policy changes have caused 2 major disruptions in the past year. Diversify to owned channels.',
      impact: 'MEDIUM',
      confidence: 88,
    },
    {
      type: 'opportunity',
      title: 'Voice & Audio Content Blue Ocean',
      description: 'Arabic audio content (podcasts, voice ads) is growing 200%+ YoY with zero AI automation coverage. NVIDIA Riva integration would make MAA OS the only Arabic voice-AI marketing platform.',
      impact: 'MEDIUM',
      confidence: 82,
    },
    {
      type: 'threat',
      title: 'CAC Rising in Paid Acquisition',
      description: 'Average cost to acquire a new SME client via paid channels has risen 34% in 12 months. Shift budget toward content-led inbound and partner/agency channels to maintain efficiency.',
      impact: 'MEDIUM',
      confidence: 79,
    },
  ],
};

const threatColor = (level: string) => {
  if (level === 'HIGH') return 'text-red-400 bg-red-500/10 border-red-500/30';
  if (level === 'MEDIUM') return 'text-amber-400 bg-amber-500/10 border-amber-500/30';
  return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30';
};

const insightIcon = (type: string) => {
  if (type === 'opportunity') return <CheckCircle className="w-5 h-5 text-emerald-400" />;
  if (type === 'threat') return <AlertCircle className="w-5 h-5 text-red-400" />;
  return <AlertTriangle className="w-5 h-5 text-amber-400" />;
};

const insightBorder = (type: string) => {
  if (type === 'opportunity') return 'border-emerald-500/30 bg-emerald-500/5';
  if (type === 'threat') return 'border-red-500/30 bg-red-500/5';
  return 'border-amber-500/30 bg-amber-500/5';
};

type View = 'matrix' | 'competitors' | 'insights';

export default function SWOTAnalysis() {
  const [view, setView] = useState<View>('matrix');
  const [demoLoaded, setDemoLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedCompetitor, setSelectedCompetitor] = useState<string | null>(null);
  const data = DEMO_SWOT_DATA;

  const handleLoadDemo = () => {
    setLoading(true);
    setTimeout(() => {
      setDemoLoaded(true);
      setLoading(false);
    }, 1800);
  };

  return (
    <div className="min-h-screen bg-maa-bg text-white">
      <div className="max-w-7xl mx-auto px-6 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <RoadmapLabel feature="Whole screen" className="mb-3" />
            <h1 className="text-3xl font-black tracking-tight flex items-center gap-3">
              <BrainCircuit className="text-amber-400 w-8 h-8" />
              Strategic SWOT Intelligence
            </h1>
            <p className="text-white/40 text-sm mt-1 font-mono tracking-widest uppercase">
              Competitive Positioning Matrix
            </p>
            {/* CONTRACT FIX: this screen renders DEMO_SWOT_DATA unconditionally
                with specific overlap/confidence percentages. It was labelled
                ("Illustrative sample data", "SAMPLE CONFIDENCE") — honest, but a
                sixth and seventh wording outside the five permitted disclosure
                states. Swapped to the standard LOCAL DEMO chip so the disclosure
                is machine-checkable and identical across every screen. */}
            <div className="mt-1">
              <FigureNote kind="local-demo" prefix="EVERY FIGURE ON THIS SCREEN" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            {!demoLoaded && (
              <button
                onClick={handleLoadDemo}
                disabled={loading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm font-bold hover:bg-amber-500/20 transition-all disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Loading example data...
                  </>
                ) : (
                  <>
                    <Lightbulb className="w-4 h-4" />
                    Load Sample Data
                  </>
                )}
              </button>
            )}
            {demoLoaded && (
              <span className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold">
                <AlertCircle className="w-4 h-4" /> LOCAL DEMO — not a live analysis
              </span>
            )}
          </div>
        </div>

        {/* View Tabs */}
        <div className="flex gap-2 mb-8">
          {[
            { id: 'matrix' as View, label: 'SWOT Matrix', icon: Target },
            { id: 'competitors' as View, label: 'Competitor Map', icon: Map },
            { id: 'insights' as View, label: 'Sample Insights', icon: Eye },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setView(id)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${
                view === id
                  ? 'bg-amber-500 text-black'
                  : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ── SWOT MATRIX VIEW ── */}
        {view === 'matrix' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {data.quadrants.map((q, i) => (
              <div
                key={i}
                className={`relative group overflow-hidden bg-white/5 border ${q.border} rounded-3xl p-8 transition-all hover:bg-white/8`}
              >
                <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
                  <q.icon size={120} />
                </div>

                <div className="flex items-center gap-4 mb-6">
                  <div className={`p-3 rounded-xl ${q.bg} ${q.color}`}>
                    <q.icon size={22} />
                  </div>
                  <h2 className={`text-2xl font-black uppercase tracking-tight ${q.color}`}>{q.title}</h2>
                  <span className="ml-auto text-white/30 text-sm font-mono">{q.items.length} factors</span>
                </div>

                <ul className="space-y-3">
                  {q.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-3 text-sm text-white/70">
                      <div className={`w-1.5 h-1.5 rounded-full mt-2 ${q.color.replace('text-', 'bg-')}`} />
                      {item}
                    </li>
                  ))}
                </ul>

                <div className="mt-6 pt-5 border-t border-white/10">
                  <p className="text-[10px] font-mono text-white/30 uppercase leading-relaxed italic">
                    LOCAL DEMO — illustrative priority, not taken from your data.
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── COMPETITOR MAP VIEW ── */}
        {view === 'competitors' && (
          <div className="space-y-4">
            {/* Summary Row */}
            <div className="grid grid-cols-3 gap-4 mb-6">
              {[
                { label: 'Competitors Monitored', value: data.competitors.length.toString(), color: 'text-amber-400' },
                { label: 'High Threat Level', value: data.competitors.filter(c => c.threat_level === 'HIGH').length.toString(), color: 'text-red-400' },
                { label: 'Avg Overlap Score', value: Math.round(data.competitors.reduce((s,c) => s + c.overlap_score, 0) / data.competitors.length) + '%', color: 'text-cyan-400' },
              ].map((stat, i) => (
                <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-5 text-center">
                  <div className={`text-3xl font-black ${stat.color}`}>{stat.value}</div>
                  <div className="text-white/40 text-xs font-mono uppercase tracking-wider mt-1">{stat.label}</div>
                </div>
              ))}
            </div>

            {/* Competitor Cards */}
            {data.competitors.map((comp) => (
              <div
                key={comp.name}
                className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden cursor-pointer hover:border-amber-500/30 transition-all"
                onClick={() => setSelectedCompetitor(selectedCompetitor === comp.name ? null : comp.name)}
              >
                {/* Row Header */}
                <div className="flex items-center gap-4 p-5">
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-2xl">
                    {comp.logo}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-3">
                      <h3 className="text-white font-black text-lg">{comp.name}</h3>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full border ${threatColor(comp.threat_level)}`}>
                        {comp.threat_level} THREAT
                      </span>
                    </div>
                    <p className="text-white/40 text-sm mt-0.5">{comp.market_position}</p>
                  </div>
                  {/* Overlap bar */}
                  <div className="text-right mr-4">
                    <div className="text-white/40 text-xs mb-1 font-mono">Overlap</div>
                    <div className="text-amber-400 font-black text-xl">{comp.overlap_score}%</div>
                  </div>
                  <ChevronRight className={`w-5 h-5 text-white/30 transition-transform ${selectedCompetitor === comp.name ? 'rotate-90' : ''}`} />
                </div>

                {/* Expanded Detail */}
                {selectedCompetitor === comp.name && (
                  <div className="border-t border-white/10 p-5 grid grid-cols-3 gap-4 bg-maa-glass-soft">
                    <div>
                      <div className="text-xs font-bold text-emerald-400 tracking-wider mb-2">✓ STRENGTHS</div>
                      <ul className="space-y-1.5">
                        {comp.strengths.map((s, i) => (
                          <li key={i} className="text-white/70 text-sm flex items-start gap-2">
                            <span className="text-emerald-400 text-xs mt-0.5">•</span>{s}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-xs font-bold text-red-400 tracking-wider mb-2">✗ WEAKNESSES</div>
                      <ul className="space-y-1.5">
                        {comp.weaknesses.map((w, i) => (
                          <li key={i} className="text-white/70 text-sm flex items-start gap-2">
                            <span className="text-red-400 text-xs mt-0.5">•</span>{w}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-xs font-bold text-amber-400 tracking-wider mb-2">⚡ YOUR EDGE</div>
                      <p className="text-white/70 text-sm leading-relaxed">{comp.differentiator}</p>
                      <div className="mt-3 text-xs text-white/40 font-mono uppercase">
                        Their positioning: {comp.positioning}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ── AI INSIGHTS VIEW ── */}
        {view === 'insights' && (
          <div className="space-y-4">
            {/* Stats Row */}
            <div className="grid grid-cols-3 gap-4 mb-6">
              {[
                { label: 'Opportunities Detected', value: data.insights.filter(i => i.type === 'opportunity').length.toString(), color: 'text-emerald-400' },
                { label: 'Active Threats', value: data.insights.filter(i => i.type === 'threat').length.toString(), color: 'text-red-400' },
                { label: 'Avg Confidence', value: Math.round(data.insights.reduce((s,i) => s + i.confidence, 0) / data.insights.length) + '%', color: 'text-cyan-400' },
              ].map((stat, i) => (
                <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-5 text-center">
                  <div className={`text-3xl font-black ${stat.color}`}>{stat.value}</div>
                  <div className="text-white/40 text-xs font-mono uppercase tracking-wider mt-1">{stat.label}</div>
                </div>
              ))}
            </div>

            {/* Insight Cards */}
            {data.insights.map((insight, i) => (
              <div key={i} className={`border rounded-2xl p-6 ${insightBorder(insight.type)}`}>
                <div className="flex items-start gap-4">
                  <div className="mt-0.5 shrink-0">{insightIcon(insight.type)}</div>
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-white font-black">{insight.title}</h3>
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${threatColor(insight.impact)}`}>
                        {insight.impact} IMPACT
                      </span>
                    </div>
                    <p className="text-white/70 text-sm leading-relaxed">{insight.description}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs text-white/30 mb-1 font-mono">CONFIDENCE · LOCAL DEMO</div>
                    <div className="text-amber-400 font-black text-xl">{insight.confidence}%</div>
                    <div className="mt-1 w-16 h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div className="h-full bg-amber-500 rounded-full" style={{ width: `${insight.confidence}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
