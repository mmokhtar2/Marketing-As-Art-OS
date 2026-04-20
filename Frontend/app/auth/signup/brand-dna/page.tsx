'use client';
import React, { useState, useRef } from 'react';
import {
  ShieldCheck, Fingerprint, Zap, UploadCloud,
  ChevronRight, Target, Camera, Sparkles, CheckCircle, AlertCircle, Palette
} from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

const TONE_OPTIONS = [
  'Bold & Disruptive','Luxury & Premium','Friendly & Approachable',
  'Professional & Corporate','Creative & Artistic','Minimalist & Clean',
  'Energetic & Youthful','Authoritative & Expert'
];
const INDUSTRY_OPTIONS = [
  'Luxury & Lifestyle','Technology & SaaS','E-Commerce & Retail',
  'Fashion & Beauty','Health & Wellness','Food & Beverage',
  'Real Estate','Finance & Investment','Education & Coaching',
  'Marketing & Creative Agency','Travel & Hospitality','Other'
];
const PLATFORM_OPTIONS = [
  'Platform Focus: TikTok / Reels','Platform Focus: Instagram',
  'Platform Focus: LinkedIn','Platform Focus: Twitter / X',
  'Platform Focus: YouTube','Multi-Platform'
];
const CREATOR_OPTIONS = [
  'Individual Content Creator','Brand / Business',
  'Marketing Agency','E-Commerce Store',
  'SaaS / Tech Company','Personal Brand'
];

