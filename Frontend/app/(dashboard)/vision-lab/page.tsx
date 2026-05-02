'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Eye, Image as ImageIcon, Sparkles, SlidersHorizontal, CheckCircle2 } from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ─────────────────────────────────────────────────────────────────────────────
// REAL backend response shapes (POST /api/vision/analyze)
// Returns: { status: "SUCCESS", analysis: BackendAnalysis }
// ─────────────────────────────────────────────────────────────────────────────
interface BackendAnalysis {
  design_quality_score:  number;           // 0–10
  engagement_prediction: string;           // "High" | "Medium" | "Low"
  brand_alignment:       string;
  visual_hierarchy:      string;
  color_effectiveness:   string;
  text_readability:      string;
  cta_effectiveness:     string;
  improvements:          string[];
  platform_suitability:  Record<string, boolean>;
  overall_verdict:       string;
}

// POST /api/image/generate → { status, image_base64, prompt }
interface BackendGeneration {
  image_base64: string;
  prompt:       string;
}

// Derived UI shape — scores built from BackendAnalysis fields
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

/**
 * Extract a plain string from any FastAPI error body.
 * detail can be string | array | object.
 */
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

/**
 * Derive 0-100 numeric scores from the vision analysis text fields.
 * Uses design_quality_score (0-10 → ×10) as the anchor,
 * then adjusts the other two based on the text sentiment of each field.
 */
function deriveScores(a: BackendAnalysis): ScoreMetric[] {
  const base = Math.min(100, Math.round((a.design_quality_score ?? 5) * 10));

  const textScore = (field: string): number => {
    const lower = (field ?? '').toLowerCase();
    if (/excellent|strong|high|great|clear|effective|outstanding/.test(lower)) return Math.min(100, base + 8);
    if (/poor|weak|low|unclear|ineffective|lacking/.test(lower))              return Math.max(20, base - 15);
    return base;
  };

  return [
    { metric: 'Attention Capture',  score: base },
    { metric: 'Brand Consistency',  score: textScore(a.brand_alignment) },
    { metric: 'Text Readability',   score: textScore(a.text_readability) },
  ];
}

