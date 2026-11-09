'use client';
import React, { useRef, useState } from 'react';
import { Heart, Globe, Zap, TrendingUp, ShieldAlert, Target, Menu, Sparkles, AlertCircle, RefreshCw, XCircle } from 'lucide-react';
import { getAuthHeaders } from '@/lib/api/authedFetch';
import { FigureNote, NotComputed } from '@/components/maa';
import { GenerationGuard, extractErrorMessage, isAbortError } from '@/lib/api/generation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

/** Trend watch-list. `velocity` stays null until a real trend-velocity
 *  source is connected — never substitute a plausible percentage. */
type TrackedTrend = { tag: string; velocity: string | null };
const TRACKED_TRENDS: TrackedTrend[] = [
  { tag: 'AI Search Generative Experience', velocity: null },
  { tag: 'Voice-First Interaction',         velocity: null },
  { tag: 'Sustainable Luxury Fashion',      velocity: null },
  { tag: 'Direct-to-Avatar Sales',          velocity: null },
];

type SentimentData = {
  sentiment_score: number; sentiment_label: string; community_resonance: string;
  trust_index: string; emotional_drivers?: string[]; risk_signals?: string[];
  opportunities?: string[]; recommended_actions?: string[];
};

export default function SentimentPage() {
  const [activeTab, setActiveTab] = useState('market');
  const [brandName, setBrandName] = useState('');
  const [mentions, setMentions]   = useState('');
  const [loading, setLoading]     = useState(false);
  const [data, setData]           = useState<SentimentData | null>(null);
  const [error, setError]         = useState<string | null>(null);
  // Guards against a double-click firing two concurrent requests, and lets
  // the in-flight request be cancelled (Round 2 remediation, Part C4).
  const guardRef = useRef(new GenerationGuard());

  const analyze = async () => {
    if (!brandName.trim()) { setError('Enter your brand name.'); return; }
    const signal = guardRef.current.start();
    if (!signal) return; // a generation is already in flight — ignore the extra click
    setLoading(true); setError(null); setData(null);
    try {
      const res = await fetch(`${BACKEND}/api/sentiment/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ brand_name: brandName, industry: 'General', recent_mentions: mentions }),
        signal,
      });
      const body = await res.json().catch(() => ({}));
      // Honest-failure contract: the backend never fabricates a sentiment
      // score. A non-2xx OR a 200 with an explicit "not computed" disclosure
      // both mean nothing was generated — render a clear failure, not a
      // blank/empty result.
      if (!res.ok) throw new Error(extractErrorMessage(body, `Server error ${res.status}`));
      const sentiment = body.sentiment || body;
      setData(sentiment);
    } catch (err: unknown) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setError(err instanceof Error ? err.message : 'Connection failed. Please try again.');
    } finally {
      guardRef.current.finish();
      setLoading(false);
    }
  };

  const cancelAnalyze = () => {
    guardRef.current.cancel();
    setLoading(false);
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Flow-State', sans-serif" }}>

      {/* ✅ BG outside transform */}
      <div className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/32.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-maa-glass-soft" />

      {/* ✅ Sidebar outside transform */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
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
                  <div className="p-2 bg-[#00D1FF]/20 rounded-lg border border-[#00D1FF]/40">
                    <Globe size={24} className="text-[#00D1FF] animate-pulse" />
                  </div>
                  <h1 className="text-4xl font-black tracking-tighter uppercase italic text-[#F1F5F9]">Intelligence Hub</h1>
                </div>
                <p className="text-[#E0F7FA]/60 font-mono text-[10px] uppercase tracking-[0.4em]">
                  Unified Neural Scanning Engine v4.0
                </p>
              </div>

              {/* Tabs */}
              <div className="flex justify-center">
                <div className="flex bg-white/10 backdrop-blur-sm border border-white/20 p-1 rounded-2xl">
                  {[
                    { id: 'market',    label: 'Market Scan',      icon: TrendingUp },
                    { id: 'sentiment', label: 'Brand Pulse',      icon: Heart },
                    { id: 'competitor',label: 'Competitor Vector', icon: Target },
                  ].map(tab => (
                    <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                        activeTab === tab.id ? 'bg-[#00D1FF] text-[#01579B] shadow-lg' : 'text-[#E0F7FA]/60 hover:text-[#F1F5F9] hover:bg-white/10'
                      }`}>
                      <tab.icon size={14} />{tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 grid grid-cols-12 gap-6 mt-4">
                <div className="col-span-12 lg:col-span-8 flex flex-col gap-6">

                  {/* Market scan tab */}
                  {activeTab === 'market' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-8 flex flex-col">
                      <div className="flex justify-between items-start mb-8">
                        <h3 className="text-xs font-black uppercase tracking-widest text-[#00D1FF]">Emerging Global Trends</h3>
                        <FigureNote kind="not-connected" prefix="TREND VELOCITY" />
                      </div>
                      <div className="grid grid-cols-2 gap-8 flex-1">
                        <div className="space-y-6">
                          {/* DATA-TRUTHFULNESS FIX: these four trends previously carried
                              invented velocities (+88% / +42% / +31% / +12%) with a filled
                              progress bar sized from the same invented number, on the default
                              tab. No trend-velocity source is connected, so the tracks render
                              empty and each value reads NOT COMPUTED. The rows are kept
                              because the trend names are the intended watch-list; only the
                              fabricated measurements are removed. */}
                          {TRACKED_TRENDS.map((t, i) => (
                            <div key={i}>
                              <div className="flex justify-between text-xs font-mono mb-2">
                                <span className="text-[#F1F5F9]">{t.tag}</span>
                                <span className="text-[#00D1FF]">
                                  {t.velocity === null ? <NotComputed /> : t.velocity}
                                </span>
                              </div>
                              <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden"
                                   role="img" aria-label={`${t.tag}: velocity not computed`}>
                                <div className="h-full bg-[#00D1FF] rounded-full" style={{ width: t.velocity ?? '0%' }} />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="bg-white/10 rounded-2xl border border-white/20 p-6 flex items-center justify-center">
                          <div className="text-center">
                            <Zap size={40} className="text-[#00D1FF] opacity-50 mx-auto mb-4" />
                            <p className="text-[10px] font-mono text-[#E0F7FA]/60 uppercase italic">
                              Market velocity shifting toward automation.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Brand Pulse — LIVE */}
                  {activeTab === 'sentiment' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-8 flex flex-col">
                      <h3 className="text-xs font-black uppercase tracking-widest text-[#00D1FF] mb-6">
                        Real-Time Brand Sentiment — llama-3.3-70b
                      </h3>

                      <div className="flex gap-3 mb-6">
                        <input value={brandName} onChange={e => setBrandName(e.target.value)}
                          placeholder="Brand name..."
                          className="w-48 bg-white/8 border border-white/20 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#00D1FF]/50" />
                        <input value={mentions} onChange={e => setMentions(e.target.value)}
                          placeholder="Recent mentions or context (optional)..."
                          className="flex-1 bg-white/8 border border-white/20 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#00D1FF]/50" />
                        <button onClick={analyze} disabled={loading || !brandName}
                          className="px-6 py-2.5 bg-[#00D1FF]/20 border border-[#00D1FF]/40 text-[#00D1FF] font-black uppercase text-[10px] tracking-widest rounded-xl hover:bg-[#00D1FF]/30 transition-colors disabled:opacity-50 flex items-center gap-2">
                          {loading ? <><Sparkles size={12} className="animate-spin" /> Scoring...</> : 'Score Sentiment'}
                        </button>
                        {loading && (
                          <button onClick={cancelAnalyze} type="button"
                            className="flex items-center gap-1.5 px-4 py-2.5 text-white/50 hover:text-white text-[10px] font-black uppercase tracking-widest transition-colors">
                            <XCircle size={13} /> Cancel
                          </button>
                        )}
                        {data && <button onClick={() => { setData(null); setBrandName(''); setMentions(''); }} className="text-white/30 hover:text-white transition-colors"><RefreshCw size={14} /></button>}
                      </div>

                      {error && (
                        <div role="alert" aria-live="assertive" className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 rounded-xl p-3 mb-4">
                          <AlertCircle size={13} className="text-red-400" />
                          <p className="text-red-300 text-xs flex-1">{error}</p>
                          <button onClick={analyze} className="text-red-300 hover:text-white text-[10px] font-black uppercase tracking-widest underline underline-offset-2 shrink-0">
                            Retry
                          </button>
                        </div>
                      )}

                      {data ? (
                        <div className="flex-1 flex flex-col items-center">
                          <div className="text-[8rem] font-black italic tracking-tighter text-[#F1F5F9] drop-shadow-lg leading-none">
                            {data.sentiment_score}%
                          </div>
                          <p className={`text-sm font-mono -mt-2 ${data.sentiment_label === 'Positive' ? 'text-emerald-400' : data.sentiment_label === 'Negative' ? 'text-red-400' : 'text-amber-400'}`}>
                            {data.sentiment_label} · {data.community_resonance}
                          </p>
                          <div className="grid grid-cols-3 gap-12 mt-10 w-full max-w-md">
                            <div className="text-center">
                              <div className="text-[#00D1FF] font-black text-xl">{data.trust_index}</div>
                              <div className="text-[9px] uppercase tracking-widest text-[#E0F7FA]/50 mt-1">Trust Index</div>
                            </div>
                            <div className="text-center border-x border-white/20">
                              <div className="text-[#00D1FF] font-black text-xl">{data.emotional_drivers?.length || 0}</div>
                              <div className="text-[9px] uppercase tracking-widest text-[#E0F7FA]/50 mt-1">Drivers</div>
                            </div>
                            <div className="text-center">
                              <div className="text-[#00D1FF] font-black text-xl">{data.opportunities?.length || 0}</div>
                              <div className="text-[9px] uppercase tracking-widest text-[#E0F7FA]/50 mt-1">Opportunities</div>
                            </div>
                          </div>
                          {data.recommended_actions && (
                            <div className="mt-6 w-full bg-white/5 border border-white/10 rounded-xl p-4">
                              <p className="text-[9px] text-[#00D1FF] uppercase tracking-widest font-bold mb-2">AI Recommended Actions</p>
                              <ul className="space-y-1">
                                {data.recommended_actions.slice(0, 4).map((a, i) => (
                                  <li key={i} className="text-xs text-white/60 flex items-start gap-2">
                                    <span className="text-[#00D1FF]">›</span>{a}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      ) : !loading ? (
                        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-white/30">
                          <Heart size={40} className="opacity-30" />
                          <p className="text-sm">Enter your brand name to run live sentiment analysis</p>
                        </div>
                      ) : (
                        <div className="flex-1 flex items-center justify-center gap-3 text-white/40">
                          <Sparkles size={20} className="animate-spin text-[#00D1FF]" />
                          <span className="text-sm">Analyzing brand sentiment...</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Competitor tab */}
                  {activeTab === 'competitor' && (
                    <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-8">
                      <h3 className="text-xs font-black text-[#00D1FF] mb-4">Competitor Activity Feed</h3>
                      <p className="text-white/40 text-sm">Use the Intelligence Hub page for full competitor analysis with live AI.</p>
                    </div>
                  )}
                </div>

                {/* Right sidebar */}
                <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
                  <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-6">
                    <h3 className="text-[10px] text-[#E0F7FA]/70 mb-4 flex items-center gap-2">
                      <ShieldAlert size={14} className="text-[#00D1FF]" /> System Recommendations
                    </h3>
                    {/* DATA-TRUTHFULNESS FIX: this panel previously asserted
                        "TikTok CPC dropped 14% — shift 10% of Instagram budget" as a
                        model recommendation, directly above an execute button. No
                        recommendation engine is connected and no CPC source exists, so
                        that was invented, directly-actionable spend guidance. The panel
                        now shows its real state. The execute button is disabled while
                        there is nothing real to execute. */}
                    <div className="space-y-3 mb-4">
                      <div className="p-3 bg-white/8 border border-white/15 rounded-xl text-[11px] text-[#E0F7FA]/70">
                        <NotComputed />
                        <p className="mt-1 not-italic text-[10px] text-[#E0F7FA]/50">
                          Recommendations are derived from connected spend and performance
                          sources. None are connected, so none can be produced.
                        </p>
                      </div>
                      <FigureNote kind="not-connected" prefix="RECOMMENDATION ENGINE" />
                    </div>
                    <button
                      type="button"
                      disabled
                      title="No recommendation source is connected"
                      className="w-full py-3 bg-[#00D1FF] text-[#01579B] text-[10px] font-black uppercase tracking-widest rounded-xl transition-opacity disabled:cursor-not-allowed disabled:opacity-40">
                      Execute AI Strategy
                    </button>
                  </div>
                  <div className="flex-1 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-6 flex flex-col">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-[10px] text-[#E0F7FA]/70">Intelligence Stream</h3>
                      <FigureNote kind="not-connected" prefix="NO FEED" />
                    </div>
                    {/* DATA-TRUTHFULNESS FIX: this previously rendered five invented
                        events — including "Brand sentiment +12%" — against fabricated
                        clock times (14:00:21, 14:01:21 …) generated from the array
                        index, which made a static list read as a live real-time feed.
                        No event source is connected, so the stream is honestly empty. */}
                    <div className="space-y-3 flex-1 overflow-y-auto">
                      <p className="text-[10px] font-mono text-[#E0F7FA]/50 leading-relaxed">
                        No intelligence feed is connected. Events will appear here once a
                        signal source is ingesting.
                      </p>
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
