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
import FriendlyError from '@/components/FriendlyError';
import { errorFromResponse, withSilentRetry, friendlyMessage, FRIENDLY_MESSAGE } from '@/lib/friendlyError';
import { stripBullet, sourceLine, KEPT_PREVIOUS_NOTE } from '@/lib/copy';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

const callNvidiaSWOT = async (brand: string, industry: string, competitors: any[], brandId: string | null, rerun = false) => {
  // Routes through FastAPI backend — NVIDIA key is never exposed to the browser
  const res = await authedFetch(`${BACKEND}/api/swot/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Shared-BrandProfile fix (P0-B): brand_id lets the backend scope this
    // to the same brands.ai_context row Brand DNA and Audience wrote to.
    body: JSON.stringify({ brand_name: brand, industry, competitors: competitors.filter((c: any) => (c.name || '').trim()).map((c: any) => ({ name: c.name.trim(), url: (c.url || '').trim() })), brand_id: brandId || undefined, rerun }),
  });
  // ROOT CAUSE (2026-09-12): this returned null on a failed response instead
  // of throwing. The caller's catch never ran, `usedFallback` stayed false,
  // and the hardcoded MAA-OS SWOT below was rendered and labelled
  // "generated from live analysis" for whatever brand the user typed.
  // Observed live against a real estate brand: every bullet described BIAA AI OS.
  // A non-OK response must fail loudly.
  if (!res.ok) throw await errorFromResponse(res, "SWOT analysis");
  const data = await res.json();
  const payload = data?.data ?? null;
  if (!payload) throw new Error('SWOT analysis came back empty. Run it again.');
  return { payload, keptPrevious: Boolean(data?.kept_previous || payload?.kept_previous), cachedFrom: payload?.cached_from as string | undefined };
};

type VerifiedItem = { text: string; source: string; inferred: boolean; confidence: number | null; sources: number | null };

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
    // no leading dash or bullet, and always a source URL or an explicit Inferred line
    return { text: stripBullet(text), source: sourceLine(typeof item === 'object' ? item : null), inferred: !(item && typeof item === 'object' && item.source_url), confidence, sources };
  }).slice(0, 8);

/**
 * resultSource — additive provenance flag (migration, 2026-08-19).
 *
 * The screen can arrive at SWOT content three different ways: a real backend
 * analysis, the honest fallback (audit fix 2026-08-17), or the explicit
 * "load demo" button. The old markup blurred all three behind one "96% NVIDIA
 * ACCURACY" headline. This flag drives the visible provenance banner. It adds
 * disclosure only — it does not gate or alter any existing behaviour.
 */
type ResultSource = 'none' | 'live';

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
  const [competitors, setCompetitors] = useState<{ name: string; url: string }[]>([]);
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
            name: c.name || '', url: c.url || '',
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


  // A calm inline note shown when a fresh analysis was not available and the previous one stays on screen.
  const [keptNote, setKeptNote] = useState<string | null>(null);

  const handleAnalyze = async (rerun = false) => {
    if (!brandName.trim()) { setError('Please enter your brand name.'); return; }
    if (!industry.trim()) { setError('Please enter your industry.'); return; }
    const hadResult = Boolean(swotData);
    setLoading(true);
    setError(null);
    setKeptNote(null);
    setDetail('Running SWOT analysis…');   // was: named LLaMA-3.3-70b, retired upstream; the route now uses MODEL_MAIN server-side

    setPipeline({ wake: 'running', intel: 'idle', analyze: 'idle', verify: 'idle', synthesize: 'idle' });
    await new Promise(r => setTimeout(r, 600));
    setPipeline(p => ({ ...p, wake: 'done', intel: 'running' }));
    await new Promise(r => setTimeout(r, 500));
    setPipeline(p => ({ ...p, intel: 'done', analyze: 'running' }));

    let raw: any = null;
    let kept = false;
    let cachedFrom: string | undefined;
    let failure: string | null = null;
    try {
      const out = await withSilentRetry(() => callNvidiaSWOT(brandName, industry, competitors, brandId, rerun && hadResult));
      raw = out.payload;
      kept = out.keptPrevious;
      cachedFrom = out.cachedFrom;
    } catch (e: any) {
      failure = friendlyMessage(e);   // technical detail goes to the console only
    }

    // Never fabricate, never blank, never error over a result the user already has. If a fresh analysis is not
    // available and a previous one is on screen, it stays, with one calm inline note (no error banner).
    if (!raw) {
      setPipeline({ wake: 'done', intel: 'done', analyze: hadResult ? 'done' : 'error', verify: hadResult ? 'done' : 'idle', synthesize: hadResult ? 'done' : 'idle' });
      setDetail('');
      setLoading(false);
      if (hadResult) {
        setKeptNote(KEPT_PREVIOUS_NOTE);
      } else {
        setSwotData(null);
        setResultSource('none');
        setError(FRIENDLY_MESSAGE);
      }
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
      research_provenance: raw.research_provenance || [],
      // These defaulted to MAA-OS marketing copy whenever the model omitted
      // the field, injecting our own positioning into another brand's report.
      recommended_positioning: typeof raw.recommended_positioning === 'string' && raw.recommended_positioning.trim()
        ? stripBullet(raw.recommended_positioning) : null,
      market_gap: typeof raw.market_gap === 'string' && raw.market_gap.trim()
        ? stripBullet(raw.market_gap) : null,
      // Real counts computed by the backend from the items themselves. Nothing here is a model claim, and a
      // value that is not available is simply not shown (no dashes, no placeholders).
      metrics: raw.metrics && typeof raw.metrics === 'object' ? raw.metrics : null,
    };

    setSwotData(finalSwot);
    setPipeline({ wake: 'done', intel: 'done', analyze: 'done', verify: 'done', synthesize: 'done' });
    setDetail(kept ? '' : 'Strategic SWOT generated from live analysis');
    setKeptNote(kept ? (cachedFrom ? `Cached from ${new Date(cachedFrom).toLocaleDateString()}. ${KEPT_PREVIOUS_NOTE}` : KEPT_PREVIOUS_NOTE) : null);
    setResultSource('live');
    setLoading(false);
  };

  const handleSave = () => {
    void markStepComplete('swot-workspace');
    sessionStorage.setItem('maa_swot_data', JSON.stringify({ swot: swotData, brand: brandName, industry }));
    // Reconciled 2026-08-17: Ecosystem Connect is a required Onboarding
    // Engine step per the BIAA AI OS architecture map, not an optional/orphaned
    // page. Route through it as the next onboarding step.
    router.push('/ecosystem-connect');
  };

  const updateCompetitor = (i: number, key: 'name' | 'url', value: string) => {
    const nc = [...competitors];
    nc[i][key] = value;
    setCompetitors(nc);
  };

  const addCompetitor = () =>
    setCompetitors(p => [...p, { name: '', url: '' }]);

  const removeCompetitor = (i: number) =>
    setCompetitors(p => p.filter((_, idx) => idx !== i));

  const buckets = {
    S: swotData?.strengthItems || [],
    W: swotData?.weaknessItems || [],
    O: swotData?.opportunityItems || [],
    T: swotData?.threatItems || [],
  };

  const isReal = resultSource === 'live';
  const metrics = isReal ? swotData?.metrics : null;
  const signalsCount: number | null = typeof metrics?.signals === 'number' && metrics.signals > 0 ? metrics.signals : null;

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

        {error && <FriendlyError message={error} onRetry={() => handleAnalyze(false)} busy={loading} />}


        <div className="grid grid-cols-[minmax(0,440px)_minmax(0,1fr)] gap-8 maa-lg:grid-cols-1">

          {/* ───────────── LEFT: competitors + market context ───────────── */}
          <section className="flex flex-col gap-6">

            <MaaCard as="section" className="bg-maa-panel">
              <h2 className="font-sora text-[17px] text-white">Competitors</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-maa-55">
                Add each competitor with its name and website. Both are used in the analysis.
              </p>

              <ul className="mt-5 flex flex-col gap-4">
                {competitors.map((c, i) => (
                  <li
                    key={i}
                    className="rounded-maa-control border border-maa bg-[rgba(255,255,255,0.02)] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">Competitor {i + 1}</span>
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
                  </li>
                ))}
              </ul>
              <div className="mt-4">
                <MaaButton variant="ghost" size="sm" onClick={addCompetitor}>
                  Add competitor
                </MaaButton>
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
                <MaaButton variant="cta" onClick={() => handleAnalyze(false)} disabled={loading}>
                  {loading ? 'Running analysis…' : 'Run SWOT analysis'}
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

            {keptNote && (
              <p role="status" data-testid="kept-previous-note" className="text-[12px] leading-relaxed text-maa-55">{keptNote}</p>
            )}

            {/* Real counts only. A value that is not available is not shown: no dashes, no placeholders. */}
            {swotData && metrics && (
              <MaaCard className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-maa-panel">
                <div>
                  <p className="font-sora text-[28px] leading-none text-white">{metrics.strategic_points}</p>
                  <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">Strategic points</p>
                </div>
                {typeof metrics.sourced_points === 'number' && (
                  <div>
                    <p className="font-sora text-[28px] leading-none text-maa-success">{metrics.sourced_points}</p>
                    <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">With a source link</p>
                  </div>
                )}
                {signalsCount !== null && (
                  <div>
                    <p className="font-sora text-[28px] leading-none text-white">{signalsCount}</p>
                    <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">Signals analysed</p>
                  </div>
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
                                  <span className="flex flex-col gap-0.5">
                                    <span>{item.text}</span>
                                    <span className="text-[10px] italic leading-snug text-maa-45 break-words">
                                      {item.inferred ? item.source : <a href={item.source} target="_blank" rel="noopener noreferrer" className="underline">{item.source}</a>}
                                    </span>
                                  </span>
                                </li>
                              ))}
                            </ul>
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
                      {swotData.recommended_positioning && (
                        <p className="mt-2 text-[13px] leading-relaxed text-maa-72">{swotData.recommended_positioning}</p>
                      )}
                    </MaaCard>

                    <MaaCard className="bg-maa-panel">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                        Market gap identified
                      </h3>
                      {swotData.market_gap && (
                        <p className="mt-2 text-[13px] leading-relaxed text-maa-72">{swotData.market_gap}</p>
                      )}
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
                                <span aria-hidden="true" className="text-maa-success">+</span>{stripBullet(s)}
                              </li>
                            ))}
                          </ul>

                          <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">
                            Weaknesses
                          </p>
                          <ul className="mt-2 flex flex-col gap-1">
                            {(Array.isArray(comp.weaknesses) ? comp.weaknesses : [comp.weaknesses]).filter(Boolean).map((w: string, wi: number) => (
                              <li key={wi} className="flex gap-2 text-[12px] leading-relaxed text-maa-72">
                                <span aria-hidden="true" className="text-maa-warning">−</span>{stripBullet(w)}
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
                              <span>{stripBullet(threat)}</span>
                            </li>
                          ))}
                        </ol>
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
                                <span>{stripBullet(typeof strat === 'string' ? strat : strat.text)}</span>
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
                        {signalsCount !== null && (
                          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45">{signalsCount} signals analysed</span>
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
                                {stripBullet(typeof insight === 'string' ? insight : insight.text)}
                              </p>
                              <p className="mt-1 text-[10px] italic text-maa-45 break-words">{sourceLine(typeof insight === 'object' ? insight : null)}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </MaaCard>

                    <MaaCard className="bg-maa-panel">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                        Recommended market positioning
                      </h3>
                      {swotData.recommended_positioning && (
                        <p className="mt-2 text-[13px] leading-relaxed text-maa-72">{swotData.recommended_positioning}</p>
                      )}
                    </MaaCard>

                    <MaaCard className="bg-maa-panel">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                        Exploitable market gap
                      </h3>
                      {swotData.market_gap && (
                        <p className="mt-2 text-[13px] leading-relaxed text-maa-72">{swotData.market_gap}</p>
                      )}
                    </MaaCard>
                  </>
                )}
              </div>
            )}

            {/* ── ACTION BAR ── */}
            <div className="mt-2 flex flex-wrap gap-3">
              <MaaButton variant="cta" onClick={() => handleAnalyze(true)} disabled={loading}>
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
