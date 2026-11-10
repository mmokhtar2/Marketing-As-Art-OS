'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Eye, Image as ImageIcon, Sparkles, SlidersHorizontal, CheckCircle2, Star, TrendingUp, AlertTriangle, ChevronRight, XCircle } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { ScreenHeader, MaaButton, FigureNote, NotComputed } from '@/components/maa';
import { getAuthHeaders } from '@/lib/api/authedFetch';
import { isAbortError } from '@/lib/api/generation';
import { useOwnedBrand } from '@/hooks/useOwnedBrand';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
// Round 3 audit (Part A): a recommendation now carries WHERE on the creative
// it applies and WHICH sub-score it should move, not just free text.
interface Improvement {
  text:             string;
  location?:        string;
  expected_impact?: string;
}

// Round 3 audit (Part A): replaces the old 4-platform boolean
// `platform_suitability` with a 0-100 score + one-line reason for all 7
// platforms the rest of the product (Brand DNA, Audience) already reasons
// about.
interface PlatformFitEntry { score: number; reason: string }

interface BackendAnalysis {
  design_quality_score:       number;
  engagement_prediction:      string;
  brand_alignment:            string;
  visual_hierarchy:           string;
  color_effectiveness:        string;
  text_readability:           string;
  cta_effectiveness:          string;
  improvements:               Improvement[];
  platform_fit:                Record<string, PlatformFitEntry>;
  recommended_platform:       string;
  recommended_platform_reason:string;
  overall_verdict:            string;
}

interface BackendGeneration {
  image_base64: string;
  prompt:       string;
}

interface ScoreMetric { metric: string; score: number }

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
async function fetchWithRetry(url: string, options: RequestInit, retries = 2): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (options.signal?.aborted) { const e = new Error('Aborted'); e.name = 'AbortError'; throw e; }
    try {
      const res = await fetch(url, options);
      if (!res.ok && attempt < retries) {
        await new Promise(r => setTimeout(r, 600 * 2 ** attempt));
        continue;
      }
      return res;
    } catch (err) {
      if (isAbortError(err)) throw err;
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 600 * 2 ** attempt));
    }
  }
  throw new Error('Max retries exceeded');
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload  = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function extractDetail(body: Record<string, unknown>, status: number): string {
  const d = body.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d))
    return d.map((x: unknown) =>
      x && typeof x === 'object' && 'msg' in x ? String((x as { msg: unknown }).msg) : JSON.stringify(x)
    ).join(' · ');
  // MESSAGE FIX (2026-09-07): this fell through to JSON.stringify(d), so a
  // structured backend error rendered on screen as the literal
  // {"message":"Internal server error","correlation_id":"..."} — the raw
  // payload shown to whoever was looking at the page. The backend's error
  // detail always carries a human-readable `message`; use it, and keep the
  // correlation id visible but subordinate so it can still be quoted in a
  // support request.
  if (d && typeof d === 'object') {
    const o = d as { message?: unknown; correlation_id?: unknown };
    if (typeof o.message === 'string') {
      return typeof o.correlation_id === 'string'
        ? `${o.message} (ref ${o.correlation_id})`
        : o.message;
    }
    return JSON.stringify(d);
  }
  return `Error ${status}`;
}

function deriveScores(a: BackendAnalysis): ScoreMetric[] {
  const base = Math.min(100, Math.max(10, Math.round((a.design_quality_score ?? 5) * 10)));

  const sentimentScore = (field: string): number => {
    const lower = (field ?? '').toLowerCase();
    if (/\b(excellent|outstanding|perfect|very high|strong|great|clear|effective|vibrant|compelling)\b/.test(lower))
      return Math.min(100, base + 10);
    if (/\b(good|moderate|adequate|decent|solid)\b/.test(lower))
      return base;
    if (/\b(weak|poor|distracting|unclear|low|limited|lacks|missing|minimal)\b/.test(lower))
      return Math.max(20, base - 15);
    return base;
  };

  return [
    { metric: 'Attention Capture',  score: base },
    { metric: 'Brand Consistency',  score: sentimentScore(a.brand_alignment) },
    { metric: 'Text Readability',   score: sentimentScore(a.text_readability) },
  ];
}

