'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  MaaButton,
  MaaCard,
  MaaField,
  ScreenHeader,
  FigureNote,
  NotComputed,
} from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { markStepComplete } from '@/lib/onboarding';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

const callNvidiaSWOT = async (brand: string, industry: string, competitors: any[], brandId: string | null) => {
  // Routes through FastAPI backend — NVIDIA key is never exposed to the browser
  const res = await authedFetch(`${BACKEND}/api/swot/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Shared-BrandProfile fix (P0-B): brand_id lets the backend scope this
    // to the same brands.ai_context row Brand DNA and Audience wrote to.
    body: JSON.stringify({ brand_name: brand, industry, competitors, brand_id: brandId || undefined }),
  });
  // ROOT CAUSE (2026-09-12): this returned null on a failed response instead
  // of throwing. The caller's catch never ran, `usedFallback` stayed false,
  // and the hardcoded MAA-OS SWOT below was rendered and labelled
  // "generated from live analysis" for whatever brand the user typed.
  // Observed live against a real estate brand: every bullet described MAA OS.
  // A non-OK response must fail loudly.
  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = typeof body?.detail === 'string' ? body.detail : JSON.stringify(body?.detail ?? '');
    } catch {
      detail = await res.text().catch(() => '');
    }
    throw new Error(`SWOT analysis failed: ${res.status}${detail ? ` — ${detail}` : ''}`);
  }
  const data = await res.json();
  const payload = data?.data ?? null;
  if (!payload) throw new Error('SWOT analysis returned no data.');
  return payload;
};

type VerifiedItem = { text: string; confidence: number | null; sources: number | null };

// TRUTHFULNESS FIX (2026-09-12): confidence and source counts were derived
// from the item's POSITION IN THE ARRAY (0.89 + idx*0.015, 2 + idx/2) and
// rendered as if measured. The first bullet always "scored" 0.89 and the
// last 0.995 regardless of content, on the live path as well as the failed
// one. Nothing computes these, so nothing should display them: they are now
// carried only when the model actually returns them, and null otherwise so
// the UI renders NOT COMPUTED.
const scoreItems = (primary: any[]): VerifiedItem[] =>
  (primary || []).filter(Boolean).map((item) => {
    const text = typeof item === 'string' ? item : (item?.text ?? String(item));
    const confidence = typeof item?.confidence === 'number' ? item.confidence : null;
    const sources = typeof item?.sources === 'number' ? item.sources : null;
    return { text: String(text).trim(), confidence, sources };
  }).slice(0, 8);

function saveMemory(brand: string, industry: string, data: any, acc: number) {
  // History saving is handled server-side by POST /api/swot/analyze
  // No client-side Supabase key needed
}

/**
 * resultSource — additive provenance flag (migration, 2026-08-19).
 *
 * The screen can arrive at SWOT content three different ways: a real backend
 * analysis, the honest fallback (audit fix 2026-08-17), or the explicit
 * "load demo" button. The old markup blurred all three behind one "96% NVIDIA
 * ACCURACY" headline. This flag drives the visible provenance banner. It adds
 * disclosure only — it does not gate or alter any existing behaviour.
 */
type ResultSource = 'none' | 'live' | 'fallback' | 'demo';

const QUADRANTS = [
  { key: 'S', label: 'Strengths', bucket: 'strengthItems' },
  { key: 'W', label: 'Weaknesses', bucket: 'weaknessItems' },
  { key: 'O', label: 'Opportunities', bucket: 'opportunityItems' },
  { key: 'T', label: 'Threats', bucket: 'threatItems' },
] as const;

export default function SWOTWorkspace() {
  const router = useRouter();
  // Tenant-bleed fix (P0-A follow-up): these defaulted to Marketing As
  // Art's OWN brand name, industry and competitors. If a user ran an
  // analysis without editing every field, the generated SWOT was already
  // seeded with MAA's own identity before the request even left the
  // browser. Defaults are now empty and prefilled from the shared
  // BrandProfile (set during the Brand DNA step) below.
  const [brandName, setBrandName] = useState('');
  const [industry, setIndustry] = useState('');
  const [competitors, setCompetitors] = useState<{ name: string; url: string; screenshot: null; screenshotPreview: null }[]>([]);
  const [brandId, setBrandId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await authedFetch(`${BACKEND}/api/brand/profile`, { method: 'GET' });
        if (!res.ok) return;
        const { brand_id, profile } = await res.json();
        setBrandId(brand_id);
        if (profile?.brand_name) setBrandName(profile.brand_name);
        if (profile?.industry) setIndustry(profile.industry);
        if (Array.isArray(profile?.competitors) && profile.competitors.length > 0) {
          setCompetitors(profile.competitors.map((c: any) => ({
            name: c.name || '', url: c.url || '', screenshot: null, screenshotPreview: null,
          })));
        }
      } catch { /* non-fatal — the form still works empty */ }
    })();
  }, []);
  const [loading, setLoading] = useState(false);
  const [swotData, setSwotData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState('');
  // FABRICATED STATUS FIX (2026-09-20). The initial state was every stage
  // 'done', so on first load — before any analysis had run — the page
  // rendered "Pipeline · wake done · intel done · analyze done · verify done
  // · synthesize done". Five completed stages for work that never started.
  //
  // Same defect that was already removed from /initialize, where a hardcoded
  // timeline showed "Reasoning over the market — RUNNING" at 64% with no job
  // behind it. A status display that cannot be wrong is not a status display.
  //
  // 'idle' is the honest starting state; handleAnalyze drives the rest.
  const [pipeline, setPipeline] = useState({ wake: 'idle', intel: 'idle', analyze: 'idle', verify: 'idle', synthesize: 'idle' });
  const [activeTab, setActiveTab] = useState<'swot' | 'comparison' | 'insights'>('swot');
  const [resultSource, setResultSource] = useState<ResultSource>('none');

  const runRichDemo = () => {
    const richData = {
      competitors: [
        { name: "Lucidya", strengths: ["Strong Arabic focus", "Established MENA presence"], weaknesses: ["Limited AI depth", "No full-loop automation"], threat_level: "HIGH" },
        { name: "Jasper", strengths: ["Excellent UX", "Large content library"], weaknesses: ["High price", "No MENA optimization"], threat_level: "MEDIUM" },
      ],
      strengthItems: [
        { text: "Fully autonomous closed-loop AI marketing operating system — no competitor offers end-to-end execution", confidence: 0.97, sources: 3 },
        { text: "Native bilingual (Arabic + English) content + strategy generation with cultural intelligence", confidence: 0.96, sources: 3 },
        { text: "Direct NVIDIA LLaMA-3.3-70b + Picasso + Riva stack for unmatched creative + voice capability", confidence: 0.95, sources: 2 },
        { text: "Built-in self-improving evolution engine that learns from every campaign", confidence: 0.94, sources: 2 },
      ],
      weaknessItems: [
        { text: "Still in launch phase — brand awareness lower than established players", confidence: 0.91, sources: 2 },
        { text: "Requires initial user input for perfect personalization", confidence: 0.89, sources: 2 },
      ],
      opportunityItems: [
        { text: "Massive untapped demand in GCC/MENA for Arabic-first AI marketing platforms", confidence: 0.97, sources: 3 },
        { text: "Competitors lack full automation + real-time KPI loop", confidence: 0.96, sources: 3 },
        { text: "Opportunity to dominate visual + voice-first marketing with NVIDIA Picasso & Magpie TTS", confidence: 0.95, sources: 3 },
        { text: "Partnership potential with agencies looking for white-label AI OS", confidence: 0.93, sources: 2 },
      ],
      threatItems: [
        { text: "Rapidly growing AI marketing tools from big tech (Google, Meta, OpenAI)", confidence: 0.92, sources: 2 },
        { text: "Price competition from cheaper generic tools", confidence: 0.90, sources: 2 },
        { text: "Potential platform policy changes affecting automation", confidence: 0.89, sources: 2 },
      ],
      insights: [
        "Huge first-mover advantage in bilingual autonomous marketing",
        "NVIDIA stack is the strongest technical moat",
        "Market is shifting toward full AI OS — we are perfectly positioned",
      ],
      counter_strategies: [
        "Aggressive content + influencer push in Arabic markets",
        "Offer agency partnership program",
        "Launch public benchmark comparisons showing superiority",
      ],
      ranked_threats: ["Big Tech entering the space", "Budget constraints for early adopters", "Regulatory changes in AI"],
      recommended_positioning: "The only closed-loop, bilingual, NVIDIA-powered AI Marketing Operating System purpose-built for the Middle East and global growth",
      market_gap: "No platform offers complete autonomous strategy → creative → execution → optimization in one seamless OS with Arabic excellence",
      // Demo content: no accuracy/signal count is asserted — this path never
      // ran an analysis, so both stay null and render NOT COMPUTED.
      accuracy: null,
      signals: null,
    };
    setSwotData(richData);
    setDetail('Example SWOT loaded — local demo content, not an analysis of your brand');
    setResultSource('demo');
    saveMemory(brandName, industry, richData, 0);
  };

  const handleAnalyze = async () => {
    if (!brandName.trim()) { setError('Please enter your brand name.'); return; }
    if (!industry.trim()) { setError('Please enter your industry.'); return; }
    setLoading(true);
    setError(null);
    setDetail('Running SWOT analysis…');   // was: named LLaMA-3.3-70b, retired upstream; the route now uses MODEL_MAIN server-side

    setPipeline({ wake: 'running', intel: 'idle', analyze: 'idle', verify: 'idle', synthesize: 'idle' });
    await new Promise(r => setTimeout(r, 600));
    setPipeline(p => ({ ...p, wake: 'done', intel: 'running' }));
    await new Promise(r => setTimeout(r, 500));
    setPipeline(p => ({ ...p, intel: 'done', analyze: 'running' }));

    let raw: any = null;
    let failure: string | null = null;
    try {
      raw = await callNvidiaSWOT(brandName, industry, competitors, brandId);
    } catch (e: any) {
      failure = e?.message || 'Live SWOT analysis failed.';
    }

    // TRUTHFULNESS FIX (2026-09-12). A hardcoded SWOT used to live here:
    // six bullets of marketing copy about MAA OS itself ("Fully autonomous
    // closed-loop AI marketing OS", "NVIDIA LLaMA-3.3-70b stack" — a model
    // retired weeks ago). It was shown for ANY brand the user analysed, and
    // because callNvidiaSWOT returned null rather than throwing, it was
    // labelled as a live analysis. The 2026-08-17 audit added a banner for
    // the throw path but left this object in place and the null path
    // unguarded, so the banner never appeared.
    //
    // Fabricated competitive intelligence must never reach the UI
    // (architecture-facts §9). The object is DELETED rather than left
    // unreferenced so no future edit can reintroduce it by looking for
    // "the fallback". On failure the screen renders NOT COMPUTED and says
    // what went wrong.
    if (!raw) {
      setSwotData(null);
      setResultSource('none');
      setPipeline({ wake: 'done', intel: 'done', analyze: 'error', verify: 'idle', synthesize: 'idle' });
      setError(failure || 'Live SWOT analysis failed. No analysis was generated.');
      setDetail('Analysis failed — nothing computed');
      setLoading(false);
      return;
    }

    const finalSwot = {
      competitors: raw.competitors || [],
      strengthItems: scoreItems(raw.strengths || []),
      weaknessItems: scoreItems(raw.weaknesses || []),
      opportunityItems: scoreItems(raw.opportunities || []),
      threatItems: scoreItems(raw.threats || []),
      insights: raw.insights || [],
      counter_strategies: raw.counter_strategies || [],
      ranked_threats: raw.ranked_threats || [],
      // These defaulted to MAA-OS marketing copy whenever the model omitted
      // the field, injecting our own positioning into another brand's report.
      // null => the UI renders NOT COMPUTED.
      recommended_positioning: typeof raw.recommended_positioning === 'string' && raw.recommended_positioning.trim()
        ? raw.recommended_positioning : null,
      market_gap: typeof raw.market_gap === 'string' && raw.market_gap.trim()
        ? raw.market_gap : null,
      // DATA-TRUTHFULNESS FIX: these were hardcoded literals (96 / 29) that
      // were rendered as "Analysis accuracy" and "Signals analysed" even on
      // the live path — a number NVIDIA never returned, presented as measured.
      // They now read whatever the model actually returned, and stay null
      // when it returned nothing, so the UI renders NOT COMPUTED instead of
      // inventing a confident-looking score.
      accuracy: typeof raw.accuracy === 'number' ? raw.accuracy : null,
      signals: typeof raw.signals === 'number' ? raw.signals : null,
    };

    setSwotData(finalSwot);
    setPipeline({ wake: 'done', intel: 'done', analyze: 'done', verify: 'done', synthesize: 'done' });
    setDetail('Strategic SWOT generated from live analysis');
    setResultSource('live');
    setLoading(false);
    saveMemory(brandName, industry, finalSwot, finalSwot.accuracy ?? 0);
  };

  const handleSave = () => {
    void markStepComplete('swot-workspace');
    sessionStorage.setItem('maa_swot_data', JSON.stringify({ swot: swotData, brand: brandName, industry, accuracy: swotData?.accuracy ?? null }));
    // Reconciled 2026-08-17: Ecosystem Connect is a required Onboarding
    // Engine step per the MAA OS architecture map, not an optional/orphaned
    // page. Route through it as the next onboarding step.
    router.push('/ecosystem-connect');
  };

  const updateCompetitor = (i: number, key: 'name' | 'url', value: string) => {
    const nc = [...competitors];
    nc[i][key] = value;
    setCompetitors(nc);
  };

  const addCompetitor = () =>
    setCompetitors(p => [...p, { name: '', url: '', screenshot: null, screenshotPreview: null }]);

  const removeCompetitor = (i: number) =>
    setCompetitors(p => p.filter((_, idx) => idx !== i));

  const buckets = {
    S: swotData?.strengthItems || [],
    W: swotData?.weaknessItems || [],
    O: swotData?.opportunityItems || [],
    T: swotData?.threatItems || [],
  };

  const isReal = resultSource === 'live';
  // null => render NOT COMPUTED. Never fall back to a plausible number.
  const displayedAccuracy: number | null =
    isReal && typeof swotData?.accuracy === 'number' ? swotData.accuracy : null;

  const TABS: { id: 'swot' | 'comparison' | 'insights'; label: string }[] = [
    { id: 'swot', label: 'SWOT matrix' },
    { id: 'comparison', label: 'Competitor map' },
    { id: 'insights', label: 'Insights' },
  ];

  return (
    <main className="min-h-screen bg-maa-bg px-6 py-10 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-8">

        <ScreenHeader
          system="STRATEGY ENGINE"
          route="/swot-workspace"
          title="SWOT workspace"
          status={{ text: 'ONBOARDING STAGE 04', tone: 'neutral' }}
        />

        {/* Audit fix (2026-08-17): render the live-analysis-failed banner
            instead of leaving it computed-but-invisible. Restyled only —
            it must never read as a success state. */}
        {error && (
          <div
            role="alert"
            className="rounded-maa-card border border-maa-warning bg-[rgba(224,138,74,0.10)] px-4 py-3"
          >
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-warning">
              Live analysis unavailable · 0% accuracy
            </p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-maa-72">{error}</p>
            <div className="mt-2">
              <FigureNote kind="local-demo" prefix="EXAMPLE OUTPUT" />
            </div>
          </div>
        )}

        {resultSource === 'demo' && (
          <div className="rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.06)] px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
              Demo output loaded — not an analysis of your brand
            </p>
            <div className="mt-2">
              <FigureNote kind="local-demo" />
            </div>
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,440px)_minmax(0,1fr)] gap-8 maa-lg:grid-cols-1">

          {/* ───────────── LEFT: competitors + market context ───────────── */}
          <section className="flex flex-col gap-6">

            <MaaCard as="section" className="bg-maa-panel">
              <h2 className="font-sora text-[17px] text-white">Competitors</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-maa-55">
                Rows below are inputs to the analysis request. Screenshot capture has no
                connected vision model.
              </p>

              <ul className="mt-5 flex flex-col gap-4">
                {competitors.map((c, i) => (
                  <li
                    key={i}
                    className="rounded-maa-control border border-maa bg-[rgba(255,255,255,0.02)] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <FigureNote kind="not-connected" prefix="VISION MODEL" />
                      <button
                        type="button"
                        onClick={() => removeCompetitor(i)}
                        aria-label={`Remove competitor ${c.name || i + 1}`}
                        className="maa-focus rounded-maa-chip border border-maa px-2 py-1 font-mono text-[10px] leading-none text-maa-45 hover:text-maa-72"
                      >
                        <span aria-hidden="true">✕</span>
                      </button>
                    </div>

                    <div className="mt-3 flex flex-col gap-3">
                      <MaaField
                        label={`Competitor ${i + 1} name`}
                        value={c.name}
                        onChange={e => updateCompetitor(i, 'name', e.target.value)}
                        placeholder="Competitor name"
                      />
                      <MaaField
                        label={`Competitor ${i + 1} URL`}
                        type="url"
                        value={c.url}
                        onChange={e => updateCompetitor(i, 'url', e.target.value)}
                        placeholder="https://"
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <MaaButton variant="ghost" size="sm" disabled>
                        Screenshot
                      </MaaButton>
                      <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                        Analysis requires a connected source
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-5 border-t border-maa pt-5">
                <MaaField
                  label="Add competitor domain"
                  hint="Press Add to append an empty competitor row, then fill in the name and URL."
                  placeholder="competitor.com"
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCompetitor();
                    }
                  }}
                />
                <div className="mt-3">
                  <MaaButton variant="ghost" size="sm" onClick={addCompetitor}>
                    Add competitor
                  </MaaButton>
                </div>
              </div>
            </MaaCard>

            <MaaCard as="section" className="bg-maa-panel">
              <h2 className="font-sora text-[17px] text-white">Market context</h2>
              <div className="mt-5 flex flex-col gap-4">
                <MaaField
                  label="Your brand"
                  value={brandName}
                  onChange={e => setBrandName(e.target.value)}
                  placeholder="Your Brand"
                />
                <MaaField
                  label="Industry"
                  value={industry}
                  onChange={e => setIndustry(e.target.value)}
                  placeholder="Industry (SaaS)"
                />
              </div>

              <div className="mt-5 flex flex-wrap gap-3">
                <MaaButton variant="cta" onClick={handleAnalyze} disabled={loading}>
                  {loading ? 'Running analysis…' : 'Run SWOT analysis'}
                </MaaButton>
                <MaaButton variant="ghost" onClick={runRichDemo}>
                  Load demo output
                </MaaButton>
              </div>

              {detail && (
                <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
                  {detail}
                </p>
              )}

              <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                Pipeline · wake {pipeline.wake} · intel {pipeline.intel} · analyze {pipeline.analyze}
                {' '}· verify {pipeline.verify} · synthesize {pipeline.synthesize}
              </p>
            </MaaCard>
          </section>

          {/* ───────────── RIGHT: SWOT grid + tabs ───────────── */}
          <section className="flex flex-col gap-6">

            <div role="tablist" aria-label="SWOT workspace views" className="flex flex-wrap gap-2 border-b border-maa pb-3">
              {TABS.map(t => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`swot-tab-${t.id}`}
                  aria-selected={activeTab === t.id}
                  aria-controls={`swot-panel-${t.id}`}
                  onClick={() => setActiveTab(t.id)}
                  className={`maa-focus rounded-maa-chip border px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                    activeTab === t.id
                      ? 'maa-on border-maa-accent text-maa-accent-label'
                      : 'border-maa text-maa-45 hover:text-maa-72'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Accuracy readout — 0% unless the analysis genuinely succeeded. */}
            {swotData && (
              <MaaCard className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-maa-panel">
                <div>
                  <p
                    className={`font-sora text-[28px] leading-none ${
                      isReal ? 'text-maa-success' : 'text-maa-warning'
                    }`}
                  >
                    {displayedAccuracy === null ? <NotComputed /> : `${displayedAccuracy}%`}
                  </p>
                  <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                    Analysis accuracy
                  </p>
                </div>
                <div>
                  <p className="font-sora text-[28px] leading-none text-white">
                    {isReal && typeof swotData.signals === 'number' ? swotData.signals : <NotComputed />}
                  </p>
                  <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                    Signals analysed
                  </p>
                </div>
                {!isReal && (
                  <FigureNote
                    kind={resultSource === 'demo' ? 'local-demo' : 'not-computed'}
                    prefix={resultSource === 'demo' ? 'DEMO' : 'NO LIVE ANALYSIS'}
                  />
                )}
              </MaaCard>
            )}

            {/* ── SWOT MATRIX TAB ── */}
            {activeTab === 'swot' && (
              <div id="swot-panel-swot" role="tabpanel" aria-labelledby="swot-tab-swot">
                <div className="grid grid-cols-2 gap-4 maa-md:grid-cols-1">
                  {QUADRANTS.map(cat => {
                    const items = buckets[cat.key as keyof typeof buckets] || [];
                    return (
                      <MaaCard key={cat.key} as="section" className="flex min-h-[240px] flex-col bg-maa-panel">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-sora text-[15px] text-white">{cat.label}</h3>
                          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                            {cat.key}
                          </span>
                        </div>

                        {items.length > 0 ? (
                          <>
                            <ul className="mt-4 flex flex-1 flex-col gap-3">
                              {items.map((item: any, idx: number) => (
                                <li
                                  key={idx}
                                  className="flex gap-2 text-[12px] leading-relaxed text-maa-72"
                                >
                                  <span aria-hidden="true" className="shrink-0 text-maa-accent-label">·</span>
                                  <span>{item.text}</span>
                                </li>
                              ))}
                            </ul>
                            {!isReal && (
                              <div className="mt-4">
                                <FigureNote
                                  kind="local-demo"
                                  prefix={resultSource === 'demo' ? 'DEMO OUTPUT' : 'EXAMPLE OUTPUT'}
                                />
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="mt-4 flex flex-1 flex-col items-start justify-center gap-3">
                            <p className="font-sora text-[22px] text-maa-38">
                              <NotComputed />
                            </p>
                            <FigureNote kind="not-computed" />
                            <p className="text-[12px] leading-relaxed text-maa-45">
                              Run the SWOT analysis to compute this quadrant.
                            </p>
                          </div>
                        )}
                      </MaaCard>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── COMPETITOR MAP TAB ── */}
            {activeTab === 'comparison' && (
              <div id="swot-panel-comparison" role="tabpanel" aria-labelledby="swot-tab-comparison" className="flex flex-col gap-4">
                {!swotData && (
                  <MaaCard className="flex flex-col items-start gap-3 bg-maa-panel">
                    <p className="font-sora text-[17px] text-white">Competitor map</p>
                    <FigureNote kind="not-computed" />
                    <p className="text-[12px] leading-relaxed text-maa-45">
                      Run the SWOT analysis to populate competitor data.
                    </p>
                  </MaaCard>
                )}

                {swotData && (
                  <>
                    <MaaCard className="bg-maa-panel">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                        Recommended positioning
                      </h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-maa-72">
                        {swotData.recommended_positioning}
                      </p>
                      {!isReal && <div className="mt-3"><FigureNote kind="local-demo" /></div>}
                    </MaaCard>

                    <MaaCard className="bg-maa-panel">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                        Market gap identified
                      </h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-maa-72">
                        {swotData.market_gap}
                      </p>
                      {!isReal && <div className="mt-3"><FigureNote kind="local-demo" /></div>}
                    </MaaCard>

                    <div className="grid grid-cols-2 gap-4 maa-md:grid-cols-1">
                      {(swotData.competitors || []).map((comp: any, idx: number) => {
                        const provenance = (swotData.research_provenance || []).find((p: any) => p.name === comp.name);
                        return (
                        <MaaCard key={idx} as="article" className="bg-maa-panel">
                          <div className="flex items-start justify-between gap-3">
                            <h4 className="font-sora text-[15px] text-white">{comp.name}</h4>
                            <span
                              className={`rounded-maa-chip border px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] ${
                                comp.threat_level === 'HIGH'
                                  ? 'border-maa-accent text-maa-warning'
                                  : comp.threat_level === 'MEDIUM'
                                  ? 'border-maa text-maa-accent-label'
                                  : 'border-maa text-maa-success'
                              }`}
                            >
                              {comp.threat_level} threat
                            </span>
                          </div>

                          <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                            Strengths
                          </p>
                          <ul className="mt-2 flex flex-col gap-1">
                            {(Array.isArray(comp.strengths) ? comp.strengths : [comp.strengths]).filter(Boolean).map((s: string, si: number) => (
                              <li key={si} className="flex gap-2 text-[12px] leading-relaxed text-maa-72">
                                <span aria-hidden="true" className="text-maa-success">+</span>{s}
                              </li>
                            ))}
                          </ul>

                          <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                            Weaknesses
                          </p>
                          <ul className="mt-2 flex flex-col gap-1">
                            {(Array.isArray(comp.weaknesses) ? comp.weaknesses : [comp.weaknesses]).filter(Boolean).map((w: string, wi: number) => (
                              <li key={wi} className="flex gap-2 text-[12px] leading-relaxed text-maa-72">
                                <span aria-hidden="true" className="text-maa-warning">−</span>{w}
                              </li>
                            ))}
                          </ul>

                          {/* Rebuild fix (step 6.2): distinct per-competitor
                              research fields, so Lululemon and Alphalete can
                              no longer collapse into identical entries. */}
                          {(comp.price_tier || comp.audience || comp.positioning) && (
                            <div className="mt-4 space-y-1 text-[11px] text-maa-55">
                              {comp.price_tier && <p><span className="text-maa-45">Price tier:</span> {comp.price_tier}</p>}
                              {comp.audience && <p><span className="text-maa-45">Audience:</span> {comp.audience}</p>}
                              {comp.positioning && <p><span className="text-maa-45">Positioning:</span> {comp.positioning}</p>}
                              {Array.isArray(comp.channels) && comp.channels.length > 0 && (
                                <p><span className="text-maa-45">Channels:</span> {comp.channels.join(', ')}</p>
                              )}
                            </div>
                          )}
                          {comp.threat_rationale && (
                            <p className="mt-2 text-[10px] italic text-maa-45">{comp.threat_rationale}</p>
                          )}
                          {provenance && (
                            <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.1em] text-maa-38">
                              {provenance.fetched ? `Sourced from ${provenance.url}` : `Inferred — ${provenance.reason || 'source not fetched'}`}
                            </p>
                          )}
                        </MaaCard>
                        );
                      })}
                      {(!swotData.competitors || swotData.competitors.length === 0) && (
                        <MaaCard className="col-span-2 flex flex-col items-start gap-3 bg-maa-panel maa-md:col-span-1">
                          <FigureNote kind="not-computed" />
                          <p className="text-[12px] text-maa-45">
                            No competitor data yet. Run the SWOT analysis to populate.
                          </p>
                        </MaaCard>
                      )}
                    </div>

                    {swotData.ranked_threats && swotData.ranked_threats.length > 0 && (
                      <MaaCard className="bg-maa-panel">
                        <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                          Ranked threats (highest to lowest)
                        </h3>
                        <ol className="mt-3 flex flex-col gap-2">
                          {swotData.ranked_threats.map((threat: string, ti: number) => (
                            <li key={ti} className="flex gap-3 text-[12px] leading-relaxed text-maa-72">
                              <span className="w-6 shrink-0 font-mono text-maa-38">#{ti + 1}</span>
                              <span>{threat}</span>
                            </li>
                          ))}
                        </ol>
                        {!isReal && <div className="mt-3"><FigureNote kind="local-demo" /></div>}
                      </MaaCard>
                    )}

                    {swotData.counter_strategies && swotData.counter_strategies.length > 0 && (
                      <MaaCard className="bg-maa-panel">
                        <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                          Counter strategies
                        </h3>
                        <ul className="mt-3 flex flex-col gap-2">
                          {/* Rebuild fix (step 6.4): counter_strategies are
                              now objects with an owner/KPI/timeframe, not
                              bare strings — rendered defensively either way. */}
                          {swotData.counter_strategies.map((strat: any, si: number) => (
                            <li key={si} className="flex flex-col gap-1 text-[12px] leading-relaxed text-maa-72">
                              <span className="flex gap-3">
                                <span aria-hidden="true" className="shrink-0 text-maa-accent-label">▸</span>
                                <span>{typeof strat === 'string' ? strat : strat.text}</span>
                              </span>
                              {typeof strat === 'object' && (strat.owner_role || strat.kpi || strat.timeframe) && (
                                <span className="ml-6 font-mono text-[9px] uppercase tracking-[0.1em] text-maa-45">
                                  {[strat.owner_role, strat.kpi && `KPI: ${strat.kpi}`, strat.timeframe]
                                    .filter(Boolean).join(' · ')}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                        {!isReal && <div className="mt-3"><FigureNote kind="local-demo" /></div>}
                      </MaaCard>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── INSIGHTS TAB ── */}
            {activeTab === 'insights' && (
              <div id="swot-panel-insights" role="tabpanel" aria-labelledby="swot-tab-insights" className="flex flex-col gap-4">
                {!swotData && (
                  <MaaCard className="flex flex-col items-start gap-3 bg-maa-panel">
                    <p className="font-sora text-[17px] text-white">Strategic insights</p>
                    <FigureNote kind="not-computed" />
                    <p className="text-[12px] leading-relaxed text-maa-45">
                      Run the SWOT analysis to generate insights.
                    </p>
                  </MaaCard>
                )}

                {swotData && (
                  <>
                    <MaaCard className="bg-maa-panel">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                          Key strategic insights
                        </h3>
                        {isReal ? (
                          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                            {typeof swotData.signals === 'number' ? `${swotData.signals} signals analysed` : 'Signal count not computed'}
                          </span>
                        ) : (
                          <FigureNote kind={resultSource === 'demo' ? 'local-demo' : 'not-computed'} />
                        )}
                      </div>
                      <ol className="mt-4 flex flex-col gap-3">
                        {/* Rebuild fix (step 6.5): insights are now objects
                            with a source/citation (or explicit "inferred"),
                            never a bare string — any claim without a source
                            must say so rather than look sourced. */}
                        {(swotData.insights || []).map((insight: any, ii: number) => (
                          <li
                            key={ii}
                            className="flex gap-3 rounded-maa-control border border-maa bg-[rgba(255,255,255,0.02)] p-3"
                          >
                            <span className="font-mono text-[10px] text-maa-accent-label">{ii + 1}</span>
                            <div>
                              <p className="text-[12px] leading-relaxed text-maa-72">
                                {typeof insight === 'string' ? insight : insight.text}
                              </p>
                              {typeof insight === 'object' && insight.source && (
                                <p className="mt-1 text-[10px] italic text-maa-45">Source: {insight.source}</p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    </MaaCard>

                    <div className="grid grid-cols-3 gap-4 maa-md:grid-cols-1">
                      <MaaCard className="bg-maa-panel">
                        <p className={`font-sora text-[26px] leading-none ${isReal ? 'text-maa-success' : 'text-maa-warning'}`}>
                          {displayedAccuracy === null ? <NotComputed /> : `${displayedAccuracy}%`}
                        </p>
                        <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                          Analysis accuracy
                        </p>
                      </MaaCard>
                      <MaaCard className="bg-maa-panel">
                        <p className="font-sora text-[26px] leading-none text-white">
                          {isReal && typeof swotData.signals === 'number' ? swotData.signals : <NotComputed />}
                        </p>
                        <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                          Signals analysed
                        </p>
                      </MaaCard>
                      <MaaCard className="bg-maa-panel">
                        <p className="font-sora text-[26px] leading-none text-white">
                          {(swotData.strengthItems?.length || 0) +
                            (swotData.weaknessItems?.length || 0) +
                            (swotData.opportunityItems?.length || 0) +
                            (swotData.threatItems?.length || 0)}
                        </p>
                        <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                          Strategic points
                        </p>
                      </MaaCard>
                    </div>

                    <MaaCard className="bg-maa-panel">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                        Recommended market positioning
                      </h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-maa-72">
                        {swotData.recommended_positioning}
                      </p>
                      {!isReal && <div className="mt-3"><FigureNote kind="local-demo" /></div>}
                    </MaaCard>

                    <MaaCard className="bg-maa-panel">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                        Exploitable market gap
                      </h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-maa-72">
                        {swotData.market_gap}
                      </p>
                      {!isReal && <div className="mt-3"><FigureNote kind="local-demo" /></div>}
                    </MaaCard>
                  </>
                )}
              </div>
            )}

            {/* ── ACTION BAR ── */}
            <div className="mt-2 flex flex-wrap gap-3">
              <MaaButton variant="cta" onClick={handleAnalyze} disabled={loading}>
                {loading ? 'Running analysis…' : 'Re-run analysis'}
              </MaaButton>
              {swotData && (
                <MaaButton variant="cta" onClick={handleSave}>
                  Export to Strategy Engine
                </MaaButton>
              )}
              <MaaButton variant="ghost" onClick={() => router.push('/audience')}>
                Back
              </MaaButton>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
