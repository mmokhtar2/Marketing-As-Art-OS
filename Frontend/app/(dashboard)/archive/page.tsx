'use client';
import React, { useState, useEffect } from 'react';
import { Archive, Search, ChevronDown, ChevronUp, RefreshCw, Zap } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { MAA_CONSTANTS } from '@/lib/supabase';
import {
  ScreenHeader,
  MaaCard,
  MaaButton,
  MetricWall,
  FigureNote,
  type MetricCellData,
} from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';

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
  const [semError, setSemError]         = useState<string | null>(null);
  const [semLoading, setSemLoading]     = useState(false);
  const [reusedId, setReusedId]         = useState<string | null>(null);

  const runSemanticSearch = async () => {
    if (!semQuery.trim()) return;
    setSemError(null);
    setSemLoading(true);
    try {
      // SILENT FAILURE (2026-09-14). /api/archive/search does not exist in the
      // backend — a grep across every .py file finds no matching route, and a
      // live request returns 404 {"detail":"Not Found"}. The old code called
      // res.json() without checking res.ok, read `results` off the 404 body,
      // got undefined, and rendered an empty list. A search that CANNOT work
      // was indistinguishable from a search that found nothing.
      //
      // Semantic retrieval is deliberately not in V1 (pgvector stays dormant;
      // no runtime vector search), so the honest answer is to say the feature
      // is unavailable rather than to keep returning silent empties.
      const res = await authedFetch(`${MAA_CONSTANTS.BACKEND_URL}/api/archive/search`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: semQuery, match_count: 10, top_n: 5 }),
      });
      if (!res.ok) {
        setSemResults([]);
        setSemError(
          res.status === 404
            ? 'Semantic search is not available: no search endpoint is deployed. This is not an empty result — nothing was searched.'
            : `Search failed (${res.status}).`,
        );
        return;
      }
      const data = await res.json();
      setSemResults(Array.isArray(data.results) ? data.results : []);
      setSemError(null);
    } catch (e) {
      setSemResults([]);
      setSemError(e instanceof Error ? e.message : 'Could not reach the backend.');
    }
    setSemLoading(false);
  };

  const reuseAsContext = (r: SemanticResult) => {
    try {
      localStorage.setItem('maa_brand_context', r.content);
      setReusedId(r.id);
      setTimeout(() => setReusedId(null), 2000);
    } catch { /* localStorage unavailable — non-critical */ }
  };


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

  useEffect(() => { fetchAll(); }, []);

  const filteredStrategies = strategies.filter(s =>
    s.brand_name?.toLowerCase().includes(search.toLowerCase()) ||
    JSON.stringify(s.strategy_data).toLowerCase().includes(search.toLowerCase())
  );
  const filteredCampaigns = campaigns.filter(c =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.platform?.toLowerCase().includes(search.toLowerCase())
  );

  // Three memory layers. Counts 1 and 2 are real row counts from Supabase
  // (capped at the 50-row query limit). Layer 3's index size has no endpoint,
  // so it renders NotComputed rather than a guess.
  const layerCells: MetricCellData[] = [
    {
      label: 'Layer 1 · Strategy memory',
      value: String(strategies.length),
      caption: 'Strategy versions retrieved from Supabase (latest 50).',
    },
    {
      label: 'Layer 2 · Campaign memory',
      value: String(campaigns.length),
      caption: 'Archived campaign records retrieved from Supabase (latest 50).',
    },
    {
      label: 'Layer 3 · Semantic index',
      value: null,
      caption: 'Retrieval is live, but the index does not expose a size.',
      note: 'not-computed',
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1300px] flex-col gap-6">

        {/* ── Header ── */}
        <ScreenHeader
          system="MEMORY SYSTEM"
          route="/archive"
          title="Neural Memory Vault"
          status={
            loading
              ? { text: 'LOADING ARCHIVE', tone: 'warning' }
              : { text: `${strategies.length} STRATEGIES · ${campaigns.length} CAMPAIGNS`, tone: 'success' }
          }
        />

        {/* ── Three-layer summary ── */}
        <MetricWall cells={layerCells} columns={3} />

        {/* ── Filter + tabs ── */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-[240px] flex-1">
            <label
              htmlFor="archive-filter"
              className="mb-2 block font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
            >
              Filter loaded archive
            </label>
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-[42px] text-maa-38"
            />
            <input
              id="archive-filter"
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search archives..."
              className="maa-field w-full py-3 pl-10 pr-4 text-sm outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="Archive category"
            className="inline-flex items-center rounded-maa-chip border border-maa p-0.5"
          >
            {(['strategies', 'campaigns'] as Tab[]).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                aria-pressed={tab === t}
                className={`maa-focus rounded-[6px] px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                  tab === t
                    ? 'bg-[rgba(232,176,75,0.16)] text-maa-accent-label'
                    : 'text-maa-45 hover:text-maa-72'
                }`}
              >
                {t} ({t === 'strategies' ? strategies.length : campaigns.length})
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={fetchAll}
            aria-label="Reload archive"
            className="maa-focus flex h-10 w-10 items-center justify-center rounded-maa-control border border-maa text-maa-45 transition-colors hover:text-maa-accent-label"
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </div>

        {/* ── Day 3.3: Semantic retrieval (live) ── */}
        <MaaCard className="flex flex-col gap-4">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            Retrieval
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="relative min-w-[260px] flex-1">
              <label
                htmlFor="archive-semantic-query"
                className="mb-2 block font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
              >
                Semantic search across memory
              </label>
              <Zap
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-[42px] text-maa-accent-label"
              />
              <input
                id="archive-semantic-query"
                type="text"
                value={semQuery}
                onChange={e => setSemQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && runSemanticSearch()}
                placeholder="Semantic search across strategies, campaigns, personas, intelligence..."
                className="maa-field w-full py-3 pl-10 pr-4 text-sm outline-none"
              />
            </div>
            <MaaButton onClick={runSemanticSearch} disabled={semLoading}>
              {semLoading ? 'Searching…' : 'Search'}
            </MaaButton>
          </div>

          {semError && (
            <div
              role="alert"
              className="mt-3 rounded-maa-card border border-maa-warning bg-[rgba(220,80,80,0.08)] px-4 py-3"
            >
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-warning">
                Search unavailable
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-maa-72">{semError}</p>
            </div>
          )}

          {semResults.length > 0 && (
            <ul className="flex flex-col gap-2">
              {semResults.map(r => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 rounded-maa-control border border-maa bg-maa-cell p-3"
                >
                  <div className="min-w-0 flex-1">
                    <span className="mr-2 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                      {r.source_table}
                    </span>
                    <span className="text-[12px] text-maa-62">{r.content?.slice(0, 140)}</span>
                  </div>
                  <MaaButton
                    variant={reusedId === r.id ? 'cta' : 'ghost'}
                    size="sm"
                    onClick={() => reuseAsContext(r)}
                    className="shrink-0"
                  >
                    {reusedId === r.id ? 'Reused ✓' : 'Reuse as context'}
                  </MaaButton>
                </li>
              ))}
            </ul>
          )}
        </MaaCard>

        {/* ── Archive content ── */}
        {loading ? (
          <div className="flex h-64 items-center justify-center gap-3 text-maa-45">
            <RefreshCw size={18} className="animate-spin" aria-hidden="true" /> Loading archive…
          </div>
        ) : tab === 'strategies' ? (
          <ul className="grid grid-cols-1 gap-3.5">
            {filteredStrategies.length === 0 ? (
              <li className="flex h-48 flex-col items-center justify-center gap-3 text-maa-38">
                <Archive size={32} aria-hidden="true" />
                <p className="text-[13px]">No strategies archived yet.</p>
              </li>
            ) : filteredStrategies.map(s => {
              const d = s.strategy_data;
              const isExp = expanded === s.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setExpanded(isExp ? null : s.id)}
                    aria-expanded={isExp}
                    className="maa-focus maa-lift block w-full rounded-maa-card border border-maa bg-[rgba(255,255,255,0.02)] p-6 text-left"
                  >
                    <span className="flex items-start justify-between gap-4">
                      <span className="min-w-0 flex-1">
                        <span className="mb-2 flex flex-wrap items-center gap-3">
                          <span className="font-sora text-[14px] text-white">{s.brand_name}</span>
                          <span className="rounded-maa-chip border border-maa-accent bg-[rgba(232,176,75,0.08)] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                            {d.strategy_title as string || 'Strategy'}
                          </span>
                        </span>
                        <span className="line-clamp-2 block text-[12px] leading-relaxed text-maa-55">
                          {d.executive_summary as string || 'No summary available'}
                        </span>
                      </span>
                      <span className="ml-4 flex shrink-0 flex-col items-end gap-2">
                        <span className="font-mono text-[9px] text-maa-38">
                          {new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                        {isExp
                          ? <ChevronUp size={14} className="text-maa-38" aria-hidden="true" />
                          : <ChevronDown size={14} className="text-maa-38" aria-hidden="true" />}
                      </span>
                    </span>

                    {isExp && (
                      <span className="mt-5 block border-t border-maa pt-5">
                        {/* KPIs */}
                        {Boolean(d.kpi_targets) && (
                          <span className="block">
                            <span className="mb-2 block font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                              KPI targets
                            </span>
                            <span className="grid grid-cols-4 gap-2 maa-md:grid-cols-2">
                              {Object.entries(d.kpi_targets as Record<string, string>).map(([k, v]) => (
                                <span key={k} className="block rounded-maa-control border border-maa bg-maa-cell p-2 text-center">
                                  <span className="block font-mono text-[8px] uppercase tracking-[0.16em] text-maa-38">
                                    {k.replace(/_/g, ' ')}
                                  </span>
                                  <span className="mt-0.5 block font-mono text-[11px] text-maa-accent-label">{String(v)}</span>
                                </span>
                              ))}
                            </span>
                          </span>
                        )}
                        {/* Channels */}
                        {Array.isArray(d.channels) && (
                          <span className="mt-4 block">
                            <span className="mb-2 block font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                              Channels
                            </span>
                            <span className="flex flex-wrap gap-2">
                              {(d.channels as Array<Record<string, unknown>>).map((ch, i) => (
                                <span key={i} className="rounded-maa-chip border border-maa bg-maa-cell px-3 py-1 text-[11px] text-maa-62">
                                  {ch.channel as string} — {(ch.budget_percent as number)}%
                                </span>
                              ))}
                            </span>
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="grid grid-cols-1 gap-3">
            {filteredCampaigns.length === 0 ? (
              <li className="flex h-48 flex-col items-center justify-center gap-3 text-maa-38">
                <Zap size={32} aria-hidden="true" />
                <p className="text-[13px]">No campaigns archived yet.</p>
              </li>
            ) : filteredCampaigns.map(c => (
              <li key={c.id} className="flex items-center gap-4 rounded-maa-card border border-maa bg-[rgba(255,255,255,0.02)] p-5">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-maa-control border border-maa-accent bg-[rgba(232,176,75,0.08)]"
                >
                  <Zap size={16} className="text-maa-accent-label" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-sora text-[13px] text-white">{c.name || c.platform}</p>
                  <p className="mt-0.5 truncate text-[12px] text-maa-45">{c.content?.slice(0, 100)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`rounded-maa-chip px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${
                    c.status === 'SUCCESS'
                      ? 'bg-[rgba(74,222,128,0.10)] text-maa-success'
                      : 'bg-maa-cell text-maa-45'
                  }`}>{c.status}</span>
                  <span className="font-mono text-[9px] text-maa-38">
                    {c.timestamp ? new Date(c.timestamp).toLocaleDateString() : ''}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* ── Retention note ── */}
        <MaaCard className="flex flex-col gap-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            Retention
          </p>
          <p className="text-[12px] leading-relaxed text-maa-55">
            Strategy and campaign memory are read from Supabase, most recent 50 records per
            layer. No retention or expiry policy is published by any endpoint this screen
            reads, so none is stated here.
          </p>
          <FigureNote kind="not-connected" className="self-start" />
        </MaaCard>

      </div>
    </div>
  );
}
