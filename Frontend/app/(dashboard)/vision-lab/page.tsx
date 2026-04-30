'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Eye, Image as ImageIcon, Sparkles, SlidersHorizontal, CheckCircle2 } from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

interface AnalysisResult {
  visual_style: string;
  brand_alignment: string;
  quality_signals: string[];
  description: string;
}

interface GenerationResult {
  image_url: string;
  prompt_used: string;
  style: string;
}

interface ScoreMetric {
  metric: string;
  score: number;
}

interface ScoringResult {
  scores: ScoreMetric[];
  recommendations: string[];
  overall_score: number;
  grade: string;
}

async function fetchWithRetry(url: string, options: RequestInit, retries = 2): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, options);
      if (!res.ok && attempt < retries) {
        await new Promise(r => setTimeout(r, 500 * Math.pow(2, attempt)));
        continue;
      }
      return res;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 500 * Math.pow(2, attempt)));
    }
  }
  throw new Error('Max retries exceeded');
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function VisionLab() {
  const [uploadedFile,   setUploadedFile]   = useState<File | null>(null);
  const [previewUrl,     setPreviewUrl]     = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [generatedImage, setGeneratedImage] = useState<GenerationResult | null>(null);
  const [scoringResult,  setScoringResult]  = useState<ScoringResult | null>(null);
  const [isAnalyzing,    setIsAnalyzing]    = useState(false);
  const [isGenerating,   setIsGenerating]   = useState(false);
  const [isScoring,      setIsScoring]      = useState(false);
  const [isAutoFixing,   setIsAutoFixing]   = useState(false);
  const [error,          setError]          = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isProcessing = isAnalyzing || isGenerating || isScoring || isAutoFixing;

  const displayScores: ScoreMetric[] = scoringResult?.scores?.length
    ? scoringResult.scores
    : [
        { metric: 'Attention Capture', score: 92 },
        { metric: 'Brand Consistency', score: 85 },
        { metric: 'Text Readability',  score: 76 },
      ];

  const displayRecommendations: string[] = scoringResult?.recommendations?.length
    ? scoringResult.recommendations
    : analysisResult?.quality_signals?.length
    ? analysisResult.quality_signals
    : [
        'Increase contrast on the main CTA button by 15%.',
        'Subject face is positioned too low; move up 50px for optimal eye-tracking.',
        'Color palette aligns well with "Growth" emotional triggers.',
      ];

  const runPipeline = useCallback(async (file: File) => {
    setError(null);
    setAnalysisResult(null);
    setScoringResult(null);
    setGeneratedImage(null);

    setIsAnalyzing(true);
    let analysis: AnalysisResult | null = null;
    try {
      const base64 = await fileToBase64(file);
      const res = await fetchWithRetry(`${BACKEND}/api/vision/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: base64,
          media_type: file.type,
          model: 'meta/llama-4-scout-17b-16e-instruct',
          analysis_type: 'creative_marketing',
        }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as { detail?: string }).detail ?? `Analysis error ${res.status}`);
      }
      analysis = (await res.json()) as AnalysisResult;
      setAnalysisResult(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
      setIsAnalyzing(false);
      return;
    } finally {
      setIsAnalyzing(false);
    }

    setIsGenerating(true);
    let generation: GenerationResult | null = null;
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/vision/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Marketing creative: ${analysis.visual_style}. Brand: ${analysis.brand_alignment}.`,
          model: 'picasso',
          style: analysis.visual_style ?? 'marketing',
          quality_signals: analysis.quality_signals ?? [],
        }),
      });
      if (res.ok) {
        generation = (await res.json()) as GenerationResult;
        setGeneratedImage(generation);
        if (generation.image_url) setPreviewUrl(generation.image_url);
      }
    } catch {
      // generation non-critical — continue to scoring
    } finally {
      setIsGenerating(false);
    }

    setIsScoring(true);
    try {
      const res = await fetchWithRetry(`${BACKEND}/api/vision/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          analysis,
          generation: generation ?? null,
          model: 'nvidia/nemotron-70b',
          scoring_dimensions: ['attention_capture', 'brand_consistency', 'text_readability'],
        }),
      });
      if (res.ok) {
        const scoring = (await res.json()) as ScoringResult;
        setScoringResult(scoring);
      }
    } catch {
      // scoring non-critical
    } finally {
      setIsScoring(false);
    }
  }, []);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline]);

  const handleUploadClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setUploadedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    runPipeline(file);
  }, [runPipeline]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  }, []);

  const handleAutoFix = useCallback(async () => {
    if (!analysisResult) return;
    setIsAutoFixing(true);
    setError(null);
    try {
      const fixPrompt = scoringResult?.recommendations?.slice(0, 3).join('. ') ?? 'Improve engagement and brand alignment';
      const res = await fetchWithRetry(`${BACKEND}/api/vision/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Optimized marketing creative. Improvements: ${fixPrompt}. Style: ${analysisResult.visual_style}.`,
          model: 'picasso',
          style: analysisResult.visual_style ?? 'marketing',
          auto_fix: true,
          previous_scores: scoringResult?.scores ?? [],
        }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as { detail?: string }).detail ?? `Auto-fix error ${res.status}`);
      }
      const generation = (await res.json()) as GenerationResult;
      setGeneratedImage(generation);
      if (generation.image_url) setPreviewUrl(generation.image_url);

      const scoreRes = await fetchWithRetry(`${BACKEND}/api/vision/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          analysis: analysisResult,
          generation,
          model: 'nvidia/nemotron-70b',
          scoring_dimensions: ['attention_capture', 'brand_consistency', 'text_readability'],
        }),
      });
      if (scoreRes.ok) {
        const scoring = (await scoreRes.json()) as ScoringResult;
        setScoringResult(scoring);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto-fix failed');
    } finally {
      setIsAutoFixing(false);
    }
  }, [analysisResult, scoringResult]);

  // suppress unused-var warning for uploadedFile (kept for future use)
  void uploadedFile;

  return (
    <div className="relative w-full h-full min-h-screen flex flex-col p-8 overflow-hidden bg-black text-white">

      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale-[0.2]"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/31.jpg')" }}
      />

      <div className="relative z-10 w-full max-w-[1600px] mx-auto flex flex-col h-full gap-6 transform scale-[0.85] origin-top">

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

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-2 text-xs text-red-300 font-mono">
            {error}
          </div>
        )}

        <div className="flex flex-col lg:flex-row gap-6 h-full">

          <div
            className="flex-1 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col relative shadow-[0_0_30px_rgba(0,0,0,0.3)]"
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            role="region"
            aria-label="Creative preview and drop zone"
          >
            <div className="absolute top-4 right-4 bg-transparent border border-pink-500/30 px-3 py-1 rounded-full text-[10px] font-mono flex items-center gap-2 text-pink-400">
              <Sparkles size={12} className={isProcessing ? 'animate-pulse' : ''} />
              {isAnalyzing
                ? 'llama-vision Analyzing...'
                : isGenerating
                ? 'Picasso Generating...'
                : isScoring
                ? 'nemotron-70b Scoring...'
                : isAutoFixing
                ? 'Auto-Fixing...'
                : 'AI Analyzing'}
            </div>

            <div className="flex-1 border border-dashed border-white/20 rounded-2xl bg-transparent flex items-center justify-center relative overflow-hidden group">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={generatedImage ? 'AI-generated creative' : 'Uploaded creative'}
                  className="w-full h-full object-contain rounded-2xl"
                />
              ) : (
                <ImageIcon size={64} className="text-white/10" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-pink-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="absolute top-0 left-0 w-full h-1 bg-pink-500 shadow-[0_0_15px_rgba(236,72,153,1)] animate-[scan_3s_ease-in-out_infinite] z-20" />
            </div>

            {analysisResult && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                  <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">Visual Style</p>
                  <p className="text-[11px] text-pink-300 font-mono truncate">{analysisResult.visual_style}</p>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                  <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">Brand Alignment</p>
                  <p className="text-[11px] text-pink-300 font-mono truncate">{analysisResult.brand_alignment}</p>
                </div>
              </div>
            )}
          </div>

          <div className="w-full lg:w-96 flex flex-col gap-6">

            <div className="bg-transparent border border-white/10 rounded-3xl p-6 shadow-[0_0_20px_rgba(0,0,0,0.2)]">
              <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-4 flex items-center gap-2">
                <SlidersHorizontal size={14} /> Creative Scoring
                {scoringResult && (
                  <span className="ml-auto text-pink-400 font-black text-xs">{scoringResult.grade}</span>
                )}
              </h3>
              <div className="space-y-4" aria-label="Creative scoring metrics">
                {(isScoring
                  ? [
                      { metric: 'Attention Capture', score: 0 },
                      { metric: 'Brand Consistency',  score: 0 },
                      { metric: 'Text Readability',   score: 0 },
                    ]
                  : displayScores
                ).map((s, i) => (
                  <div key={i} aria-label={`${s.metric}: ${s.score} out of 100`}>
                    <div className="flex justify-between text-xs mb-1 font-mono uppercase tracking-tighter">
                      <span>{s.metric}</span>
                      <span className="text-pink-400 font-bold">{isScoring ? '—' : `${s.score}/100`}</span>
                    </div>
                    <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-pink-500 transition-all duration-700"
                        style={{ width: `${isScoring ? 0 : s.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex-1 bg-transparent border border-white/10 rounded-3xl p-6 flex flex-col shadow-[0_0_20px_rgba(0,0,0,0.2)]">
              <h3 className="text-xs font-bold uppercase tracking-widest text-white/50 mb-4">AI Recommendations</h3>
              <div className="space-y-3 flex-1 overflow-y-auto pr-2 scrollbar-hide" role="list" aria-label="AI recommendations">
                {displayRecommendations.slice(0, 5).map((rec, i) => (
                  <div key={i} className="flex gap-3 bg-white/5 p-3 rounded-xl border border-white/5 hover:border-pink-500/20 transition-all" role="listitem">
                    <CheckCircle2 size={16} className="text-pink-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-xs text-white/70 leading-relaxed italic">{rec}</p>
                  </div>
                ))}
                {(isAnalyzing || isGenerating) && (
                  <div className="flex gap-3 bg-white/3 p-3 rounded-xl border border-pink-500/10 animate-pulse">
                    <Sparkles size={16} className="text-pink-400/50 shrink-0 mt-0.5" />
                    <p className="text-xs text-white/30 leading-relaxed italic">
                      {isAnalyzing ? 'llama-vision processing image...' : 'Picasso generating creative...'}
                    </p>
                  </div>
                )}
              </div>
              <button
                onClick={handleAutoFix}
                disabled={isAutoFixing || isProcessing || !analysisResult}
                aria-label="Auto-fix creative using AI recommendations"
                className="w-full mt-4 py-3 bg-transparent hover:bg-pink-500/10 border border-white/20 hover:border-pink-500/40 rounded-xl text-xs font-bold uppercase tracking-widest transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isAutoFixing ? 'Fixing...' : 'Auto-Fix Creative'}
              </button>
            </div>

          </div>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `@keyframes scan { 0% { top: 0; } 50% { top: 100%; } 100% { top: 0; } }` }} />
    </div>
  );
}
