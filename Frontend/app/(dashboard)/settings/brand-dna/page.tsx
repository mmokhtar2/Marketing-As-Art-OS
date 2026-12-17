'use client';

import { friendlyMessage } from '@/lib/friendlyError';
import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Fingerprint, Zap, UploadCloud, ChevronRight, Sparkles, ArrowLeft, Menu, CheckCircle, AlertCircle, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { authedFetch } from '@/lib/api/authedFetch';
import { GenerationGuard, extractErrorMessage, isAbortError } from '@/lib/api/generation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

const TONE_OPTIONS = [
  'Bold & Disruptive', 'Luxury & Premium', 'Friendly & Approachable',
  'Professional & Corporate', 'Creative & Artistic', 'Minimalist & Clean',
  'Energetic & Youthful', 'Authoritative & Expert',
];

const INDUSTRY_OPTIONS = [
  'Luxury & Lifestyle', 'Technology & SaaS', 'E-Commerce & Retail',
  'Fashion & Beauty', 'Health & Wellness', 'Food & Beverage',
  'Real Estate', 'Finance & Investment', 'Education & Coaching',
  'Marketing & Creative Agency', 'Travel & Hospitality', 'Other',
];

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

function BrandDNAResult({ data }: { data: Record<string, unknown> }) {
  return (
    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
      {[
        { key: 'positioning_statement', label: 'Positioning' },
        { key: 'brand_voice',           label: 'Brand Voice' },
        { key: 'tagline',               label: 'Tagline' },
        { key: 'brand_archetype',       label: 'Archetype' },
        { key: 'competitive_advantage', label: 'Advantage' },
      ].map(({ key, label }) => data[key] ? (
        <div key={key} className="bg-[#F97316]/10 border border-[#F97316]/20 rounded-xl px-3 py-2">
          <p className="text-[#F97316] text-[8px] uppercase tracking-[3px] font-bold mb-0.5">{label}</p>
          <p className="text-[#FFF7ED] text-[10px] leading-relaxed">{String(data[key])}</p>
        </div>
      ) : null)}
    </div>
  );
}

interface WorkspaceBrand {
  name: string; industry: string; slogan: string; tone: string; product_service: string;
  markets: string[]; colors: string[]; competitors: { name: string; url: string }[];
}

