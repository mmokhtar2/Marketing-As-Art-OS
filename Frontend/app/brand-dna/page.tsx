'use client';
import React, { useState, useCallback } from 'react';
import {
  ShieldCheck, Fingerprint, Zap, UploadCloud,
  ChevronRight, Target, Camera, Sparkles,
  CheckCircle, AlertCircle, Palette, RefreshCw, Globe
} from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';

function extractBrandDNA(raw: string): Record<string, unknown> {
  const tries = [
    () => JSON.parse(raw.trim()),
    () => { const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) return JSON.parse(m[1].trim()); throw 0; },
    () => { const s = raw.indexOf('{'), e = raw.lastIndexOf('}'); if (s !== -1 && e > s) return JSON.parse(raw.slice(s, e + 1)); throw 0; },
  ];
  for (const fn of tries) { try { return fn() as Record<string, unknown>; } catch { /* next */ } }
  throw new Error('Could not parse AI response as JSON');
}

const TONE_OPTIONS = [
  'Bold & Disruptive','Luxury & Premium','Friendly & Approachable',
  'Professional & Corporate','Creative & Artistic','Minimalist & Clean',
  'Energetic & Youthful','Authoritative & Expert',
];
const INDUSTRY_OPTIONS = [
  'Luxury & Lifestyle','Technology & SaaS','E-Commerce & Retail',
  'Fashion & Beauty','Health & Wellness','Food & Beverage',
  'Real Estate','Finance & Investment','Education & Coaching',
  'Marketing & Creative Agency','Travel & Hospitality','Other',
];
const PLATFORM_OPTIONS = [
  'Multi-Platform','Platform Focus: TikTok / Reels','Platform Focus: Instagram',
  'Platform Focus: LinkedIn','Platform Focus: Twitter / X','Platform Focus: YouTube',
];
const CREATOR_OPTIONS = [
  'Brand / Business','Individual Content Creator','Marketing Agency',
  'E-Commerce Store','SaaS / Tech Company','Personal Brand',
];

