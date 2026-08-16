'use client';
import React, { useState, useEffect } from 'react';
import { Archive, Search, Calendar, TrendingUp, ChevronDown, ChevronUp, RefreshCw, Menu, Filter, Zap } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { MAA_CONSTANTS } from '@/lib/supabase';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Strategy  = { id: string; brand_name: string; strategy_data: Record<string, unknown>; created_at: string; };
type Campaign  = { id: string; name: string; platform: string; content: string; status: string; brand_id: string; timestamp: string; };

type Tab = 'strategies' | 'campaigns';

type SemanticResult = { id: string; source_table: string; source_id: string; content: string; rerank_score: number | null };

export default function ArchivePage() {
  const [tab, setTab]               = useState<Tab>('strategies');
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [campaigns, setCampaigns]   = useState<Campaign[]>([]);
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState('');
  const [expanded, setExpanded]     = useState<string | null>(null);

  // Day 3.3: semantic archive search + rerank
  const [semQuery, setSemQuery]         = useState('');
  const [semResults, setSemResults]     = useState<SemanticResult[]>([]);
  const [semLoading, setSemLoading]     = useState(false);
  const [reusedId, setReusedId]         = useState<string | null>(null);

  const runSemanticSearch = async () => {
    if (!semQuery.trim()) return;
    setSemLoading(true);
    try {
      const res = await fetch(`${MAA_CONSTANTS.BACKEND_URL}/api/archive/search`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: semQuery, match_count: 10, top_n: 5 }),
      });
      const data = await res.json();
      setSemResults(data.results || []);
    } catch { setSemResults([]); }
    setSemLoading(false);
  };

  const reuseAsContext = (r: SemanticResult) => {
    try {
      localStorage.setItem('maa_brand_context', r.content);
      setReusedId(r.id);
      setTimeout(() => setReusedId(null), 2000);
    } catch { /* localStorage unavailable — non-critical */ }
  };

  useEffect(() => { fetchAll(); }, []);

  const fetchAll = async () => {
    setLoading(true);
    const [strats, camps] = await Promise.all([
      supabase.from('strategies').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('campaigns').select('*').order('timestamp', { ascending: false }).limit(50),
    ]);
    setStrategies(strats.data || []);
    setCampaigns(camps.data || []);
    setLoading(false);
  };

  const filteredStrategies = strategies.filter(s =>
    s.brand_name?.toLowerCase().includes(search.toLowerCase()) ||
    JSON.stringify(s.strategy_data).toLowerCase().includes(search.toLowerCase())
  );
  const filteredCampaigns = campaigns.filter(c =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.platform?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Bio-Metric', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/18.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/55" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1300px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3 text-white">
                <Archive className="text-[#00D1FF]" /> Neural Memory Vault
              </h1>
              <p className="text-white/40 font-mono text-[10px] mt-1 tracking-widest uppercase">
                {strategies.length} Strategies · {campaigns.length} Campaigns Archived
              </p>
            </div>

            {/* Search + Controls */}
            <div className="flex items-center gap-4">
              <div className="flex-1 relative">
                <Search size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30" />
                <input type="text" value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="Search archives..."
                  className="w-full bg-white/8 border border-white/15 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#00D1FF]/40 transition-colors" />
              </div>
              <div className="flex bg-white/8 border border-white/15 rounded-xl p-1">
                {(['strategies', 'campaigns'] as Tab[]).map(t => (
                  <button key={t} onClick={() => setTab(t)}
                    className={`px-5 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
                      tab === t ? 'bg-[#00D1FF]/20 text-[#00D1FF] border border-[#00D1FF]/30' : 'text-white/40 hover:text-white'
                    }`}>
                    {t} ({t === 'strategies' ? strategies.length : campaigns.length})
                  </button>
                ))}
              </div>
              <button onClick={fetchAll}
                className="w-10 h-10 flex items-center justify-center bg-white/8 border border-white/15 rounded-xl text-white/40 hover:text-white transition-colors">
                <RefreshCw size={14} />
              </button>
            </div>

            {/* Day 3.3: Semantic search + rerank, with "reuse as context" */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
              <div className="flex items-center gap-3">
                <div className="flex-1 relative">
                  <Zap size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#00D1FF]/60" />
                  <input type="text" value={semQuery} onChange={e => setSemQuery(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && runSemanticSearch()}
                    placeholder="Semantic search across strategies, campaigns, personas, intelligence..."
                    className="w-full bg-white/8 border border-white/15 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#00D1FF]/40 transition-colors" />
                </div>
                <button onClick={runSemanticSearch} disabled={semLoading}
                  className="px-5 py-2.5 rounded-xl bg-[#00D1FF]/20 border border-[#00D1FF]/30 text-[#00D1FF] text-[10px] font-black uppercase tracking-widest hover:bg-[#00D1FF]/30 transition-colors disabled:opacity-40">
                  {semLoading ? 'Searching...' : 'Search'}
                </button>
              </div>
              {semResults.length > 0 && (
                <div className="mt-4 space-y-2">
                  {semResults.map(r => (
                    <div key={r.id} className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-xl p-3">
                      <div className="flex-1 min-w-0">
                        <span className="text-[9px] font-mono text-[#00D1FF] uppercase mr-2">{r.source_table}</span>
                        <span className="text-xs text-white/60 truncate">{r.content?.slice(0, 140)}</span>
                      </div>
                      <button onClick={() => reuseAsContext(r)}
                        className={`shrink-0 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest border transition-colors ${
                          reusedId === r.id
                            ? 'bg-emerald-400/20 border-emerald-400/30 text-emerald-400'
                            : 'bg-white/8 border-white/15 text-white/50 hover:text-white hover:border-[#00D1FF]/30'
                        }`}>
                        {reusedId === r.id ? 'Reused ✓' : 'Reuse as Context'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Content */}
            {loading ? (
              <div className="flex items-center justify-center h-64 gap-3 text-white/40">
                <RefreshCw size={18} className="animate-spin" /> Loading archive...
              </div>
            ) : tab === 'strategies' ? (
              <div className="grid grid-cols-1 gap-4">
                {filteredStrategies.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 gap-3 text-white/30">
                    <Archive size={36} />
                    <p className="text-sm">No strategies archived yet.</p>
                  </div>
                ) : filteredStrategies.map(s => {
                  const d = s.strategy_data;
                  const isExp = expanded === s.id;
                  return (
                    <div key={s.id} onClick={() => setExpanded(isExp ? null : s.id)}
                      className="bg-white/5 border border-white/10 rounded-2xl p-6 cursor-pointer hover:bg-white/8 hover:border-[#00D1FF]/20 transition-all">
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-3 mb-2">
                            <h3 className="font-black text-white text-sm uppercase tracking-wide">{s.brand_name}</h3>
                            <span className="text-[9px] font-mono text-[#00D1FF] bg-[#00D1FF]/10 border border-[#00D1FF]/20 px-2 py-0.5 rounded-full">
                              {d.strategy_title as string || 'Strategy'}
                            </span>
                          </div>
                          <p className="text-xs text-white/50 leading-relaxed line-clamp-2">
                            {d.executive_summary as string || 'No summary available'}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2 ml-4 shrink-0">
                          <span className="text-[9px] font-mono text-white/25">
                            {new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </span>
                          {isExp ? <ChevronUp size={14} className="text-white/30" /> : <ChevronDown size={14} className="text-white/30" />}
                        </div>
                      </div>

                      {isExp && (
                        <div className="mt-5 pt-5 border-t border-white/10 space-y-4">
                          {/* KPIs */}
                          {Boolean(d.kpi_targets) && (
                            <div>
                              <p className="text-[9px] text-[#00D1FF] uppercase tracking-widest font-bold mb-2">KPI Targets</p>
                              <div className="grid grid-cols-4 gap-2">
                                {Object.entries(d.kpi_targets as Record<string, string>).map(([k, v]) => (
                                  <div key={k} className="bg-white/5 border border-white/10 rounded-lg p-2 text-center">
                                    <p className="text-[8px] text-white/30 uppercase">{k.replace(/_/g, ' ')}</p>
                                    <p className="text-[11px] font-black text-[#00D1FF] mt-0.5">{String(v)}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {/* Channels */}
                          {Array.isArray(d.channels) && (
                            <div>
                              <p className="text-[9px] text-[#00D1FF] uppercase tracking-widest font-bold mb-2">Channels</p>
                              <div className="flex flex-wrap gap-2">
                                {(d.channels as Array<Record<string, unknown>>).map((ch, i) => (
                                  <span key={i} className="bg-white/5 border border-white/10 rounded-lg px-3 py-1 text-[10px] text-white/60">
                                    {ch.channel as string} — {(ch.budget_percent as number)}%
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredCampaigns.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 gap-3 text-white/30">
                    <Zap size={36} />
                    <p className="text-sm">No campaigns archived yet.</p>
                  </div>
                ) : filteredCampaigns.map(c => (
                  <div key={c.id} className="bg-white/5 border border-white/10 rounded-xl p-5 flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-[#00D1FF]/10 border border-[#00D1FF]/20 flex items-center justify-center shrink-0">
                      <Zap size={16} className="text-[#00D1FF]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black text-white uppercase tracking-wide">{c.name || c.platform}</p>
                      <p className="text-xs text-white/40 mt-0.5 truncate">{c.content?.slice(0, 100)}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        c.status === 'SUCCESS' ? 'bg-emerald-400/10 text-emerald-400' : 'bg-white/10 text-white/40'
                      }`}>{c.status}</span>
                      <span className="text-[9px] font-mono text-white/25">
                        {c.timestamp ? new Date(c.timestamp).toLocaleDateString() : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