export default function UpdateBrandDNAPage() {
  const router = useRouter();

  const [brandName, setBrandName]         = useState('');
  const [slogan, setSlogan]               = useState('');
  const [industry, setIndustry]           = useState('');
  const [tone, setTone]                   = useState('Bold & Disruptive');
  const [productService, setProductService] = useState('');
  const [targetMarket, setTargetMarket]   = useState('');
  const [fileName, setFileName]           = useState<string | null>(null);

  const [loading, setLoading]   = useState(false);
  const [result, setResult]     = useState<Record<string, unknown> | null>(null);
  const [error, setError]       = useState<string | null>(null);
  const [success, setSuccess]   = useState(false);

  const [logoUrl, setLogoUrl]       = useState<string | null>(null);
  const [uploading, setUploading]   = useState(false);
  const [uploadMsg, setUploadMsg]   = useState<string | null>(null);
  const [uploadErr, setUploadErr]   = useState<string | null>(null);

  const [competitors, setCompetitors] = useState('');
  const [colors, setColors]           = useState<string[]>([]);
  const [savedMsg, setSavedMsg]       = useState<string | null>(null);

  // The form opens with the saved workspace brand, never with example values.
  useEffect(() => {
    (async () => {
      try {
        const res = await authedFetch(`${BACKEND}/api/workspace/brand`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const b = (await res.json()) as WorkspaceBrand;
        setBrandName(b.name); setIndustry(b.industry); setSlogan(b.slogan);
        setTargetMarket(b.markets.join(', ')); setProductService(b.product_service);
        setCompetitors(b.competitors.map(c => c.name || c.url).join(', '));
        setColors(b.colors);
        if (b.tone) setTone(b.tone);
      } catch (e) {
        setError(friendlyMessage(e));
      }
    })();
  }, []);

  const saveDetails = async () => {
    setSavedMsg(null);
    const list = (v: string) => v.split(',').map(x => x.trim()).filter(Boolean);
    const res = await authedFetch(`${BACKEND}/api/workspace/brand`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: brandName, industry, markets: list(targetMarket),
        competitors: list(competitors).map(v => (v.includes('.') ? { url: v } : { name: v })),
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(extractErrorMessage(body, `Error ${res.status}`));
    setSavedMsg('Brand details saved.');
  };

  // Show the logo saved earlier, not only one uploaded during this visit.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data } = await supabase.from('user_profiles').select('logo_url').eq('user_id', user.id).maybeSingle();
        if (!cancelled && data?.logo_url) setLogoUrl((current) => current ?? data.logo_url);
      } catch { /* non-fatal: the upload control still works */ }
    })();
    return () => { cancelled = true; };
  }, []);

  // Guards against a double-click firing two concurrent /api/brand/analyze
  // calls, and lets the in-flight generation be cancelled (Part C4).
  const guardRef = useRef(new GenerationGuard());

  // Reads an image, flattens transparency onto white, downsizes to 800px, returns base64 JPEG.
  const toBase64 = (f: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('The file could not be read.'));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('This image format could not be read. Use PNG, JPG or WebP.'));
        img.onload = () => {
          const ratio = Math.min(1, 800 / (img.naturalWidth || 800));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round((img.naturalWidth || 800) * ratio));
          c.height = Math.max(1, Math.round((img.naturalHeight || 800) * ratio));
          const ctx = c.getContext('2d')!;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
        };
        img.src = ev.target!.result as string;
      };
      reader.readAsDataURL(f);
    });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setUploadErr(null);
    setUploadMsg(null);
    if (file.size > 10 * 1024 * 1024) {
      setUploadErr('That file is larger than 10 MB. Please choose a smaller image.');
      input.value = '';
      return;
    }
    if (!file.type.startsWith('image/')) {
      setUploadErr('Only image files (PNG, JPG, WebP) can be saved as your logo. PDF and AI files are not uploaded.');
      input.value = '';
      return;
    }
    setUploading(true);
    try {
      const base64 = await toBase64(file);
      const { data: { user: authUser } } = await supabase.auth.getUser();
      const res = await authedFetch(`${BACKEND}/api/brand/upload-logo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64, user_id: authUser?.id ?? '', media_type: 'image/jpeg' }),
      });
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        throw new Error(`Upload failed (${res.status}). ${t.slice(0, 160)}`);
      }
      const d = (await res.json()) as { logo_url?: string };
      if (d.logo_url) setLogoUrl(d.logo_url);
      setUploadMsg('Logo saved to your profile.');
    } catch (err) {
      setUploadErr(friendlyMessage(err));
    } finally {
      setUploading(false);
      input.value = '';
    }
  };

  const handleUpdate = async () => {
    const signal = guardRef.current.start();
    if (!signal) return; // already generating — ignore the extra click

    setLoading(true);
    setError(null);
    setResult(null);
    setSuccess(false);

    try {
      await saveDetails();
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id || 'anonymous';

      const res = await authedFetch(`${BACKEND}/api/brand/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_name:      brandName,
          industry,
          tone,
          colors,
          product_service: productService || slogan,
          target_market:   targetMarket,
          user_id:         userId,
        }),
        signal,
      });

      const body = await res.json().catch(() => ({}));
      // Honest-failure contract (Part C4): a non-2xx response, OR a 200 OK
      // carrying an explicit "not computed" disclosure, both mean no Brand
      // DNA was actually generated — never render a blank/empty result.
      if (!res.ok) throw new Error(extractErrorMessage(body, `Error ${res.status}`));

      const dna = body.brand_dna ?? body;
      setResult(dna);
      setSuccess(true);

      // Navigate to dashboard after 2.5s so user sees the result
      setTimeout(() => router.push('/dashboard'), 2500);
    } catch (err) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setError(friendlyMessage(err));
    } finally {
      guardRef.current.finish();
      setLoading(false);
    }
  };

  const handleCancel = () => {
    guardRef.current.cancel();
    setLoading(false);
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Identity-Amber', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)',
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/16.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#F97316]" />
        </div>
      </div>

      {/* Back */}
      <button
        onClick={() => router.back()}
        className="absolute top-10 left-28 z-30 flex items-center gap-2 text-white/40 hover:text-[#F97316] transition-all uppercase text-[10px] tracking-[0.3em] font-black group"
      >
        <ArrowLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
        Return to Command
      </button>

      {/* Header */}
      <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 text-center w-full">
        <div className="flex flex-col items-center justify-center gap-2">
          <p className="text-[#F97316] text-[10px] font-black tracking-[8px] uppercase animate-pulse">
            SYSTEM RECALIBRATION
          </p>
          <h1 className="text-7xl font-black text-[#FFF7ED] tracking-tighter italic">
            UPDATE <span className="text-[#F97316]">DNA</span>
          </h1>
          <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-[0.5em] mt-2 font-mono">
            Modifying Neural Identity Core // Root access granted
          </p>
        </div>
      </div>

      <div className="absolute inset-0 z-20 flex justify-center items-center gap-6 px-20 mt-20">

        {/* LEFT: Core Identity */}
        <div className="w-[400px] bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-[40px] p-8">
          <h3 className="flex items-center gap-3 text-[#F97316] text-xs font-black uppercase tracking-[4px] mb-6">
            <Fingerprint size={18} /> 01. CORE IDENTITY
          </h3>

          <div className="space-y-4">
            <div className="space-y-1">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Brand Name</label>
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-3 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Industry</label>
              <select
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-3 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all text-sm"
              >
                {[...new Set([industry, ...INDUSTRY_OPTIONS])].map(o => <option key={o} value={o} className="bg-black">{o}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Brand Tone</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-3 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all text-sm"
              >
                {TONE_OPTIONS.map(o => <option key={o} value={o} className="bg-black">{o}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Product / Service</label>
              <input
                type="text"
                value={productService}
                onChange={(e) => setProductService(e.target.value)}
                placeholder="What do you sell or offer?"
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-3 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all text-sm placeholder:text-white/20"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Target Market</label>
              <input
                type="text"
                value={targetMarket}
                onChange={(e) => setTargetMarket(e.target.value)}
                placeholder="Markets you sell in, separated by commas"
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-3 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all text-sm placeholder:text-white/20"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[9px] text-[#FFEDD5]/50 uppercase font-bold ml-2">Competitors</label>
              <input
                type="text"
                value={competitors}
                onChange={(e) => setCompetitors(e.target.value)}
                placeholder="Names or websites, separated by commas"
                className="w-full bg-white/10 border border-white/20 rounded-2xl px-4 py-3 text-[#FFF7ED] font-bold focus:border-[#F97316]/50 outline-none transition-all text-sm placeholder:text-white/20"
              />
            </div>
            <button
              type="button"
              onClick={() => { setError(null); saveDetails().catch(e => setError(friendlyMessage(e))); }}
              disabled={!brandName.trim()}
              className="text-[#F97316] text-[10px] font-black uppercase tracking-[0.2em] disabled:opacity-40"
            >
              Save details
            </button>
            {savedMsg && <p role="status" className="text-[11px] text-green-400">{savedMsg}</p>}
          </div>
        </div>

        {/* RIGHT: Results / Asset Upload */}
        <div className="w-[400px] bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-[40px] p-8 flex flex-col gap-4">
          <h3 className="flex items-center gap-3 text-[#F97316] text-xs font-black uppercase tracking-[4px]">
            <UploadCloud size={18} /> 02. AI ANALYSIS
          </h3>

          {/* Error state */}
          {error && (
            <div role="alert" aria-live="assertive" className="flex items-start gap-2 bg-red-900/30 border border-red-500/30 rounded-2xl p-3">
              <AlertCircle size={14} className="text-red-400 mt-0.5 shrink-0" />
              <div className="flex-1">
                <p className="text-red-300 text-[10px] font-mono">{error}</p>
                <button onClick={handleUpdate} className="mt-1 text-red-300 hover:text-white text-[9px] font-black uppercase tracking-widest underline underline-offset-2">
                  Retry
                </button>
              </div>
            </div>
          )}

          {/* Success state */}
          {success && result && (
            <div className="flex items-center gap-2 bg-green-900/30 border border-green-500/30 rounded-2xl px-3 py-2">
              <CheckCircle size={14} className="text-green-400 shrink-0" />
              <p className="text-green-300 text-[10px] font-mono">Brand DNA generated & saved ✓</p>
            </div>
          )}

          {/* Result display */}
          {result ? (
            <BrandDNAResult data={result} />
          ) : (
            <div
              onClick={() => document.getElementById('dna-file')?.click()}
              className="group border-2 border-dashed border-white/20 hover:border-[#F97316]/50 rounded-[30px] p-8 text-center cursor-pointer transition-all bg-white/5"
            >
              <input id="dna-file" type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
              <Zap size={32} className="mx-auto mb-3 text-white/20 group-hover:text-[#F97316] transition-colors" />
              <p className="text-[#FFEDD5]/70 text-[11px] font-bold uppercase tracking-widest leading-relaxed">
                {uploading ? 'Uploading…' : fileName ? fileName : 'Upload your logo / brand image'}
              </p>
              <p className="text-white/20 text-[9px] mt-2 font-mono italic">PNG, JPG or WebP, up to 10 MB</p>
              {logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="Your logo" className="mx-auto mt-3 h-16 w-16 rounded-lg bg-white object-contain" />
              )}
              {uploadMsg && <p role="status" className="mt-2 text-[11px] text-green-400">{uploadMsg}</p>}
              {uploadErr && <p role="alert" className="mt-2 text-[11px] text-red-400">{uploadErr}</p>}
            </div>
          )}

          {/* Idle hint */}
          {!result && !loading && (
            <p className="text-white/30 text-[9px] font-mono text-center mt-auto">
              Fill the form and click APPLY DNA UPDATES to run the AI analysis
            </p>
          )}
        </div>
      </div>

      {/* Footer Action */}
      <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-4">
        <button
          onClick={handleUpdate}
          disabled={loading || success}
          className="group relative px-20 py-6 bg-white text-black font-black uppercase rounded-2xl overflow-hidden transition-all hover:scale-105 active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-[#F97316] via-white to-[#F97316] opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <span className="relative z-10 flex items-center gap-4 text-sm tracking-[0.2em]">
            {loading ? (
              <>ANALYZING BRAND DNA <Sparkles className="animate-spin" size={18} /></>
            ) : success ? (
              <>DNA SYNCED — REDIRECTING <CheckCircle size={18} /></>
            ) : (
              <>APPLY DNA UPDATES <ChevronRight size={20} /></>
            )}
          </span>
        </button>

        {loading && (
          <button
            onClick={handleCancel}
            type="button"
            className="flex items-center gap-1.5 text-white/40 hover:text-white text-[10px] font-black uppercase tracking-[0.2em] transition-colors"
          >
            <XCircle size={13} /> Cancel
          </button>
        )}

        <div className="flex items-center gap-3 text-white/30">
          <ShieldCheck size={14} className="text-[#F97316]/50" />
          <span className="text-[9px] font-mono tracking-[0.3em] uppercase">
            AI-POWERED // llama-3.3-70b // IDENTITY_PROTECTED_v4.2
          </span>
        </div>
      </div>
    </div>
  );
}
