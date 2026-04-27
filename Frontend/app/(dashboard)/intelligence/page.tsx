'use client';
import React, { useState } from 'react';
import { Globe, Heart, Zap, TrendingUp, ShieldAlert, Target, Menu, Sparkles, AlertCircle, RefreshCw } from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

type MarketTrend   = { tag: string; velocity: string; signal?: string };
type CompetitorItem = { name: string; action: string; threat_level: string; key_differentiator?: string };
type SentimentData = { sentiment_score: number; sentiment_label: string; community_resonance: string; trust_index: string; recommended_actions?: string[]; opportunities?: string[] };

const STATIC_TRENDS: MarketTrend[] = [
  { tag: 'AI Search Generative Experience', velocity: '+88%' },
  { tag: 'Voice-First Interaction',         velocity: '+42%' },
  { tag: 'Sustainable Luxury Fashion',      velocity: '+31%' },
  { tag: 'Direct-to-Avatar Sales',          velocity: '+12%' },
];

export default function IntelligenceHub() {
  const [activeTab, setActiveTab] = useState('market');

  // Competitor state
  const [compInput, setCompInput]     = useState('');
  const [compBrand, setCompBrand]     = useState('');
  const [competitors, setCompetitors] = useState<CompetitorItem[]>([]);
  const [compLoading, setCompLoading] = useState(false);
  const [compError, setCompError]     = useState<string | null>(null);

  // Sentiment state
  const [sentBrand, setSentBrand]     = useState('');
  const [sentiment, setSentiment]     = useState<SentimentData | null>(null);
  const [sentLoading, setSentLoading] = useState(false);
  const [sentError, setSentError]     = useState<string | null>(null);

  const analyzeCompetitors = async () => {
    const names = compInput.split(',').map(s => s.trim()).filter(Boolean);
    if (!names.length) return;
    setCompLoading(true); setCompError(null);
    try {
      const res = await fetch(`${BACKEND}/api/competitor/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competitors: names.slice(0, 2), brand_name: compBrand || 'My Brand', industry: 'Marketing' }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data = await res.json();
      const analysis = data.analysis || data;
      setCompetitors(analysis.competitors || []);
    } catch (err: unknown) {
      setCompError(err instanceof Error ? err.message : 'Analysis failed');
    } finally { setCompLoading(false); }
  };

  const analyzeSentiment = async () => {
    if (!sentBrand) return;
    setSentLoading(true); setSentError(null);
    try {
      const res = await fetch(`${BACKEND}/api/sentiment/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand_name: sentBrand, industry: 'General' }),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const data = await res.json();
      setSentiment(data.sentiment || data);
    } catch (err: unknown) {
      setSentError(err instanceof Error ? err.message : 'Sentiment analysis failed');
    } finally { setSentLoading(false); }
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Soft-Data', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/37.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/30" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#C7D2FE]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 overflow-y-auto">
          <div className="flex justify-center min-h-screen">
            <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

              {/* Header */}
              <div className="flex flex-col items-center border-b border-white/20 pb-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-[#C7D2FE]/20 rounded-lg border border-[#C7D2FE]/40">
                    <Globe size={24} className="text-[#C7D2FE] animate-pulse" />
                  </div>
                  <h1 className="text-4xl font-black tracking-tighter uppercase italic text-white">Intelligence Hub</h1>
                </div>
                <p className="text-[#E0E7FF]/60 font-mono text-[10px] uppercase tracking-[0.4em]">
                  Unified Neural Scanning Engine v4.0
                </p>
              </div>

              {/* Tabs */}
              <div className="flex justify-center">
                <div className="flex bg-white/10 backdrop-blur-sm border border-white/20 p-1 rounded-2xl">
                  {[
                    { id: 'market',     label: 'Market Scan',      icon: TrendingUp },
                    { id: 'sentiment',  label: 'Brand Pulse',      icon: Heart },
                    { id: 'competitor', label: 'Competitor Vector', icon: Target },
                  ].map(tab => (
                    <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                        activeTab === tab.id ? 'bg-[#C7D2FE] text-[#3730A3] shadow-lg' : 'text-[#E0E7FF]/60 hover:text-white hover:bg-white/10'
                      }`}>
                      <tab.icon size={14} />{tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 grid grid-cols-12 gap-6 mt-4">
                <div className="col-span-12 lg:col-span-8 flex flex-col gap-6">

                  {/* TAB 1: MARKET SCAN */}
                  {activeTab === 'market' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-8 flex flex-col">
                      <div className="flex justify-between items-start mb-8">
                        <h3 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE]">Emerging Global Trends</h3>
                        <span className="text-[10px] font-mono text-[#E0E7FF]/40">Static index — connect SerpAPI for live</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 flex-1">
                        <div className="space-y-6">
                          {STATIC_TRENDS.map((trend, i) => (
                            <div key={i}>
                              <div className="flex justify-between text-xs font-mono mb-2">
                                <span className="text-white">{trend.tag}</span>
                                <span className="text-[#C7D2FE]">{trend.velocity}</span>
                              </div>
                              <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
                                <div className="h-full bg-[#C7D2FE] rounded-full" style={{ width: trend.velocity.replace('+', '') }} />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="bg-white/10 rounded-2xl border border-white/20 p-6 flex items-center justify-center">
                          <div className="text-center">
                            <Zap size={40} className="text-[#C7D2FE] mx-auto mb-4 opacity-50" />
                            <p className="text-[10px] font-mono text-[#E0E7FF]/60 uppercase italic leading-relaxed">
                              Market velocity is shifting toward high-automation creative cycles.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: BRAND PULSE — live sentiment */}
                  {activeTab === 'sentiment' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-8 flex flex-col">
                      <h3 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE] mb-6">Real-Time Brand Sentiment</h3>

                      {/* Input */}
                      <div className="flex gap-3 mb-8">
                        <input value={sentBrand} onChange={e => setSentBrand(e.target.value)}
                          placeholder="Enter your brand name..."
                          className="flex-1 bg-white/8 border border-white/20 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#C7D2FE]/50" />
                        <button onClick={analyzeSentiment} disabled={sentLoading || !sentBrand}
                          className="px-6 py-2.5 bg-[#C7D2FE]/20 border border-[#C7D2FE]/40 text-[#C7D2FE] font-black uppercase text-[10px] tracking-widest rounded-xl hover:bg-[#C7D2FE]/30 transition-colors disabled:opacity-50 flex items-center gap-2">
                          {sentLoading ? <><Sparkles size={12} className="animate-spin" /> Scoring...</> : 'Analyze Sentiment'}
                        </button>
                        {sentiment && <button onClick={() => setSentiment(null)} className="text-white/30 hover:text-white transition-colors"><RefreshCw size={14} /></button>}
                      </div>

                      {sentError && (
                        <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 rounded-xl p-3 mb-4">
                          <AlertCircle size={13} className="text-red-400" />
                          <p className="text-red-300 text-xs">{sentError}</p>
                        </div>
                      )}

                      {sentiment ? (
                        <div className="flex-1 flex flex-col items-center">
                          <div className="text-[7rem] font-black italic tracking-tighter text-white drop-shadow-lg leading-none">
                            {sentiment.sentiment_score}%
                          </div>
                          <p className={`text-sm font-mono mt-2 ${sentiment.sentiment_label === 'Positive' ? 'text-emerald-400' : sentiment.sentiment_label === 'Negative' ? 'text-red-400' : 'text-amber-400'}`}>
                            {sentiment.sentiment_label} · {sentiment.community_resonance}
                          </p>
                          <div className="grid grid-cols-3 gap-10 mt-10 w-full max-w-md">
                            <div className="text-center">
                              <div className="text-[#C7D2FE] font-black text-xl">{sentiment.trust_index}</div>
                              <div className="text-[9px] uppercase tracking-widest text-[#E0E7FF]/50 mt-1">Trust Index</div>
                            </div>
                            <div className="text-center border-x border-white/20">
                              <div className="text-[#C7D2FE] font-black text-xl">{sentiment.sentiment_label}</div>
                              <div className="text-[9px] uppercase tracking-widest text-[#E0E7FF]/50 mt-1">Signal</div>
                            </div>
                            <div className="text-center">
                              <div className="text-[#C7D2FE] font-black text-xl">{sentiment.opportunities?.length || 0}</div>
                              <div className="text-[9px] uppercase tracking-widest text-[#E0E7FF]/50 mt-1">Opportunities</div>
                            </div>
                          </div>
                          {sentiment.recommended_actions && sentiment.recommended_actions.length > 0 && (
                            <div className="mt-6 w-full bg-white/5 border border-white/10 rounded-xl p-4">
                              <p className="text-[9px] text-[#C7D2FE] uppercase tracking-widest font-bold mb-2">Recommended Actions</p>
                              <ul className="space-y-1">
                                {sentiment.recommended_actions.slice(0, 3).map((a, i) => (
                                  <li key={i} className="text-xs text-white/60 flex items-start gap-2">
                                    <span className="text-[#C7D2FE]">›</span>{a}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-white/30">
                          <Heart size={40} className="opacity-30" />
                          <p className="text-sm">Enter your brand name above to run live sentiment analysis</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: COMPETITOR VECTOR — live AI */}
                  {activeTab === 'competitor' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-8 flex flex-col gap-5">
                      <h3 className="text-xs font-black uppercase tracking-widest text-[#C7D2FE]">Competitor Intelligence Feed</h3>

                      {/* Input */}
                      <div className="flex gap-3">
                        <input value={compBrand} onChange={e => setCompBrand(e.target.value)}
                          placeholder="Your brand name..."
                          className="w-40 bg-white/8 border border-white/20 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#C7D2FE]/50" />
                        <input value={compInput} onChange={e => setCompInput(e.target.value)}
                          placeholder="Competitors (comma separated, max 2)..."
                          className="flex-1 bg-white/8 border border-white/20 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#C7D2FE]/50" />
                        <button onClick={analyzeCompetitors} disabled={compLoading || !compInput}
                          className="px-6 py-2.5 bg-[#C7D2FE]/20 border border-[#C7D2FE]/40 text-[#C7D2FE] font-black uppercase text-[10px] tracking-widest rounded-xl hover:bg-[#C7D2FE]/30 transition-colors disabled:opacity-50 flex items-center gap-2">
                          {compLoading ? <><Sparkles size={12} className="animate-spin" /> Analyzing...</> : 'Analyze'}
                        </button>
                      </div>

                      {compError && (
                        <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                          <AlertCircle size={13} className="text-red-400" />
                          <p className="text-red-300 text-xs">{compError}</p>
                        </div>
                      )}

                      {competitors.length > 0 ? (
                        <div className="space-y-4">
                          {competitors.map((comp, i) => (
                            <div key={i} className="flex items-center justify-between p-5 bg-white/10 border border-white/20 rounded-xl hover:border-[#C7D2FE]/40 transition-all">
                              <div className="flex items-center gap-4">
                                <div className="w-2 h-2 rounded-full bg-[#C7D2FE] animate-pulse" />
                                <div>
                                  <h4 className="text-sm font-black text-white">{comp.name}</h4>
                                  <p className="text-[10px] font-mono text-[#E0E7FF]/60">{comp.key_differentiator}</p>
                                </div>
                              </div>
                              <span className={`text-[9px] font-black uppercase px-3 py-1 rounded-full ${
                                comp.threat_level === 'Critical' ? 'bg-red-400/20 text-red-400'
                                  : comp.threat_level === 'High' ? 'bg-amber-400/20 text-amber-400'
                                  : 'bg-white/10 text-white/50'
                              }`}>
                                {comp.threat_level}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : !compLoading ? (
                        <div className="flex flex-col items-center justify-center h-32 gap-2 text-white/30">
                          <Target size={28} />
                          <p className="text-sm">Enter competitor names above to run live analysis</p>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Right column */}
                <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
                  <div className="bg-gradient-to-br from-[#C7D2FE]/20 to-[#3730A3]/20 backdrop-blur-sm border border-white/20 rounded-2xl p-6 flex flex-col gap-5">
                    <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-[#E0E7FF]/70 flex items-center gap-2">
                      <ShieldAlert size={14} className="text-[#C7D2FE]" /> System Recommendations
                    </h3>
                    <div className="space-y-3">
                      {[
                        'TikTok CPC dropped 14% — shift 10% of Instagram budget to TikTok Spark Ads.',
                        'Competitor outperforming on AI Creative keywords — adjust SEO biddings immediately.'
                      ].map((rec, i) => (
                        <div key={i} className="p-4 bg-white/10 border border-white/20 rounded-xl text-[11px] leading-relaxed italic text-[#E0E7FF]/80">
                          "{rec}"
                        </div>
                      ))}
                    </div>
                    <button className="w-full py-3 bg-[#C7D2FE] text-[#3730A3] text-[10px] font-black uppercase tracking-widest rounded-xl hover:opacity-90 transition-opacity">
                      Execute AI Strategy
                    </button>
                  </div>

                  <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-6 flex flex-col">
                    <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-[#E0E7FF]/70 mb-5">Intelligence Stream</h3>
                    <div className="space-y-3 flex-1 overflow-y-auto pr-1">
                      {[
                        'New data cluster in GCC Region identified',
                        'Brand sentiment spike detected +12%',
                        'Competitor ad spend increase flagged',
                        'TikTok trend velocity rising fast',
                        'New audience segment discovered',
                      ].map((item, i) => (
                        <div key={i} className="flex gap-3 text-[10px] font-mono border-b border-white/10 pb-3">
                          <span className="text-[#C7D2FE] shrink-0">14:0{i}:21</span>
                          <span className="text-[#E0E7FF]/60 italic">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
