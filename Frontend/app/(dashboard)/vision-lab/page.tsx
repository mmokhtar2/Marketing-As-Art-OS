'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Eye, Image as ImageIcon, Sparkles, SlidersHorizontal, CheckCircle2, Star, TrendingUp, AlertTriangle, ChevronRight } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface BackendAnalysis {
  design_quality_score:       number;
  engagement_prediction:      string;
  brand_alignment:            string;
  visual_hierarchy:           string;
  color_effectiveness:        string;
  text_readability:           string;
  cta_effectiveness:          string;
  improvements:               string[];
  platform_suitability:       Record<string, boolean>;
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
    try {
      const res = await fetch(url, options);
      if (!res.ok && attempt < retries) {
        await new Promise(r => setTimeout(r, 600 * 2 ** attempt));
        continue;
      }
      return res;
    } catch (err) {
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
  if (d && typeof d === 'object') return JSON.stringify(d);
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

// Platform display metadata
const PLATFORM_META: Record<string, { label: string; color: string; borderColor: string; description: string }> = {
  instagram: {
    label: 'Instagram',
    color: 'text-pink-300',
    borderColor: 'border-pink-500/40',
    description: 'High-aesthetics, lifestyle & editorial content',
  },
  tiktok: {
    label: 'TikTok',
    color: 'text-cyan-300',
    borderColor: 'border-cyan-500/40',
    description: 'Dynamic, vertical, UGC-style content',
  },
  linkedin: {
    label: 'LinkedIn',
    color: 'text-blue-300',
    borderColor: 'border-blue-500/40',
    description: 'Professional, B2B & corporate branding',
  },
  facebook: {
    label: 'Facebook',
    color: 'text-indigo-300',
    borderColor: 'border-indigo-500/40',
    description: 'Broad B2C reach & product/lifestyle ads',
  },
};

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

  const [isAnalyzing,  setIsAnalyzing]  = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAutoFixing, setIsAutoFixing] = useState(false);
  const [error,        setError]        = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isProcessing = isAnalyzing || isGenerating || isAutoFixing;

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
  const recommendedPlatform: string | null =
    analysis?.recommended_platform ||
    (analysis?.platform_suitability
      ? ['instagram', 'linkedin', 'tiktok', 'facebook'].find(p => analysis.platform_suitability[p]) ?? null
      : null);

  // ── Stage 1: Analyze ────────────────────────────────────────────────────
  const analyzeImage = useCallback(async (file: File): Promise<BackendAnalysis | null> => {
    setIsAnalyzing(true);
    setError(null);
    setAnalysis(null);
    setScores([]);
    setGrade('');
    setRecommendations([]);
    setGeneratedB64(null);

    try {
      const base64 = await fileToBase64(file);

      const res = await fetchWithRetry(`${BACKEND}/api/vision/analyze`, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY,
        },
        body: JSON.stringify({ image_base64: base64, context: 'marketing creative' }),
      });

      const body = await res.json().catch(() => ({})) as Record<string, unknown>;

      if (!res.ok) {
        throw new Error(extractDetail(body, res.status));
      }

      const a = (body.analysis ?? body) as BackendAnalysis;
      setAnalysis(a);

      const derived = deriveScores(a);
      setScores(derived);
      setGrade(deriveGrade(derived));
      setRecommendations(a.improvements ?? []);

      return a;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision analysis failed');
      return null;
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  // ── Stage 2: Generate ───────────────────────────────────────────────────
  const generateCreative = useCallback(async (a: BackendAnalysis, prompt?: string): Promise<void> => {
    setIsGenerating(true);
    try {
      const finalPrompt = prompt
        ?? `Professional marketing creative. Visual style: ${a.visual_hierarchy}. Brand tone: ${a.brand_alignment}. Improvements: ${(a.improvements ?? []).slice(0, 2).join('. ')}.`;

      const res = await fetchWithRetry(`${BACKEND}/api/image/generate`, {
        method:  'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY,
        },
        body: JSON.stringify({
          prompt: finalPrompt, brand_name: '',
          style: 'professional marketing ad', width: 1024, height: 1024,
        }),
      });

      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok) { console.warn('Image generation failed:', extractDetail(body, res.status)); return; }

      const gen = body as unknown as BackendGeneration;
      if (gen.image_base64) {
        const dataUrl = `data:image/png;base64,${gen.image_base64}`;
        setGeneratedB64(dataUrl);
        setPreviewUrl(dataUrl);
      }
    } catch (err) {
      console.warn('Image generation error:', err);
    } finally {
      setIsGenerating(false);
    }
  }, []);

  // ── Full pipeline ────────────────────────────────────────────────────────
  const runPipeline = useCallback(async (file: File) => {
    const a = await analyzeImage(file);
    if (!a) return;
    await generateCreative(a);
  }, [analyzeImage, generateCreative]);

  // ── File handlers ────────────────────────────────────────────────────────
  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline]);

  const handleUploadClick = useCallback(() => fileInputRef.current?.click(), []);
  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline]);
  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); }, []);

  // ── Auto-Fix ─────────────────────────────────────────────────────────────
  const handleAutoFix = useCallback(async () => {
    if (!analysis || isProcessing) return;
    setIsAutoFixing(true);
    setError(null);
    try {
      const fixPrompt = [
        'Optimized marketing creative.',
        `Apply these specific improvements: ${(analysis.improvements ?? []).slice(0, 3).join('. ')}.`,
        `Maintain brand tone: ${analysis.brand_alignment}.`,
        `Color direction: ${analysis.color_effectiveness}.`,
      ].join(' ');
      await generateCreative(analysis, fixPrompt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto-fix failed');
    } finally {
      setIsAutoFixing(false);
    }
  }, [analysis, generateCreative, isProcessing]);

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
  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 overflow-hidden bg-black text-white">

      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale-[0.2]"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/31.jpg')" }}
      />

      <div className="relative z-10 w-full max-w-[1600px] mx-auto flex flex-col h-full gap-6 transform scale-[0.85] origin-top">

        {/* Header */}
        <div className="flex justify-between items-center border-b border-white/10 pb-4">
          <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3">
            <Eye className="text-pink-400" /> Vision Lab
          </h1>
          <button
            onClick={handleUploadClick}
            disabled={isProcessing}
            aria-label="Upload a creative image for AI analysis"
            className="px-6 py-2 bg-pink-600 text-white rounded-full text-xs font-bold uppercase hover:bg-pink-500 transition-all shadow-[0_0_15px_rgba(236,72,153,0.4)] disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isProcessing ? 'Processing...' : 'Upload Creative'}
          </button>
          <input
            ref={fileInputRef} type="file" accept="image/*"
            className="hidden" onChange={handleFileChange} aria-hidden="true"
          />
        </div>

        {/* Error banner — only for hard errors (500, network failures) */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2 text-xs text-red-300 font-mono leading-relaxed break-words">
            {error}
          </div>
        )}

        {/* Main content */}
        <div className="flex flex-col lg:flex-row gap-6 h-full">

          {/* ── Left: Preview panel ── */}
          <div
            className="flex-1 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col relative shadow-[0_0_30px_rgba(0,0,0,0.3)]"
            onDrop={handleDrop} onDragOver={handleDragOver}
            role="region" aria-label="Creative preview and drop zone"
          >
            {/* Status badge */}
            <div className="absolute top-4 right-4 bg-transparent border border-pink-500/30 px-3 py-1 rounded-full text-[10px] font-mono flex items-center gap-2 text-pink-400">
              <Sparkles size={12} className={isProcessing ? 'animate-pulse' : ''} />
              {statusLabel}
            </div>

            {/* Image preview */}
            <div className="flex-1 border border-dashed border-white/20 rounded-2xl bg-transparent flex items-center justify-center relative overflow-hidden group min-h-[300px]">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={generatedB64 ? 'AI-generated creative' : 'Uploaded creative'}
                  className="w-full h-full object-contain rounded-2xl"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 text-white/20">
                  <ImageIcon size={64} />
                  <p className="text-xs uppercase tracking-widest font-bold">Drop image or click Upload</p>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-pink-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
              {isProcessing && (
                <div className="absolute top-0 left-0 w-full h-1 bg-pink-500 shadow-[0_0_15px_rgba(236,72,153,1)] animate-[scan_3s_ease-in-out_infinite] z-20" />
              )}
            </div>

            {/* Analysis metadata */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
              {[
                { label: 'Overall Verdict',  value: analysis?.overall_verdict },
                { label: 'Engagement',       value: analysis?.engagement_prediction },
                { label: 'Brand Alignment',  value: analysis?.brand_alignment },
                { label: 'CTA Strength',     value: analysis?.cta_effectiveness },
              ].map(({ label, value }) => (
                <div key={label} className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                  <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">{label}</p>
                  <p className="text-[11px] text-pink-300 font-mono leading-relaxed line-clamp-2">
                    {isAnalyzing ? '…' : (value ?? '—')}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* ── Right: Scoring + Recommendations ── */}
          <div className="w-full lg:w-96 flex flex-col gap-6">

            {/* Creative Scoring */}
            <div className="bg-transparent border border-white/10 rounded-3xl p-6 shadow-[0_0_20px_rgba(0,0,0,0.2)]">
              <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-4 flex items-center gap-2">
                <SlidersHorizontal size={14} /> Creative Scoring
                {grade && (
                  <span className="ml-auto text-pink-400 font-black text-xs">{grade}</span>
                )}
              </h3>

              <div className="space-y-4" aria-label="Creative scoring metrics">
                {displayScores.map((s, i) => (
                  <div key={i} aria-label={`${s.metric}: ${s.score} out of 100`}>
                    <div className="flex justify-between text-xs mb-1 font-mono uppercase tracking-tighter">
                      <span>{s.metric}</span>
                      <span className="text-pink-400 font-bold">
                        {isAnalyzing ? '—' : `${s.score}/100`}
                      </span>
                    </div>
                    <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-pink-500 transition-all duration-700"
                        style={{ width: `${isAnalyzing ? 0 : s.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* ── Recommended Platform ── */}
              {recommendedPlatform && !isAnalyzing && (() => {
                const meta = PLATFORM_META[recommendedPlatform] ?? {
                  label: recommendedPlatform,
                  color: 'text-pink-300',
                  borderColor: 'border-pink-500/40',
                  description: '',
                };
                return (
                  <div className="mt-5 pt-4 border-t border-white/10">
                    <p className="text-[9px] text-white/30 uppercase tracking-widest mb-2 flex items-center gap-1">
                      <Star size={9} className="text-yellow-400" /> Recommended Platform
                    </p>
                    <div className={`flex items-start gap-3 p-3 rounded-xl border bg-white/5 ${meta.borderColor}`}>
                      <div className="flex-1">
                        <p className={`text-sm font-bold uppercase tracking-wider ${meta.color}`}>{meta.label}</p>
                        <p className="text-[10px] text-white/50 mt-0.5 leading-relaxed">
                          {analysis?.recommended_platform_reason || meta.description}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Platform suitability pills */}
              {analysis?.platform_suitability && !isAnalyzing && (
                <div className="mt-4 pt-3 border-t border-white/10">
                  <p className="text-[9px] text-white/30 uppercase tracking-widest mb-2">Platform Fit</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(analysis.platform_suitability).map(([platform, suitable]) => {
                      const meta = PLATFORM_META[platform];
                      const isRecommended = platform === recommendedPlatform;
                      return (
                        <span
                          key={platform}
                          title={meta?.description}
                          className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                            suitable
                              ? isRecommended
                                ? `${meta?.color ?? 'text-pink-300'} ${meta?.borderColor ?? 'border-pink-500/40'} bg-white/10`
                                : 'text-pink-300 border-pink-500/30 bg-pink-500/10'
                              : 'text-white/20 border-white/10 bg-white/5'
                          }`}
                        >
                          {isRecommended && <Star size={8} className="text-yellow-400" />}
                          {meta?.label ?? platform}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Detailed dimension feedback — how to reach 100% per metric */}
            {analysis && scores.length > 0 && !isAnalyzing && (
              <div className="bg-transparent border border-white/10 rounded-3xl p-5 shadow-[0_0_20px_rgba(0,0,0,0.2)]">
                <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-3 flex items-center gap-2">
                  <TrendingUp size={13} className="text-pink-400" /> How to Reach 100%
                </h3>
                <div className="space-y-3">
                  {[
                    {
                      label: 'Attention Capture',
                      score: scores[0]?.score ?? 0,
                      actions: [
                        'Add a bold hero element in the top-left quadrant.',
                        'Use contrasting colors to create an instant focal point.',
                        'Place your key message in the top 30% of the frame.',
                      ],
                    },
                    {
                      label: 'Brand Consistency',
                      score: scores[1]?.score ?? 0,
                      actions: [
                        'Ensure brand colors appear in at least 40% of the visual.',
                        'Add a logo watermark at 10–15% opacity as a secondary touchpoint.',
                        'Use consistent typography aligned with your brand guidelines.',
                      ],
                    },
                    {
                      label: 'Text Readability',
                      score: scores[2]?.score ?? 0,
                      actions: [
                        'Minimum font size: 28px for headlines, 16px for body copy.',
                        'Add a semi-transparent overlay behind text on busy backgrounds.',
                        'Use max 7 words in the primary CTA for instant comprehension.',
                      ],
                    },
                    {
                      label: 'CTA Effectiveness',
                      score: analysis.cta_effectiveness?.toLowerCase().includes('strong') ? 85 : analysis.cta_effectiveness?.toLowerCase().includes('moderate') ? 65 : 40,
                      actions: [
                        'Place CTA button with at least 48px padding for mobile tap targets.',
                        'Use action verbs: "Get", "Start", "Unlock" — not "Click here".',
                        'Surround CTA with negative space to draw the eye.',
                      ],
                    },
                  ].map(({ label, score, actions }) => (
                    <div key={label} className="bg-white/5 rounded-xl p-3 border border-white/8">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-bold text-pink-300 uppercase tracking-wider">{label}</span>
                        <span className={`text-[10px] font-mono ${score >= 80 ? 'text-emerald-400' : score >= 60 ? 'text-amber-400' : 'text-red-400'}`}>{score}/100</span>
                      </div>
                      {score < 100 && (
                        <div className="mt-1.5 space-y-1">
                          {actions.slice(0, score < 60 ? 3 : 2).map((a, i) => (
                            <div key={i} className="flex items-start gap-1.5 text-[10px] text-white/50 leading-relaxed">
                              <ChevronRight size={10} className="text-pink-400 shrink-0 mt-0.5" />{a}
                            </div>
                          ))}
                        </div>
                      )}
                      {score >= 100 && (
                        <p className="text-[10px] text-emerald-400 mt-1">✓ Optimal — no action needed</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AI Recommendations */}
            <div className="flex-1 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col shadow-[0_0_20px_rgba(0,0,0,0.2)]">
              <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-4">
                AI Recommendations
              </h3>
              <div
                className="space-y-3 flex-1 overflow-y-auto pr-2 scrollbar-hide"
                role="list" aria-label="AI recommendations"
              >
                {displayRecommendations.slice(0, 5).map((rec, i) => (
                  <div
                    key={i}
                    className="flex gap-3 bg-white/5 p-3 rounded-xl border border-white/5 hover:border-pink-500/20 transition-all"
                    role="listitem"
                  >
                    <CheckCircle2 size={16} className="text-pink-400 shrink-0 mt-0.5" aria-hidden />
                    <p className="text-xs text-white/70 leading-relaxed italic">{rec}</p>
                  </div>
                ))}

                {isAnalyzing && (
                  <div className="flex gap-3 bg-white/3 p-3 rounded-xl border border-pink-500/10 animate-pulse">
                    <Sparkles size={16} className="text-pink-400/50 shrink-0 mt-0.5" />
                    <p className="text-xs text-white/30 leading-relaxed italic">
                      Llama Vision is analyzing your creative…
                    </p>
                  </div>
                )}
                {isGenerating && (
                  <div className="flex gap-3 bg-white/3 p-3 rounded-xl border border-pink-500/10 animate-pulse">
                    <Sparkles size={16} className="text-pink-400/50 shrink-0 mt-0.5" />
                    <p className="text-xs text-white/30 leading-relaxed italic">
                      Flux is generating the optimized creative…
                    </p>
                  </div>
                )}
              </div>

              {/* Auto-Fix button */}
              <button
                onClick={handleAutoFix}
                disabled={isAutoFixing || isProcessing || !analysis}
                aria-label="Auto-fix creative using AI recommendations"
                className="w-full mt-4 py-3 bg-transparent hover:bg-pink-500/10 border border-white/20 hover:border-pink-500/40 rounded-xl text-xs font-bold uppercase tracking-widest transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isAutoFixing ? 'Fixing…' : 'Auto-Fix Creative'}
              </button>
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