function BrandDNAResult({ data }: { data: Record<string, unknown> }) {
  return (
    <div className="space-y-3">
      {[
        { key: 'positioning_statement', label: 'Positioning' },
        { key: 'brand_voice',           label: 'Brand Voice' },
        { key: 'tagline',               label: 'Tagline' },
        { key: 'brand_archetype',       label: 'Archetype' },
        { key: 'competitive_advantage', label: 'Advantage' },
      ].map(({ key, label }) => data[key] ? (
        <div key={key} className="bg-[#F97316]/10 border border-[#F97316]/20 rounded-xl px-4 py-3">
          <p className="text-[#F97316] text-[9px] uppercase tracking-[3px] font-bold mb-1">{label}</p>
          <p className="text-[#FFF7ED] text-xs leading-relaxed">{String(data[key])}</p>
        </div>
      ) : null)}
      {Array.isArray(data.key_differentiators) && data.key_differentiators.length > 0 && (
        <div className="bg-[#F97316]/10 border border-[#F97316]/20 rounded-xl px-4 py-3">
          <p className="text-[#F97316] text-[9px] uppercase tracking-[3px] font-bold mb-2">Key Differentiators</p>
          <div className="flex flex-wrap gap-2">
            {(data.key_differentiators as string[]).map((d, i) => (
              <span key={i} className="bg-[#F97316]/20 text-[#FFEDD5] text-[10px] px-2 py-1 rounded-lg">{d}</span>
            ))}
          </div>
        </div>
      )}
      {Array.isArray(data.tone_descriptors) && data.tone_descriptors.length > 0 && (
        <div className="bg-[#F97316]/10 border border-[#F97316]/20 rounded-xl px-4 py-3">
          <p className="text-[#F97316] text-[9px] uppercase tracking-[3px] font-bold mb-2">Tone Descriptors</p>
          <div className="flex flex-wrap gap-2">
            {(data.tone_descriptors as string[]).map((d, i) => (
              <span key={i} className="bg-[#7C2D12]/30 text-[#FFEDD5] text-[10px] px-2 py-1 rounded-lg">{d}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Browser client reads session from cookies (not localStorage)
// safe at module-level since this is a 'use client' component
const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function BrandDNAPage() {
  const router = useRouter();

  // Form
  const [brandName, setBrandName]           = useState('Marketing As Art');
  const [slogan, setSlogan]                 = useState("We don't spray and pray. We paint with precision.");
  const [industry, setIndustry]             = useState('Luxury & Lifestyle');
  const [tone, setTone]                     = useState('Bold & Disruptive');
  const [productService, setProductService] = useState('');
  const [targetMarket, setTargetMarket]     = useState('');
  const [creatorType, setCreatorType]       = useState(CREATOR_OPTIONS[0]);
  const [platform, setPlatform]             = useState(PLATFORM_OPTIONS[0]);

  // ── Color palette: simple controlled array ──
  const [colors, setColors] = useState(['#F97316', '#FFEDD5', '#7C2D12', '#FFF7ED']);
  const updateColor = (i: number, v: string) =>
    setColors(prev => prev.map((c, idx) => idx === i ? v : c));

  // ── Social media URLs ──
  const [socialMedia, setSocialMedia] = useState({
    facebook:  '',
    instagram: '',
    linkedin:  '',
    twitter:   '',
    tiktok:    '',
    snapchat:  '',
    youtube:   '',
  });
  const setSocial = (k: string, v: string) =>
    setSocialMedia(prev => ({ ...prev, [k]: v }));

  // ── File / Vision ──
  const [fileName, setFileName]           = useState<string | null>(null);
  const [visionAnalysis, setVisionAnalysis] = useState<string | null>(null);
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionError, setVisionError]     = useState<string | null>(null);

  // ── Logo upload ──
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  // ── AI state ──
  const [loading, setLoading]   = useState(false);
  const [aiResult, setAiResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError]       = useState<string | null>(null);
  const [saved, setSaved]       = useState(false);

  // ── Vision scan ──
  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setVisionError(null);
    setVisionAnalysis(null);

    // Only process images (skip PDF for vision)
    if (!file.type.startsWith('image/')) {
      setVisionAnalysis(`Brand guidelines file loaded: ${file.name}`);
      e.target.value = ''; // allow re-upload of same file
      return;
    }

    setVisionLoading(true);
    try {
      // Compress image if too large (> 1MB → resize)
      const compressImage = (f: File): Promise<string> =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const img = document.createElement('img');
            img.onload = () => {
              const canvas = document.createElement('canvas');
              const maxW = 800;
              const ratio = Math.min(1, maxW / img.width);
              canvas.width  = img.width  * ratio;
              canvas.height = img.height * ratio;
              canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
              const base64 = canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
              resolve(base64);
            };
            img.onerror = reject;
            img.src = ev.target!.result as string;
          };
          reader.onerror = reject;
          reader.readAsDataURL(f);
        });

      const base64 = await compressImage(file);

      // ── Persist logo preview for the welcome/pending-review page ──
      try {
        sessionStorage.setItem('maa_brand_logo_preview', `data:image/jpeg;base64,${base64}`);
      } catch { /* non-fatal — sessionStorage unavailable */ }

      const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

      // ── Upload logo via backend (bypasses Supabase storage RLS) ──
      // Identity audit fix (2026-08-17): /api/brand/upload-logo now requires
      // a verified bearer token (previously unauthenticated) — attach the
      // Supabase session's access_token. user_id is still sent for backward
      // compatibility but the backend now derives identity from the token.
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user && session.access_token) {
          const uploadRes = await fetch(`${BACKEND}/api/brand/upload-logo`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ base64, user_id: session.user.id, media_type: 'image/jpeg' }),
          });
          if (uploadRes.ok) {
            const { logo_url } = await uploadRes.json();
            setLogoUrl(logo_url);
          }
        }
      } catch { /* non-fatal — vision proceeds even if logo save fails */ }

      // ── Call backend /api/brand/vision — retry up to 3 times on transient failures ──
      // Identity audit fix (2026-08-17): /api/brand/vision now requires a
      // verified bearer token — attach the Supabase session's access_token.
      let visionData: { analysis?: string; detail?: string } | null = null;
      const { data: { session: visionSession } } = await supabase.auth.getSession();
      if (!visionSession?.access_token) throw new Error('Your session has expired. Please sign in again.');
      for (let attempt = 1; attempt <= 3; attempt++) {
        const visionRes = await fetch(`${BACKEND}/api/brand/vision`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${visionSession.access_token}`,
          },
          body: JSON.stringify({ base64, media_type: 'image/jpeg' }),
        });
        if (visionRes.ok) {
          visionData = await visionRes.json();
          if ((visionData as { detail?: string })?.detail) throw new Error((visionData as { detail: string }).detail);
          break;
        }
        if (attempt === 3) {
          const t = await visionRes.text().catch(() => '');
          throw new Error(`Vision ${visionRes.status}: ${t}`);
        }
        // Exponential backoff before retry
        await new Promise(r => setTimeout(r, 1200 * attempt));
      }

      // Extract meaningful text from response
      const analysis = (visionData?.analysis as string)?.trim() || 'Brand visual analysis complete.';

      setVisionAnalysis(analysis);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Vision scan failed';
      setVisionError(msg);
      // Don't block — user can still generate without vision
    } finally {
      setVisionLoading(false);
    }
    // Reset input so same file can be re-uploaded
    e.target.value = '';
  }, []);

  // ── Generate Brand DNA ──
  const handleGenerate = async () => {
    if (!productService.trim()) {
      setError('Please describe your product or service in Card 03.');
      return;
    }
    setLoading(true); setError(null); setAiResult(null);
    try {
      const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';
      // Identity audit fix (2026-08-17): /api/brand/analyze now requires a
      // verified bearer token — attach the Supabase session's access_token.
      const { data: { session: analyzeSession } } = await supabase.auth.getSession();
      if (!analyzeSession?.access_token) throw new Error('Your session has expired. Please sign in again.');
      const res = await fetch(`${BACKEND}/api/brand/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${analyzeSession.access_token}`,
        },
        body: JSON.stringify({
          brand_name: brandName,
          industry,
          tone,
          colors: colors.join(', '),
          product_service: productService,
          target_market: targetMarket || slogan,
          social_media_links: Object.fromEntries(
            Object.entries(socialMedia).filter(([, v]) => v.trim())
          ),
          creator_type: creatorType,
          platform,
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Brand DNA failed: ${res.status} ${text}`);
      }
      const result = await res.json();
      const brandDNA = result.brand_dna || result.data || null;
      if (!brandDNA) {
        throw new Error('Brand DNA response is missing data.');
      }
      setAiResult(brandDNA); setSaved(true);

      // ── Save to Supabase user_profiles + brand_profiles ──────────────────
      // This is what makes Intelligence Hub and Strategy Engine auto-load data
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const socialLinks = Object.fromEntries(
            Object.entries(socialMedia).filter(([, v]) => v.trim())
          );
          const profileData: Record<string, unknown> = {
            user_id:            user.id,
            email:              user.email,
            brand_name:         brandName,
            industry,
            plan_tier:          'free_trial',
            monthly_budget:     '',
            target_market:      targetMarket,
            social_media_links: socialLinks,
            product_service:    productService,
            tone,
            slogan,
            updated_at:         new Date().toISOString(),
            // Include logo_url if a logo was uploaded during this session
            ...(logoUrl ? { logo_url: logoUrl } : {}),
          };
          // Persist brand identity for welcome page (sessionStorage fallback)
          try {
            sessionStorage.setItem('maa_brand_data', JSON.stringify({
              brand_name: brandName,
              industry,
              tone,
              slogan,
            }));
          } catch { /* non-fatal */ }

          // Save to user_profiles (primary source for useUserProfile hook)
          await supabase.from('user_profiles').upsert(profileData, { onConflict: 'user_id' });
          // Save to brand_profiles (fallback)
          await supabase.from('brand_profiles').insert({
            ...profileData,
            creator_type: creatorType,
            platform,
            vision:       (brandDNA as Record<string, unknown>).positioning_statement as string || '',
          });
        }
      } catch {
        // Non-fatal — AI result already saved, profile sync failed silently
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 h-screen w-full overflow-hidden"
      style={{ fontFamily: "'Organic-Synth', sans-serif" }}>

      {/* Background */}
      <div className="absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/17.jpg')" }} />

      {/* Scale wrapper */}
      <div className="absolute inset-0 z-20 flex items-center justify-center"
        style={{ transform: 'scale(0.67)', transformOrigin: 'center center', width: '149.3%', height: '149.3%', left: '-24.6%', top: '-24.6%' }}>
        <div className="relative w-[1600px] h-[960px]">

          {/* HEADER */}
          <div className="absolute top-8 left-1/2 -translate-x-1/2 text-center">
            <div className="flex items-center justify-center gap-4 mb-3">
              <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-[#F97316]/30">
                <Image src="/Icons/ll.jpg" alt="" fill className="object-cover" />
              </div>
              <div>
                <p className="text-[#F97316] text-xs font-bold tracking-[4px] uppercase">MARKETING AS ART</p>
                <h1 className="text-5xl font-bold text-[#FFF7ED]">BRAND DNA</h1>
              </div>
            </div>
            <p className="text-[#FFEDD5] max-w-md mx-auto text-sm">
              We don&apos;t spray and pray. We paint with precision — and win with certainty.
            </p>
          </div>

          {/* ═══ CARD 01 — VISUAL DNA (Top Left) ═══ */}
          <div className="absolute top-[150px] left-[60px] w-[390px]">
            <div className="bg-black/40 backdrop-blur-2xl border border-[#F97316]/40 rounded-3xl p-7">
              <h3 className="flex items-center gap-3 text-[#F97316] text-sm font-bold uppercase tracking-[3px] mb-5">
                <Fingerprint size={18} /> 01. VISUAL DNA
              </h3>
              <div className="space-y-4">
                <div>
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">Brand Name</p>
                  <input type="text" value={brandName} onChange={e => setBrandName(e.target.value)}
                    className="w-full bg-white/5 border border-white/15 rounded-2xl px-4 py-3 text-[#FFF7ED] text-sm focus:outline-none focus:border-[#F97316]/60 transition-colors" />
                </div>
                <div>
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">Slogan (optional)</p>
                  <input type="text" value={slogan} onChange={e => setSlogan(e.target.value)}
                    className="w-full bg-white/5 border border-white/15 rounded-2xl px-4 py-3 text-[#FFF7ED] text-sm focus:outline-none focus:border-[#F97316]/60 transition-colors" />
                </div>
                <div>
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">Industry</p>
                  <select value={industry} onChange={e => setIndustry(e.target.value)}
                    className="w-full bg-[#1a0a00] border border-white/15 text-[#FFF7ED] rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-[#F97316]/60">
                    {INDUSTRY_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">Tone & Voice</p>
                  <select value={tone} onChange={e => setTone(e.target.value)}
                    className="w-full bg-[#1a0a00] border border-white/15 text-[#FFF7ED] rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-[#F97316]/60">
                    {TONE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* ═══ CARD 03 — CREATOR VERTICAL (Top Right) ═══ */}
          <div className="absolute top-[150px] right-[60px] w-[390px]">
            <div className="bg-black/40 backdrop-blur-2xl border border-[#7C2D12]/50 rounded-3xl p-7">
              <h3 className="flex items-center gap-3 text-[#FFEDD5] text-sm font-bold uppercase tracking-[3px] mb-5">
                <Camera size={18} /> 03. CREATOR VERTICAL
              </h3>
              <div className="space-y-4">
                <div>
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">Business Type</p>
                  <select value={creatorType} onChange={e => setCreatorType(e.target.value)}
                    className="w-full bg-[#1a0a00] border border-white/15 text-[#FFF7ED] rounded-2xl px-4 py-3 text-sm focus:outline-none">
                    {CREATOR_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">Primary Platform</p>
                  <select value={platform} onChange={e => setPlatform(e.target.value)}
                    className="w-full bg-[#1a0a00] border border-white/15 text-[#FFF7ED] rounded-2xl px-4 py-3 text-sm focus:outline-none">
                    {PLATFORM_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">
                    Product / Service <span className="text-[#F97316]">*</span>
                  </p>
                  <textarea value={productService} onChange={e => setProductService(e.target.value)}
                    placeholder="Describe what you sell or offer in detail..."
                    rows={4}
                    className="w-full bg-white/5 border border-white/15 text-[#FFF7ED] rounded-2xl px-4 py-3 text-sm focus:outline-none focus:border-[#F97316]/60 resize-none placeholder-white/20" />
                </div>
              </div>
            </div>
          </div>

          {/* ═══ SOCIAL MEDIA PAGES (Center strip) ═══ */}
          <div className="absolute top-[430px] left-1/2 -translate-x-1/2 w-[820px]">
            <div className="bg-black/40 backdrop-blur-2xl border border-[#F97316]/20 rounded-3xl p-6">
              <h3 className="flex items-center gap-3 text-[#FFEDD5]/70 text-sm font-bold uppercase tracking-[3px] mb-4">
                <Globe size={16} /> Social Media Pages <span className="text-[#FFEDD5]/30 text-[9px] font-normal normal-case tracking-normal">Optional — public links used to analyze your brand presence</span>
              </h3>
              <div className="grid grid-cols-4 gap-3">
                {[
                  { k: 'facebook',  label: 'Facebook Page URL',       placeholder: 'https://facebook.com/yourpage' },
                  { k: 'instagram', label: 'Instagram Profile URL',    placeholder: 'https://instagram.com/yourhandle' },
                  { k: 'linkedin',  label: 'LinkedIn Company URL',     placeholder: 'https://linkedin.com/company/...' },
                  { k: 'twitter',   label: 'Twitter / X URL',          placeholder: 'https://x.com/yourhandle' },
                  { k: 'tiktok',   label: 'TikTok URL',               placeholder: 'https://tiktok.com/@yourhandle' },
                  { k: 'snapchat', label: 'Snapchat URL',              placeholder: 'https://snapchat.com/add/...' },
                  { k: 'youtube',  label: 'YouTube Channel URL',       placeholder: 'https://youtube.com/@yourchannel' },
                ].map(({ k, label, placeholder }) => (
                  <div key={k}>
                    <p className="text-[#FFEDD5]/40 text-[9px] uppercase tracking-widest mb-1">{label}</p>
                    <input
                      type="url"
                      value={(socialMedia as Record<string, string>)[k]}
                      onChange={e => setSocial(k, e.target.value)}
                      placeholder={placeholder}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-[#FFF7ED] text-[11px] focus:outline-none focus:border-[#F97316]/40 placeholder-white/15 transition-colors"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ═══ CARD 02 — DNA INGESTION (Bottom Left) ═══ */}
          <div className="absolute bottom-[100px] left-[60px] w-[390px]">
            <div className="bg-black/40 backdrop-blur-2xl border border-[#7C2D12]/50 rounded-3xl p-7">
              <h3 className="flex items-center gap-3 text-[#FFEDD5] text-sm font-bold uppercase tracking-[3px] mb-5">
                <UploadCloud size={18} /> 02. DNA INGESTION
              </h3>

              {/* Target market */}
              <div className="mb-4">
                <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-1">Target Market</p>
                <input type="text" value={targetMarket} onChange={e => setTargetMarket(e.target.value)}
                  placeholder="e.g. Women 25–40, UAE luxury consumers"
                  className="w-full bg-white/5 border border-white/15 rounded-2xl px-4 py-3 text-[#FFF7ED] text-sm focus:outline-none focus:border-[#F97316]/60 placeholder-white/20" />
              </div>

              {/* File upload zone */}
              <label htmlFor="dna-file" className="block cursor-pointer">
                <input
                  id="dna-file"
                  type="file"
                  accept="image/*,.pdf,.png,.jpg,.jpeg,.webp"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <div className={`border-2 border-dashed rounded-2xl p-5 text-center transition-colors ${
                  visionAnalysis ? 'border-green-500/50 bg-green-500/5' :
                  visionError    ? 'border-red-500/40 bg-red-500/5' :
                  'border-white/20 hover:border-[#F97316]/50 bg-white/3'
                }`}>
                  {visionLoading ? (
                    <div className="flex flex-col items-center gap-2 py-1">
                      <Sparkles size={24} className="text-[#F97316] animate-spin" />
                      <p className="text-[#FFF7ED] text-xs">AI scanning your brand file...</p>
                      <p className="text-[#FFEDD5]/40 text-[9px]">Extracting colors, style and identity signals</p>
                    </div>
                  ) : visionAnalysis ? (
                    <div className="flex flex-col items-center gap-1 py-1">
                      <CheckCircle size={24} className="text-green-400" />
                      <p className="text-green-400 text-xs font-bold">Brand file scanned ✓</p>
                      <p className="text-[#FFEDD5]/50 text-[9px] truncate max-w-full">{fileName}</p>
                      <p className="text-[#FFEDD5]/30 text-[9px]">AI insights will enrich your DNA output</p>
                    </div>
                  ) : visionError ? (
                    <div className="flex flex-col items-center gap-1 py-1">
                      <AlertCircle size={20} className="text-amber-400" />
                      <p className="text-amber-400 text-xs">File loaded (vision unavailable)</p>
                      <p className="text-white/30 text-[9px]">DNA will generate without visual analysis</p>
                    </div>
                  ) : (
                    <div className="py-1">
                      <Zap size={28} className="mx-auto mb-2 text-[#F97316]" />
                      <p className="text-[#FFF7ED] text-xs font-medium">Drop Logo / Brand Image / Media Kit</p>
                      <p className="text-[#FFEDD5]/30 text-[9px] mt-1">AI scans the file and enriches your Brand DNA</p>
                    </div>
                  )}
                </div>
              </label>

              {/* Re-upload option */}
              {(visionAnalysis || visionError) && (
                <button onClick={() => { setVisionAnalysis(null); setVisionError(null); setFileName(null); }}
                  className="flex items-center gap-2 text-[#FFEDD5]/40 hover:text-[#F97316] text-[10px] mt-2 transition-colors">
                  <RefreshCw size={11} /> Upload different file
                </button>
              )}
            </div>
          </div>

          {/* ═══ CARD 04 — COLOUR CALIBRATION / AI RESULT (Bottom Right) ═══ */}
          <div className="absolute bottom-[100px] right-[60px] w-[390px]">
            <div className="bg-black/40 backdrop-blur-2xl border border-[#F97316]/40 rounded-3xl p-7 max-h-[350px] overflow-y-auto">
              <h3 className="flex items-center gap-3 text-[#F97316] text-sm font-bold uppercase tracking-[3px] mb-5">
                <Target size={18} />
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
                  {/* ── WORKING color pickers ── */}
                  <p className="text-[#FFEDD5]/50 text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
                    <Palette size={12} /> Brand Colors — Click any swatch to change
                  </p>
                  <div className="flex gap-4 mb-5">
                    {colors.map((color, idx) => (
                      <div key={idx} className="flex flex-col items-center gap-1.5">
                        {/*
                          ✅ FIX: label wrapping input — no JS needed, click on label
                          opens the native color picker directly. Most reliable approach.
                        */}
                        <label className="block cursor-pointer group">
                          <input
                            type="color"
                            value={color}
                            onChange={e => updateColor(idx, e.target.value)}
                            className="sr-only"
                          />
                          <div
                            className="w-14 h-14 rounded-2xl border-2 border-white/20 shadow-lg transition-all group-hover:border-[#F97316]/70 group-hover:scale-105"
                            style={{ backgroundColor: color }}
                          />
                        </label>
                        <p className="text-[#FFEDD5]/40 text-[8px] font-mono">{color}</p>
                      </div>
                    ))}
                  </div>
                  <div className="bg-white/5 rounded-2xl p-4">
                    <p className="text-[#FFEDD5]/40 text-[10px] leading-relaxed">
                      Fill in <span className="text-[#F97316]">Product/Service</span> in Card 03, then click Generate to build your AI Brand Profile.
                      {visionAnalysis && (
                        <span className="text-green-400 block mt-1">✓ Brand file ready — AI will use it to enhance output.</span>
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ═══ BOTTOM CTA ═══ */}
          <div className="absolute bottom-12 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3">
            {loading && (
              <div className="w-[480px] h-1 bg-[#F97316]/20 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-[#F97316] to-[#FFEDD5] rounded-full animate-pulse" style={{ width: '70%' }} />
              </div>
            )}
            <div className="flex gap-4">
              <button onClick={handleGenerate} disabled={loading}
                className="px-14 py-5 bg-[#F97316] text-[#FFF7ED] font-black uppercase rounded-2xl flex items-center gap-3 shadow-[0_15px_40px_rgba(249,115,22,0.5)] hover:bg-[#ea6c0a] active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed text-sm">
                {loading
                  ? <><Sparkles className="animate-spin" size={18} /> GENERATING DNA...</>
                  : aiResult
                    ? <><RefreshCw size={18} /> REGENERATE DNA</>
                    : <><Zap size={18} /> GENERATE BRAND DNA</>
                }
              </button>
              {aiResult && (
                <button onClick={() => router.push('/audience')}
                  className="px-10 py-5 bg-white/10 border border-[#F97316]/40 text-[#FFF7ED] font-black uppercase rounded-2xl flex items-center gap-3 hover:bg-white/20 active:scale-95 transition-all text-sm">
                  NEXT: AUDIENCE <ChevronRight size={18} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-[#7C2D12]/80 mt-1">
              <ShieldCheck size={14} />
              <span className="text-[11px] font-mono tracking-widest">
                {saved ? 'BRAND_DNA_SAVED • NEURAL_IDENTITY_v4.2 • SECURE' : 'NEURAL_IDENTITY_v4.2 • SECURE'}
              </span>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}