function deriveGrade(scores: ScoreMetric[]): string {
  const avg = scores.reduce((s, m) => s + m.score, 0) / scores.length;
  if (avg >= 85) return 'A';
  if (avg >= 70) return 'B';
  if (avg >= 55) return 'C';
  return 'D';
}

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

  // ── Stage 1: Analyze — POST /api/vision/analyze ──────────────────────────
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Correct payload for backend POST /api/vision/analyze
          image_base64: base64,
          context:      'marketing creative',   // matches BackendVisionRequest.context
        }),
      });

      const body = await res.json().catch(() => ({})) as Record<string, unknown>;

      if (!res.ok) {
        throw new Error(extractDetail(body, res.status));
      }

      // Backend returns { status: "SUCCESS", analysis: { ... } }
      const a = (body.analysis ?? body) as BackendAnalysis;
      setAnalysis(a);

      const derived  = deriveScores(a);
      const g        = deriveGrade(derived);
      setScores(derived);
      setGrade(g);
      setRecommendations(a.improvements ?? []);

      return a;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision analysis failed');
      return null;
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  // ── Stage 2: Generate — POST /api/image/generate ─────────────────────────
  const generateCreative = useCallback(async (a: BackendAnalysis, prompt?: string): Promise<void> => {
    setIsGenerating(true);
    try {
      const finalPrompt = prompt
        ?? `Professional marketing creative. Visual style: ${a.visual_hierarchy}. Brand tone: ${a.brand_alignment}. Improvements: ${(a.improvements ?? []).slice(0, 2).join('. ')}.`;

      const res = await fetchWithRetry(`${BACKEND}/api/image/generate`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Correct payload for POST /api/image/generate
          prompt:     finalPrompt,
          brand_name: '',
          style:      'professional marketing ad',
          width:      1024,
          height:     1024,
        }),
      });

      const body = await res.json().catch(() => ({})) as Record<string, unknown>;

      if (!res.ok) {
        // Generation failing is non-critical — log but don't surface
        console.warn('Image generation failed:', extractDetail(body, res.status));
        return;
      }

      // Backend returns { status, image_base64, prompt }
      const gen = body as unknown as BackendGeneration;
      if (gen.image_base64) {
        const dataUrl = `data:image/png;base64,${gen.image_base64}`;
        setGeneratedB64(dataUrl);
        setPreviewUrl(dataUrl);
      }
    } catch (err) {
      // Non-critical — preview stays on the uploaded image
      console.warn('Image generation error:', err);
    } finally {
      setIsGenerating(false);
    }
  }, []);

  // ── Full pipeline triggered on upload ─────────────────────────────────────
  const runPipeline = useCallback(async (file: File) => {
    const a = await analyzeImage(file);
    if (!a) return;
    await generateCreative(a);
  }, [analyzeImage, generateCreative]);

  // ── File input handlers ───────────────────────────────────────────────────
  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline]);

  const handleUploadClick  = useCallback(() => fileInputRef.current?.click(), []);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  }, []);

  // ── Auto-Fix: regenerate with improvements applied ────────────────────────
  const handleAutoFix = useCallback(async () => {
    if (!analysis) return;
    setIsAutoFixing(true);
    setError(null);
    try {
      const fixPrompt = [
        `Optimized marketing creative.`,
        `Apply improvements: ${(analysis.improvements ?? []).slice(0, 3).join('. ')}.`,
        `Color: ${analysis.color_effectiveness}.`,
        `CTA: ${analysis.cta_effectiveness}.`,
      ].join(' ');

      await generateCreative(analysis, fixPrompt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto-fix failed');
    } finally {
      setIsAutoFixing(false);
    }
  }, [analysis, generateCreative]);

  // ── Status label ──────────────────────────────────────────────────────────
  const statusLabel =
    isAnalyzing  ? 'Llama Vision analyzing...'    :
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
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
            aria-hidden="true"
          />
        </div>

        {/* Error banner — always shows real error text, never [object Object] */}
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
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            role="region"
            aria-label="Creative preview and drop zone"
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

            {/* Analysis metadata — populated from real /api/vision/analyze response */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">Overall Verdict</p>
                <p className="text-[11px] text-pink-300 font-mono truncate">
                  {isAnalyzing ? '…' : (analysis?.overall_verdict ?? '—')}
                </p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">Engagement</p>
                <p className="text-[11px] text-pink-300 font-mono truncate">
                  {isAnalyzing ? '…' : (analysis?.engagement_prediction ?? '—')}
                </p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">Brand Alignment</p>
                <p className="text-[11px] text-pink-300 font-mono truncate">
                  {isAnalyzing ? '…' : (analysis?.brand_alignment ?? '—')}
                </p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">CTA Strength</p>
                <p className="text-[11px] text-pink-300 font-mono truncate">
                  {isAnalyzing ? '…' : (analysis?.cta_effectiveness ?? '—')}
                </p>
              </div>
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

              {/* Platform suitability pills — real data from analyze */}
              {analysis?.platform_suitability && (
                <div className="mt-4 pt-4 border-t border-white/10">
                  <p className="text-[9px] text-white/30 uppercase tracking-widest mb-2">Platform Fit</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(analysis.platform_suitability).map(([platform, suitable]) => (
                      <span
                        key={platform}
                        className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                          suitable
                            ? 'text-pink-300 border-pink-500/40 bg-pink-500/10'
                            : 'text-white/20 border-white/10 bg-white/5'
                        }`}
                      >
                        {platform}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* AI Recommendations */}
            <div className="flex-1 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col shadow-[0_0_20px_rgba(0,0,0,0.2)]">
              <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-4">
                AI Recommendations
              </h3>
              <div
                className="space-y-3 flex-1 overflow-y-auto pr-2 scrollbar-hide"
                role="list"
                aria-label="AI recommendations"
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

                {/* In-progress placeholder */}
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