function deriveGrade(scores: ScoreMetric[]): string {
  const avg = scores.reduce((s, m) => s + m.score, 0) / scores.length;
  if (avg >= 85) return 'A';
  if (avg >= 70) return 'B';
  if (avg >= 55) return 'C';
  return 'D';
}

// Platform display metadata — Round 3 audit (Part A): all 7 platforms the
// rest of the product (Brand DNA's social_media_links, Audience's ranked
// channels) already reasons about, not just the original 4.
const PLATFORM_META: Record<string, { label: string; color: string; borderColor: string; description: string }> = {
  instagram: {
    label: 'Instagram',
    color: 'text-maa-accent-label',
    borderColor: 'border-maa-accent-strong',
    description: 'High-aesthetics, lifestyle & editorial content',
  },
  tiktok: {
    label: 'TikTok',
    color: 'text-maa-success',
    borderColor: 'border-maa-strong',
    description: 'Dynamic, vertical, UGC-style content',
  },
  linkedin: {
    label: 'LinkedIn',
    color: 'text-maa-violet-text',
    borderColor: 'border-[rgba(141,124,232,0.40)]',
    description: 'Professional, B2B & corporate branding',
  },
  facebook: {
    label: 'Facebook',
    color: 'text-maa-62',
    borderColor: 'border-maa',
    description: 'Broad B2C reach & product/lifestyle ads',
  },
  x: {
    label: 'X',
    color: 'text-maa-62',
    borderColor: 'border-maa',
    description: 'Fast-moving, text-forward, real-time commentary',
  },
  snapchat: {
    label: 'Snapchat',
    color: 'text-maa-warning',
    borderColor: 'border-maa',
    description: 'Ephemeral, youth-skewing, camera-first content',
  },
  youtube: {
    label: 'YouTube',
    color: 'text-maa-success',
    borderColor: 'border-maa',
    description: 'Long-form and Shorts video, searchable evergreen content',
  },
};
const VISUAL_LAB_PLATFORM_ORDER = ['instagram', 'tiktok', 'facebook', 'linkedin', 'x', 'snapchat', 'youtube'];

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────
export default function VisionLab() {
  const [previewUrl,      setPreviewUrl]      = useState<string | null>(null);
  const [analysis,        setAnalysis]        = useState<BackendAnalysis | null>(null);
  const [scores,          setScores]          = useState<ScoreMetric[]>([]);
  const [grade,           setGrade]           = useState<string>('');
  const [recommendations, setRecommendations] = useState<string[]>([]);
  const [generatedB64,    setGeneratedB64]    = useState<string | null>(null);

  // Round 3 audit (Part A): the brand actually used as reference, and which
  // creative was analysed — stated explicitly rather than left implicit.
  const { brandId } = useOwnedBrand();
  const [creativeReference,  setCreativeReference]  = useState<string>('');
  const [brandNameUsed,      setBrandNameUsed]      = useState<string>('');
  const [brandColorsUsed,    setBrandColorsUsed]    = useState<string[]>([]);
  const [brandProfileLinked, setBrandProfileLinked] = useState<boolean>(false);

  const [isAnalyzing,  setIsAnalyzing]  = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAutoFixing, setIsAutoFixing] = useState(false);
  const [error,        setError]        = useState<string | null>(null);

  // Design handoff shows an Output panel with "Send to campaigns". This app
  // exposes no vision-lab -> campaign endpoint, so this is an explicitly
  // named local-only stub: it flips in-page state and nothing else. Do not
  // wire it to a backend call that does not exist.
  const [sentToCampaigns, setSentToCampaigns] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isProcessing = isAnalyzing || isGenerating || isAutoFixing;
  // Lets the in-flight analyze/generate pipeline be cancelled (Part C4).
  const abortRef = useRef<AbortController | null>(null);

  // ── Display fallbacks ────────────────────────────────────────────────────
  const displayScores: ScoreMetric[] = scores.length
    ? scores
    : [
        { metric: 'Attention Capture', score: 0 },
        { metric: 'Brand Consistency', score: 0 },
        { metric: 'Text Readability',  score: 0 },
      ];

  const displayRecommendations: string[] = recommendations.length
    ? recommendations
    : [
        'Upload a creative image to get AI-powered recommendations.',
        'Scores are derived from visual analysis via Llama Vision.',
        'Auto-Fix will regenerate the creative using the improvements.',
      ];

  // ── Recommended platform ─────────────────────────────────────────────────
  // Round 3 audit (Part A): derived from the real 0-100 platform_fit scores
  // (highest score wins) rather than the first platform flagged `true` in
  // the old boolean map.
  const recommendedPlatform: string | null =
    analysis?.recommended_platform ||
    (analysis?.platform_fit
      ? Object.entries(analysis.platform_fit).sort((a, b) => (b[1]?.score ?? 0) - (a[1]?.score ?? 0))[0]?.[0] ?? null
      : null);

  // ── Stage 1: Analyze ────────────────────────────────────────────────────
  const analyzeImage = useCallback(async (file: File, signal: AbortSignal): Promise<BackendAnalysis | null> => {
    setIsAnalyzing(true);
    setError(null);
    setAnalysis(null);
    setScores([]);
    setGrade('');
    setRecommendations([]);
    setGeneratedB64(null);
    setCreativeReference('');
    setBrandNameUsed('');
    setBrandColorsUsed([]);
    setBrandProfileLinked(false);

    try {
      const base64 = await fileToBase64(file);

      const res = await fetchWithRetry(`${BACKEND}/api/vision/analyze`, {
        method:  'POST',
        headers: { ...(await getAuthHeaders()),
          'Content-Type': 'application/json',
          'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY,
        },
        // Round 3 audit (Part A): the previous body carried NO brand
        // identity at all (`{ image_base64, context: 'marketing creative' }`)
        // — the confirmed root cause of the brand-context leak. brand_id
        // lets the backend ground the analysis in the real stored brand
        // name/colors/platform; creative_name lets the response state which
        // creative was actually analysed.
        body: JSON.stringify({
          image_base64: base64, context: 'marketing creative',
          brand_id: brandId || undefined, creative_name: file.name,
        }),
        signal,
      });

      const body = await res.json().catch(() => ({})) as Record<string, unknown>;

      if (!res.ok) {
        throw new Error(extractDetail(body, res.status));
      }

      const a = (body.analysis ?? body) as BackendAnalysis;
      setAnalysis(a);
      setCreativeReference(typeof body.creative_reference === 'string' ? body.creative_reference : file.name);
      setBrandNameUsed(typeof body.brand_name === 'string' ? body.brand_name : '');
      setBrandColorsUsed(Array.isArray(body.brand_colors_used) ? body.brand_colors_used as string[] : []);
      setBrandProfileLinked(Boolean(body.brand_profile_linked));

      const derived = deriveScores(a);
      setScores(derived);
      setGrade(deriveGrade(derived));
      // Round 3 audit (Part A.6): each improvement now carries WHERE it
      // applies and WHICH sub-score it should move — surfaced in the
      // recommendation text instead of a bare sentence.
      setRecommendations(
        (a.improvements ?? []).map((imp) => {
          const loc = imp.location ? ` (${imp.location})` : '';
          const impact = imp.expected_impact ? ` — expected impact: ${imp.expected_impact}` : '';
          return `${imp.text}${loc}${impact}`;
        })
      );

      return a;
    } catch (err) {
      if (isAbortError(err)) return null; // cancelled by the user — no error to show
      setError(err instanceof Error ? err.message : 'Vision analysis failed');
      return null;
    } finally {
      setIsAnalyzing(false);
    }
  }, [brandId]);

  // ── Stage 2: Generate ───────────────────────────────────────────────────
  const generateCreative = useCallback(async (a: BackendAnalysis, signal: AbortSignal, prompt?: string): Promise<void> => {
    setIsGenerating(true);
    try {
      // Round 3 audit (Part A): the generation prompt used to quote the
      // model's OWN free-text `brand_alignment` field as "brand tone" — the
      // exact field that carried the "Agent Core" leak in the reported
      // defect, so a contaminated analysis propagated straight into the
      // regenerated image. It now states the REAL, stored brand name and
      // colors (from the analyze response, never the model's own prose) and
      // always sends brand_name so this step is never brand-blind.
      const colorNote = brandColorsUsed.length ? ` Use brand colors ${brandColorsUsed.join(', ')}.` : '';
      const finalPrompt = prompt
        ?? `Professional marketing creative${brandNameUsed ? ` for ${brandNameUsed}` : ''}. ` +
           `Visual style: ${a.visual_hierarchy}.${colorNote} ` +
           `Improvements: ${(a.improvements ?? []).slice(0, 2).map(i => i.text).join('. ')}.`;

      const res = await fetchWithRetry(`${BACKEND}/api/image/generate`, {
        method:  'POST',
        headers: { ...(await getAuthHeaders()),
          'Content-Type': 'application/json',
          'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY,
        },
        body: JSON.stringify({
          prompt: finalPrompt, brand_name: brandNameUsed,
          style: 'professional marketing ad', width: 1024, height: 1024,
        }),
        signal,
      });

      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok) {
        // Honest-failure contract (Part C4): the analysis above may have
        // succeeded, but if image generation fails the user previously saw
        // no image and NO indication why (console.warn only) — a blank
        // result with no disclosure. Surface it instead.
        setError(`Creative generation failed: ${extractDetail(body, res.status)}`);
        return;
      }

      const gen = body as unknown as BackendGeneration;
      if (gen.image_base64) {
        const dataUrl = `data:image/png;base64,${gen.image_base64}`;
        setGeneratedB64(dataUrl);
        setPreviewUrl(dataUrl);
      } else {
        setError('Creative generation failed — no image was returned.');
      }
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setError(err instanceof Error ? `Creative generation failed: ${err.message}` : 'Creative generation failed');
    } finally {
      setIsGenerating(false);
    }
  }, [brandNameUsed, brandColorsUsed]);

  // ── Full pipeline ────────────────────────────────────────────────────────
  const runPipeline = useCallback(async (file: File) => {
    if (isProcessing) return; // a pipeline is already running — ignore the extra upload/drop
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const a = await analyzeImage(file, controller.signal);
    if (!a || controller.signal.aborted) return;
    await generateCreative(a, controller.signal);
  }, [analyzeImage, generateCreative, isProcessing]);

  const cancelPipeline = useCallback(() => {
    abortRef.current?.abort();
    setIsAnalyzing(false);
    setIsGenerating(false);
    setIsAutoFixing(false);
  }, []);

  // ── File handlers ────────────────────────────────────────────────────────
  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline]);

  const handleUploadClick = useCallback(() => fileInputRef.current?.click(), []);
  const handleSendToCampaigns = useCallback(() => setSentToCampaigns(true), []);
  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (isProcessing) return; // a pipeline is already running — ignore the extra drop
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline, isProcessing]);
  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); }, []);

  // ── Auto-Fix ─────────────────────────────────────────────────────────────
  const handleAutoFix = useCallback(async () => {
    if (!analysis || isProcessing) return;
    setIsAutoFixing(true);
    setError(null);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      // Round 3 audit (Part A): Auto-Fix used to quote the model's own
      // `brand_alignment`/`color_effectiveness` free text verbatim as the
      // regeneration's "brand tone"/"color direction" — the exact
      // propagation path that would have carried a leaked analysis (e.g.
      // "Agent Core") straight into the generated image. It now anchors on
      // the REAL stored brand name/colors from the analyze response.
      const fixPrompt = [
        `Optimized marketing creative${brandNameUsed ? ` for ${brandNameUsed}` : ''}.`,
        `Apply these specific improvements: ${(analysis.improvements ?? []).slice(0, 3).map(i => i.text).join('. ')}.`,
        brandColorsUsed.length ? `Use brand colors: ${brandColorsUsed.join(', ')}.` : '',
      ].filter(Boolean).join(' ');
      await generateCreative(analysis, controller.signal, fixPrompt);
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setError(err instanceof Error ? err.message : 'Auto-fix failed');
    } finally {
      setIsAutoFixing(false);
    }
  }, [analysis, generateCreative, isProcessing, brandNameUsed, brandColorsUsed]);

  // ── Status label ─────────────────────────────────────────────────────────
  const statusLabel =
    isAnalyzing  ? 'Llama Vision analyzing...'   :
    isGenerating ? 'Flux generating creative...'  :
    isAutoFixing ? 'Auto-fixing...'               :
    analysis     ? 'Analysis complete'            :
    'AI Ready';

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  // SCROLL OWNERSHIP: the (dashboard) group layout is overflow-hidden; this
  // page owns its own scroll (h-full + min-h-0 + overflow-y-auto).
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg text-white">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-6 pb-16 pt-8 maa-md:px-4">

        {/* Header */}
        <ScreenHeader
          system="CREATIVE SYSTEM"
          route="/vision-lab"
          title="Vision Lab"
          status={{
            text: statusLabel.toUpperCase(),
            tone: isProcessing ? 'warning' : analysis ? 'success' : 'neutral',
          }}
          showLanguageToggle={false}
        />

        {/* Brief panel — inherited context. The design shows an opportunity
            brief here; this app has no opportunity→vision-lab handoff, so we
            state the real input contract instead of inventing a brief. */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-maa-card border border-maa bg-maa-panel px-5 py-4">
          <div className="flex items-center gap-3">
            <Eye className="h-4 w-4 text-maa-accent-label" aria-hidden="true" />
            <p className="text-[12px] leading-relaxed text-maa-62">
              Upload a creative and it is scored by the vision model, then re-rendered by the image model.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <MaaButton href="/market-opportunity" variant="ghost" size="sm">Back to opportunity</MaaButton>
            <MaaButton onClick={handleUploadClick} disabled={isProcessing} size="sm">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {isProcessing ? 'Processing…' : 'Upload Creative'}
            </MaaButton>
            {isProcessing && (
              <MaaButton variant="ghost" size="sm" onClick={cancelPipeline}>
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
              </MaaButton>
            )}
          </div>
          <input
            ref={fileInputRef} type="file" accept="image/*"
            className="hidden" onChange={handleFileChange} aria-hidden="true"
          />
        </div>

        {/* Error banner — only for hard errors (500, network failures) */}
        {error && (
          <div role="alert" aria-live="assertive" className="flex items-start gap-3 break-words rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.06)] px-4 py-3 font-mono text-[11px] leading-relaxed text-maa-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{error}</span>
            <button onClick={handleUploadClick} className="shrink-0 underline underline-offset-2 hover:text-white">
              Retry
            </button>
          </div>
        )}

        {/* Main content */}
        <div className="flex gap-6 maa-lg:flex-col">

          {/* ── Left: Preview panel (real render target) ── */}
          <div
            className="flex flex-1 flex-col rounded-maa-card border border-maa bg-maa-panel p-6"
            onDrop={handleDrop} onDragOver={handleDragOver}
            role="region" aria-label="Creative preview and drop zone"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
                {generatedB64 ? 'Generated Render' : 'Uploaded Creative'}
              </h2>
              <span className="inline-flex items-center gap-2 rounded-maa-chip border border-maa px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-62">
                <Sparkles size={10} className={isProcessing ? 'maa-pulse' : ''} aria-hidden="true" />
                {statusLabel}
              </span>
            </div>

            {/* Image preview */}
            <div className="group relative flex min-h-[340px] flex-1 items-center justify-center overflow-hidden rounded-maa-control border border-dashed border-maa bg-maa-cell">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={generatedB64 ? 'AI-generated creative' : 'Uploaded creative'}
                  className="h-full w-full rounded-maa-control object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 text-maa-38">
                  <ImageIcon size={48} aria-hidden="true" />
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em]">Drop image or click Upload</p>
                </div>
              )}
              {isProcessing && (
                <div className="absolute left-0 top-0 z-20 h-px w-full animate-[scan_3s_ease-in-out_infinite] bg-[var(--maa-accent)]" />
              )}
            </div>

            {/* Analysis metadata */}
            <div className="mt-6 grid grid-cols-4 gap-px overflow-hidden rounded-maa-card border border-maa bg-[var(--maa-border)] maa-md:grid-cols-1">
              {[
                { label: 'Overall Verdict',  value: analysis?.overall_verdict },
                { label: 'Engagement',       value: analysis?.engagement_prediction },
                { label: 'Brand Alignment',  value: analysis?.brand_alignment },
                { label: 'CTA Strength',     value: analysis?.cta_effectiveness },
              ].map(({ label, value }) => (
                <div key={label} className="bg-maa-cell px-4 py-3">
                  <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{label}</p>
                  <p className="line-clamp-2 text-[11px] leading-relaxed text-maa-72">
                    {isAnalyzing ? '…' : (value ?? <NotComputed />)}
                  </p>
                </div>
              ))}
            </div>

            {/* Output panel */}
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-maa pt-5">
              <MaaButton
                variant="ghost"
                size="sm"
                onClick={handleSendToCampaigns}
                disabled={!generatedB64}
                aria-pressed={sentToCampaigns}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {sentToCampaigns ? 'Marked for campaigns' : 'Send to campaigns'}
              </MaaButton>
              <FigureNote kind="not-connected" prefix="SEND TO CAMPAIGNS" />
              <p className="basis-full text-[11px] leading-relaxed text-maa-38">
                &ldquo;Send to campaigns&rdquo; is a local marker only — this app exposes no
                vision-lab&nbsp;→&nbsp;campaign handoff endpoint, so nothing is transmitted.
              </p>
            </div>
          </div>

          {/* ── Right: Scoring + Recommendations ── */}
          <div className="flex w-96 flex-col gap-6 maa-lg:w-full">

            {/* Creative Scoring */}
            <div className="rounded-maa-card border border-maa bg-maa-panel p-6">
              <h2 className="mb-4 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
                <SlidersHorizontal size={12} aria-hidden="true" /> Creative Scoring
                {grade && (
                  <span className="ml-auto font-sora text-[15px] font-light text-maa-accent-label">{grade}</span>
                )}
              </h2>

              <div className="space-y-4" aria-label="Creative scoring metrics">
                {displayScores.map((s, i) => (
                  <div key={i} aria-label={`${s.metric}: ${s.score} out of 100`}>
                    <div className="mb-1.5 flex justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                      <span className="text-maa-62">{s.metric}</span>
                      <span className="text-maa-accent-label">
                        {isAnalyzing ? '—' : `${s.score}/100`}
                      </span>
                    </div>
                    <div className="h-[3px] w-full overflow-hidden bg-maa-cell">
                      <div
                        className="h-full bg-[var(--maa-accent)] transition-all duration-700"
                        style={{ width: `${isAnalyzing ? 0 : s.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-[10px] leading-relaxed text-maa-38">
                Scores are derived in the browser from the vision API&apos;s qualitative fields
                (design quality, brand alignment, readability) — they are not returned as numbers by the model.
              </p>

              {/* ── Recommended Platform ── */}
              {recommendedPlatform && !isAnalyzing && (() => {
                const meta = PLATFORM_META[recommendedPlatform] ?? {
                  label: recommendedPlatform,
                  color: 'text-maa-accent-label',
                  borderColor: 'border-maa-accent',
                  description: '',
                };
                return (
                  <div className="mt-5 border-t border-maa pt-4">
                    <p className="mb-2.5 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      <Star size={9} className="text-maa-accent-label" aria-hidden="true" /> Why this creative wins
                    </p>
                    <div className={`rounded-maa-control border bg-maa-cell p-3.5 ${meta.borderColor}`}>
                      <p className={`font-mono text-[11px] uppercase tracking-[0.14em] ${meta.color}`}>{meta.label}</p>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-maa-55">
                        {analysis?.recommended_platform_reason || meta.description}
                      </p>
                    </div>
                  </div>
                );
              })()}

              {/* Round 3 audit (Part A.4): states which creative was
                  analysed and which brand colors were used as reference,
                  instead of leaving it implicit. */}
              {analysis && !isAnalyzing && (
                <div className="mt-4 border-t border-maa pt-3">
                  <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                    Reference used
                  </p>
                  <p className="text-[10px] leading-relaxed text-maa-55">
                    Creative analysed: <span className="text-maa-62">{creativeReference || 'uploaded creative'}</span>
                  </p>
                  {brandProfileLinked ? (
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-[10px] text-maa-55">
                        Brand colors used ({brandNameUsed}):
                      </span>
                      <div className="flex gap-1">
                        {brandColorsUsed.map((hex) => (
                          <span
                            key={hex}
                            title={hex}
                            className="h-3.5 w-3.5 rounded-full border border-maa"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[10px] text-maa-warning">
                      No brand profile linked — this analysis is generic, not scored against a stored brand palette.
                    </p>
                  )}
                </div>
              )}

              {/* Platform Fit — Round 3 audit (Part A.5): 0-100 scores with
                  one-line reasons for all 7 platforms, not a 4-platform
                  boolean label. */}
              {analysis?.platform_fit && !isAnalyzing && (
                <div className="mt-4 border-t border-maa pt-3">
                  <p className="mb-2.5 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Platform Fit</p>
                  <div className="space-y-2.5">
                    {VISUAL_LAB_PLATFORM_ORDER.filter((p) => analysis.platform_fit[p]).map((platform) => {
                      const meta = PLATFORM_META[platform];
                      const entry = analysis.platform_fit[platform];
                      const isRecommended = platform === recommendedPlatform;
                      return (
                        <div key={platform}>
                          <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9px] uppercase tracking-[0.12em]">
                            <span className={`flex items-center gap-1 ${isRecommended ? (meta?.color ?? 'text-maa-accent-label') : 'text-maa-55'}`}>
                              {isRecommended && <Star size={8} aria-hidden="true" />}
                              {meta?.label ?? platform}
                            </span>
                            <span className={entry.score >= 70 ? 'text-maa-success' : entry.score >= 40 ? 'text-maa-accent-label' : 'text-maa-warning'}>
                              {entry.score}/100
                            </span>
                          </div>
                          <div className="h-[3px] w-full overflow-hidden bg-maa-cell">
                            <div
                              className="h-full bg-[var(--maa-accent)] transition-all duration-700"
                              style={{ width: `${entry.score}%` }}
                            />
                          </div>
                          {entry.reason && (
                            <p className="mt-1 text-[9px] leading-relaxed text-maa-45">{entry.reason}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Detailed dimension feedback — how to reach 100% per metric */}
            {analysis && scores.length > 0 && !isAnalyzing && (
              <div className="rounded-maa-card border border-maa bg-maa-panel p-5">
                <h2 className="mb-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
                  <TrendingUp size={12} className="text-maa-accent-label" aria-hidden="true" /> How to Reach 100%
                </h2>
                <div className="space-y-3">
                  {[
                    {
                      label: 'Attention Capture',
                      score: scores[0]?.score ?? 0,
                      derived: false,
                      actions: [
                        'Add a bold hero element in the top-left quadrant.',
                        'Use contrasting colors to create an instant focal point.',
                        'Place your key message in the top 30% of the frame.',
                      ],
                    },
                    {
                      label: 'Brand Consistency',
                      score: scores[1]?.score ?? 0,
                      derived: false,
                      actions: [
                        'Ensure brand colors appear in at least 40% of the visual.',
                        'Add a logo watermark at 10–15% opacity as a secondary touchpoint.',
                        'Use consistent typography aligned with your brand guidelines.',
                      ],
                    },
                    {
                      label: 'Text Readability',
                      score: scores[2]?.score ?? 0,
                      derived: false,
                      actions: [
                        'Minimum font size: 28px for headlines, 16px for body copy.',
                        'Add a semi-transparent overlay behind text on busy backgrounds.',
                        'Use max 7 words in the primary CTA for instant comprehension.',
                      ],
                    },
                    {
                      label: 'CTA Effectiveness',
                      score: analysis.cta_effectiveness?.toLowerCase().includes('strong') ? 85 : analysis.cta_effectiveness?.toLowerCase().includes('moderate') ? 65 : 40,
                      derived: true,
                      actions: [
                        'Place CTA button with at least 48px padding for mobile tap targets.',
                        'Use action verbs: "Get", "Start", "Unlock" — not "Click here".',
                        'Surround CTA with negative space to draw the eye.',
                      ],
                    },
                  ].map(({ label, score, derived, actions }) => (
                    <div key={label} className="rounded-maa-control border border-maa bg-maa-cell p-3.5">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-62">{label}</span>
                        <span className={`font-mono text-[10px] ${score >= 80 ? 'text-maa-success' : score >= 60 ? 'text-maa-accent-label' : 'text-maa-warning'}`}>{score}/100</span>
                      </div>
                      {derived && (
                        <div className="mb-2">
                          <FigureNote kind="local-demo" prefix="BANDED IN BROWSER" />
                        </div>
                      )}
                      {score < 100 && (
                        <div className="mt-2 space-y-1.5">
                          {actions.slice(0, score < 60 ? 3 : 2).map((a, i) => (
                            <div key={i} className="flex items-start gap-1.5 text-[10px] leading-relaxed text-maa-45">
                              <ChevronRight size={10} className="mt-0.5 shrink-0 text-maa-accent-label" aria-hidden="true" />{a}
                            </div>
                          ))}
                        </div>
                      )}
                      {score >= 100 && (
                        <p className="mt-1 text-[10px] text-maa-success">Optimal — no action needed</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AI Recommendations */}
            <div className="flex flex-1 flex-col rounded-maa-card border border-maa bg-maa-panel p-6">
              <h2 className="mb-4 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
                AI Recommendations
              </h2>
              <div
                className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-2"
                role="list" aria-label="AI recommendations"
              >
                {displayRecommendations.slice(0, 5).map((rec, i) => (
                  <div
                    key={i}
                    className="flex gap-3 rounded-maa-control border border-maa bg-maa-cell p-3.5"
                    role="listitem"
                  >
                    <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-maa-accent-label" aria-hidden="true" />
                    <p className="text-[11px] leading-relaxed text-maa-62">{rec}</p>
                  </div>
                ))}

                {isAnalyzing && (
                  <div className="maa-pulse flex gap-3 rounded-maa-control border border-maa bg-maa-cell p-3.5">
                    <Sparkles size={14} className="mt-0.5 shrink-0 text-maa-accent-label" aria-hidden="true" />
                    <p className="text-[11px] leading-relaxed text-maa-38">
                      Llama Vision is analyzing your creative…
                    </p>
                  </div>
                )}
                {isGenerating && (
                  <div className="maa-pulse flex gap-3 rounded-maa-control border border-maa bg-maa-cell p-3.5">
                    <Sparkles size={14} className="mt-0.5 shrink-0 text-maa-accent-label" aria-hidden="true" />
                    <p className="text-[11px] leading-relaxed text-maa-38">
                      Flux is generating the optimized creative…
                    </p>
                  </div>
                )}
              </div>

              {/* Auto-Fix button */}
              <MaaButton
                className="mt-4 w-full"
                variant="ghost"
                onClick={handleAutoFix}
                disabled={isAutoFixing || isProcessing || !analysis}
                aria-label="Auto-fix creative using AI recommendations"
              >
                {isAutoFixing ? 'Fixing…' : 'Auto-Fix Creative'}
              </MaaButton>
            </div>

          </div>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes scan {
          0%   { top: 0;    }
          50%  { top: 100%; }
          100% { top: 0;    }
        }
      `}} />
    </div>
  );
}