function BrandDNAResult({ data }: { data: Record<string, unknown> }) {
  const fields = [
    { key: 'positioning_statement', label: 'Positioning' },
    { key: 'brand_voice', label: 'Brand Voice' },
    { key: 'tagline', label: 'Tagline' },
    { key: 'brand_archetype', label: 'Archetype' },
    { key: 'competitive_advantage', label: 'Advantage' },
  ];
  return (
    <div className="space-y-3">
      {fields.map(({ key, label }) => data[key] ? (
        <div key={key} className="bg-[#F97316]/10 border border-[#F97316]/20 rounded-xl px-4 py-3">
          <p className="text-[#F97316] text-[9px] uppercase tracking-[3px] font-bold mb-1">{label}</p>
          <p className="text-[#FFF7ED] text-xs leading-relaxed">{String(data[key])}</p>
        </div>
      ) : null)}
      {Array.isArray(data.key_differentiators) && data.key_differentiators.length > 0 && (
        <div className="bg-[#F97316]/10 border border-[#F97316]/20 rounded-xl px-4 py-3">
          <p className="text-[#F97316] text-[9px] uppercase tracking-[3px] font-bold mb-2">Differentiators</p>
          <div className="flex flex-wrap gap-2">
            {(data.key_differentiators as string[]).map((d, i) => (
              <span key={i} className="bg-[#F97316]/20 text-[#FFEDD5] text-[10px] px-2 py-1 rounded-lg">{d}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function BrandDNAPage() {
  const router = useRouter();

  const [brandName, setBrandName]               = useState('Marketing As Art');
  const [slogan, setSlogan]                     = useState("We don't spray and pray. We paint with precision.");
  const [industry, setIndustry]                 = useState('Luxury & Lifestyle');
  const [tone, setTone]                         = useState('Bold & Disruptive');
  const [productService, setProductService]     = useState('');
  const [targetMarket, setTargetMarket]         = useState('');
  const [creatorType, setCreatorType]           = useState(CREATOR_OPTIONS[0]);
  const [platform, setPlatform]                 = useState(PLATFORM_OPTIONS[0]);
  const [colors, setColors]                     = useState(['#F97316','#FFEDD5','#7C2D12','#FFF7ED']);

  // File / vision
  const [fileName, setFileName]                 = useState<string | null>(null);
  const [visionAnalysis, setVisionAnalysis]     = useState<string | null>(null);
  const [visionLoading, setVisionLoading]       = useState(false);

  // AI state
  const [loading, setLoading]     = useState(false);
  const [aiResult, setAiResult]   = useState<Record<string, unknown> | null>(null);
  const [error, setError]         = useState<string | null>(null);
  const [saved, setSaved]         = useState(false);

  const colorRefs = [
    useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null),
  ];

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string).split(',')[1];
      setVisionLoading(true);
      try {
        const res = await fetch(`${BACKEND}/api/vision/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_base64: base64,
            context: 'This is a brand asset / logo / media kit. Extract brand identity signals: colors used, tone, style, keywords visible, design aesthetic. Return as a plain text summary.'
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const summary = data.analysis?.overall_verdict || data.analysis?.brand_alignment || '';
          setVisionAnalysis(summary);
        }
      } catch { /* silent — brand DNA still works without vision */ }
      finally { setVisionLoading(false); }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerate = async () => {
    if (!productService.trim()) { setError('Please describe your product or service first.'); return; }
    setLoading(true); setError(null); setAiResult(null);
    try {
      const res = await fetch(`${BACKEND}/api/brand/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_name: brandName, industry, tone,
          colors: colors.join(', '),
          product_service: `${productService}${visionAnalysis ? `. Visual brand file analysis: ${visionAnalysis}` : ''}`,
          target_market: targetMarket || slogan,
        }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || `Server error ${res.status}`); }
      const data = await res.json();
      if (data.status === 'SUCCESS' && data.brand_dna) { setAiResult(data.brand_dna); setSaved(true); }
      else throw new Error('Unexpected response');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent" style={{ fontFamily: "'Organic-Synth', sans-serif" }}>
      <div className="absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/17.jpg')" }} />

      <div className="absolute inset-0 z-20 flex items-center justify-center scale-[0.67] origin-center">
        <div className="relative w-[1600px] h-[900px]">

          {/* HEADER */}
          <div className="absolute top-10 left-1/2 -translate-x-1/2 text-center">
            <div className="flex items-center justify-center gap-4 mb-4">
              <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-[#F97316]/30">
                <Image src="/Icons/ll.jpg" alt="" fill className="object-cover" />
              </div>
              <div>
                <p className="text-[#F97316] text-xs font-bold tracking-[4px] uppercase">MARKETING AS ART</p>
                <h1 className="text-6xl font-bold text-[#FFF7ED]">BRAND DNA</h1>
              </div>
            </div>
            <p className="text-[#FFEDD5] max-w-md mx-auto">We don&apos;t spray and pray. We paint with precision — and win with certainty.</p>
          </div>

          {/* CARD 01 — VISUAL DNA */}
          <div className="absolute top-[160px] left-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#F97316]/30 rounded-3xl p-8">
              <h3 className="flex items-center gap-3 text-[#F97316] text-sm font-bold uppercase tracking-[3px] mb-6">
                <Fingerprint size={20} /> 01. VISUAL DNA
              </h3>
              <div className="space-y-4">
                <div>
                  <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-1">Brand Name</p>
                  <input type="text" value={brandName} onChange={e => setBrandName(e.target.value)}
                    className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 rounded-2xl px-5 py-3 text-[#FFF7ED] focus:outline-none focus:border-[#F97316]/50" />
                </div>
                <div>
                  <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-1">Industry</p>
                  <select value={industry} onChange={e => setIndustry(e.target.value)}
                    className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3 focus:outline-none">
                    {INDUSTRY_OPTIONS.map(o => <option key={o} value={o} className="bg-[#1a0a00]">{o}</option>)}
                  </select>
                </div>
                <div>
                  <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-1">Tone & Voice</p>
                  <select value={tone} onChange={e => setTone(e.target.value)}
                    className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3 focus:outline-none">
                    {TONE_OPTIONS.map(o => <option key={o} value={o} className="bg-[#1a0a00]">{o}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* CARD 03 — CREATOR VERTICAL */}
          <div className="absolute top-[160px] right-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#7C2D12]/30 rounded-3xl p-8">
              <h3 className="flex items-center gap-3 text-[#FFEDD5] text-sm font-bold uppercase tracking-[3px] mb-6">
                <Camera size={20} /> 03. CREATOR VERTICAL
              </h3>
              <div className="space-y-4">
                <div>
                  <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-1">Business Type</p>
                  <select value={creatorType} onChange={e => setCreatorType(e.target.value)}
                    className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3 focus:outline-none">
                    {CREATOR_OPTIONS.map(o => <option key={o} value={o} className="bg-[#1a0a00]">{o}</option>)}
                  </select>
                </div>
                <div>
                  <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-1">Primary Platform</p>
                  <select value={platform} onChange={e => setPlatform(e.target.value)}
                    className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3 focus:outline-none">
                    {PLATFORM_OPTIONS.map(o => <option key={o} value={o} className="bg-[#1a0a00]">{o}</option>)}
                  </select>
                </div>
                <div>
                  <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-1">Product / Service *</p>
                  <textarea value={productService} onChange={e => setProductService(e.target.value)}
                    placeholder="Describe what you sell or offer..." rows={3}
                    className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-[#FFF7ED] rounded-2xl px-5 py-3 focus:outline-none resize-none placeholder-[#FFF7ED]/30 text-sm" />
                </div>
              </div>
            </div>
          </div>

          {/* CARD 02 — DNA INGESTION */}
          <div className="absolute bottom-[120px] left-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#7C2D12]/30 rounded-3xl p-8">
              <h3 className="flex items-center gap-3 text-[#FFEDD5] text-sm font-bold uppercase tracking-[3px] mb-6">
                <UploadCloud size={20} /> 02. DNA INGESTION
              </h3>
              <div>
                <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-2">Target Market</p>
                <input type="text" value={targetMarket} onChange={e => setTargetMarket(e.target.value)}
                  placeholder="e.g. Women 25–40, UAE luxury consumers"
                  className="w-full bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 rounded-2xl px-5 py-3 text-[#FFF7ED] text-sm mb-4 focus:outline-none placeholder-[#FFF7ED]/30" />
              </div>
              <div onClick={() => document.getElementById('dna-file')?.click()}
                className="border-2 border-dashed border-[#FFF7ED]/30 rounded-3xl p-7 text-center cursor-pointer hover:border-[#F97316]/50 transition-colors">
                <input id="dna-file" type="file" accept="image/*,.pdf" className="hidden" onChange={handleFileUpload} />
                {visionLoading ? (
                  <div className="flex flex-col items-center gap-2">
                    <Sparkles size={28} className="text-[#F97316] animate-spin" />
                    <p className="text-[#FFF7ED] text-xs">Scanning brand assets with AI...</p>
                  </div>
                ) : visionAnalysis ? (
                  <div className="flex flex-col items-center gap-2">
                    <CheckCircle size={28} className="text-green-400" />
                    <p className="text-green-400 text-xs font-bold">Brand file scanned ✓</p>
                    <p className="text-[#FFEDD5]/50 text-[10px]">{fileName}</p>
                    <p className="text-[#FFEDD5]/40 text-[9px]">AI will use this to enhance your DNA</p>
                  </div>
                ) : (
                  <>
                    <Zap size={32} className="mx-auto mb-3 text-[#F97316]" />
                    <p className="text-[#FFF7ED] text-xs">{fileName || 'Drop Logo / Brand Guidelines / Media Kit'}</p>
                    <p className="text-[#FFEDD5]/40 text-[10px] mt-1">AI scans the file to enrich your Brand DNA</p>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* CARD 04 — AI RESULT / COLOR CALIBRATION */}
          <div className="absolute bottom-[120px] right-[80px] w-[380px]">
            <div className="bg-white/10 backdrop-blur-3xl border border-[#F97316]/30 rounded-3xl p-8 max-h-[320px] overflow-y-auto">
              <h3 className="flex items-center gap-3 text-[#F97316] text-sm font-bold uppercase tracking-[3px] mb-5">
                <Target size={20} />
                {aiResult ? '04. AI BRAND PROFILE' : '04. COLOUR CALIBRATION'}
              </h3>

              {error && (
                <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-4">
                  <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                  <p className="text-red-300 text-xs leading-relaxed">{error}</p>
                </div>
              )}

              {aiResult ? (
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <CheckCircle size={16} className="text-green-400" />
                    <span className="text-green-400 text-xs font-bold uppercase tracking-widest">Saved to System</span>
                  </div>
                  <BrandDNAResult data={aiResult} />
                </div>
              ) : (
                <div>
                  <p className="text-[#FFEDD5]/60 text-[10px] uppercase tracking-widest mb-3 flex items-center gap-2">
                    <Palette size={12} /> Brand Colors — Click any swatch to change
                  </p>
                  <div className="flex gap-3 mb-5">
                    {colors.map((color, idx) => (
                      <div key={idx} className="relative flex flex-col items-center gap-1">
                        <div
                          onClick={() => colorRefs[idx].current?.click()}
                          className="w-12 h-12 rounded-xl border-2 border-[#FFF7ED]/20 shadow-lg cursor-pointer hover:border-[#F97316]/60 hover:scale-110 transition-all"
                          style={{ backgroundColor: color }}
                        />
                        <input ref={colorRefs[idx]} type="color" value={color}
                          onChange={e => setColors(prev => prev.map((c, i) => i === idx ? e.target.value : c))}
                          className="absolute opacity-0 w-0 h-0 pointer-events-none" />
                        <p className="text-[#FFEDD5]/40 text-[8px] font-mono">{color}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[#FFEDD5]/40 text-[10px] leading-relaxed">
                    Fill in product/service in Card 03, then click Generate.
                    {visionAnalysis && <span className="text-green-400 ml-1">Brand file ready to enhance output.</span>}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* CTA */}
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3">
            {loading && (
              <div className="w-[480px] h-1 bg-[#F97316]/20 rounded-full overflow-hidden mb-1">
                <div className="h-full bg-[#F97316] rounded-full animate-pulse w-3/4" />
              </div>
            )}
            <div className="flex gap-4">
              <button onClick={handleGenerate} disabled={loading}
                className="px-12 py-5 bg-[#F97316] text-[#FFF7ED] font-black uppercase rounded-2xl flex items-center gap-3 shadow-[0_15px_40px_rgba(249,115,22,0.4)] hover:bg-[#ea6c0a] transition-colors disabled:opacity-60 disabled:cursor-not-allowed">
                {loading ? <><Sparkles className="animate-spin" size={20} /> GENERATING...</>
                  : aiResult ? <><Sparkles size={20} /> REGENERATE DNA</>
                  : <><Zap size={20} /> GENERATE BRAND DNA</>}
              </button>
              {aiResult && (
                <button onClick={() => router.push('/auth/signup/audience')}
                  className="px-10 py-5 bg-white/10 border border-[#F97316]/40 text-[#FFF7ED] font-black uppercase rounded-2xl flex items-center gap-3 hover:bg-white/20 transition-colors">
                  NEXT: AUDIENCE <ChevronRight size={20} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-[#7C2D12]/80">
              <ShieldCheck size={16} />
              <span className="text-xs font-mono tracking-widest">
                {saved ? 'BRAND_DNA_SAVED • NEURAL_IDENTITY_v4.2 • SECURE' : 'NEURAL_IDENTITY_v4.2 • SECURE'}
              </span>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
