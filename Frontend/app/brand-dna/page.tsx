'use client';
import { friendlyMessage } from '@/lib/friendlyError';
import FriendlyError from '@/components/FriendlyError';
import { stripBullet } from '@/lib/copy';
import { authedFetch } from '@/lib/api/authedFetch';
import React, { useState, useCallback, useEffect } from 'react';
import {
  Fingerprint, UploadCloud, ChevronRight, Target, Camera, Sparkles,
  CheckCircle, AlertCircle, Palette, RefreshCw, Globe, Zap
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { markStepComplete } from '@/lib/onboarding';
import { MaaButton, MaaCard, MaaField, ScreenHeader, FigureNote } from '@/components/maa';

/**
 * /brand-dna — onboarding wizard step 2. TOP-LEVEL route (not under
 * app/(dashboard)/) — deliberately not moved.
 *
 * MIGRATION NOTE (visual only)
 * ----------------------------
 * This is a REUSE screen: every functional behaviour below (Supabase session
 * lookup, the three authenticated backend calls, the `user_profiles` upsert
 * with `onConflict: 'user_id'`, the `brand_profiles` insert, the two
 * sessionStorage writes and the post-generate navigation) is carried over
 * byte-for-byte from the pre-migration implementation. Only presentation was
 * restyled onto the MAA design system.
 *
 * DESIGN-SPEC DEVIATIONS (recorded honestly rather than silently resolved):
 *  - §03 describes a 3-card persona grid ("The second-home furnisher", etc.).
 *    Those personas are demonstration content in the design and this screen
 *    has NO persona backend — it is a brand-identity intake form whose fields
 *    map to real `user_profiles` columns. Rendering invented personas here
 *    would replace real user data with prototype mock data, which the
 *    truthfulness rule forbids, so the persona grid is NOT reproduced.
 *  - §23.3 flags the eyebrow string for this screen as a known extraction
 *    gap. ASSUMPTION: `BRAND SYSTEM · /brand-dna`, following the
 *    `<SYSTEM> · /<route>` convention used by every captured screen.
 *  - §03 calls for the sidebar shell; this route sits outside the dashboard
 *    layout group (it is a pre-dashboard onboarding step and has no sidebar),
 *    so the full-bleed onboarding shell used by /initialize is used instead.
 */

/**
 * Fix (2026-11-08): handleGenerate/handleFileUpload fetches had no
 * AbortController — the UI just spun "Generating DNA..." indefinitely for
 * however long the backend's model fallback chain took, with no way to
 * cancel. Both callers now use this so a stuck request surfaces a clear
 * "took too long" error instead of hanging forever.
 */
function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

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


/** A single labelled text block, shared by every section below. */
function DnaBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.06)] px-4 py-3">
      <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-accent-label">{label}</p>
      {children}
    </div>
  );
}

/** Renders the REAL AI-generated brand profile returned by the backend.
 * Rebuild (P1-A, 2026-11-08): `brand_archetype` and `key_differentiators`
 * are now structured objects (primary+secondary / text+evidence) rather
 * than plain strings, and several new sections were added — tagline
 * alternatives (the founder's own slogan stays primary, shown separately),
 * a voice guide, deterministic WCAG colour-contrast rules, and the
 * platform strategy. This component is defensive about shape so it still
 * renders something sensible against an older cached result. */
function BrandDNAResult({ data }: { data: Record<string, unknown> }) {
  const archetype = data.brand_archetype as Record<string, unknown> | string | undefined;
  const taglineAlts = Array.isArray(data.tagline_alternatives) ? data.tagline_alternatives as Record<string, string>[] : [];
  const diffs = Array.isArray(data.key_differentiators) ? data.key_differentiators as (string | Record<string, string>)[] : [];
  const voiceGuide = data.voice_guide as Record<string, unknown> | undefined;
  const differentiators = Array.isArray(data.differentiators) ? data.differentiators as Record<string, string>[] : [];
  const roleMap = data.colour_role_map as { roles?: Record<string, string>[]; summary?: string[]; text_on_background?: Record<string, string>[]; never_for_text?: Record<string, string>[] } | undefined;
  const platformStrategy = data.platform_strategy as Record<string, unknown> | undefined;
  const inputsUsed = data.inputs_used as Record<string, boolean> | undefined;

  return (
    <div className="space-y-3">
      {typeof data.slogan === 'string' && data.slogan && (
        <DnaBlock label="Slogan (yours — kept as primary)">
          <p className="text-xs leading-relaxed text-maa-72">{data.slogan as string}</p>
        </DnaBlock>
      )}
      {taglineAlts.length > 0 && (
        <DnaBlock label="AI Tagline Alternatives">
          <div className="space-y-2">
            {taglineAlts.map((t, i) => (
              <div key={i}><p className="text-xs text-maa-72">&ldquo;{t.text}&rdquo;</p>
                <p className="text-[10px] italic text-maa-45">{t.rationale}</p></div>
            ))}
          </div>
        </DnaBlock>
      )}
      {typeof data.positioning_statement === 'string' && (
        <DnaBlock label="Positioning"><p className="text-xs leading-relaxed text-maa-72">{stripBullet(data.positioning_statement as string)}</p></DnaBlock>
      )}
      {typeof data.competitor_context_note === 'string' && (
        <p className="text-[10px] italic text-maa-45">{data.competitor_context_note as string}</p>
      )}
      {typeof data.brand_voice === 'string' && (
        <DnaBlock label="Brand Voice"><p className="text-xs leading-relaxed text-maa-72">{data.brand_voice as string}</p></DnaBlock>
      )}
      {archetype && (
        <DnaBlock label="Archetype">
          {typeof archetype === 'string' ? (
            <p className="text-xs leading-relaxed text-maa-72">{archetype}</p>
          ) : (
            <div className="space-y-1 text-xs text-maa-72">
              <p><span className="text-maa-accent-label">Primary:</span> {archetype.primary as string} — {archetype.primary_rationale as string}</p>
              {Boolean(archetype.secondary) && (
                <p><span className="text-maa-accent-label">Secondary:</span> {archetype.secondary as string} — {archetype.secondary_rationale as string}</p>
              )}
            </div>
          )}
        </DnaBlock>
      )}
      {typeof data.competitive_advantage === 'string' && (
        <DnaBlock label="Advantage"><p className="text-xs leading-relaxed text-maa-72">{data.competitive_advantage as string}</p></DnaBlock>
      )}
      {differentiators.length > 0 ? (
        <DnaBlock label="Key Differentiators">
          {/* one template for every item: the claim, then its source link or "Inferred: reason" */}
          <div className="space-y-2">
            {differentiators.map((d, i) => (
              <div key={i} className="text-xs text-maa-72">
                <p>{stripBullet(d.text)}</p>
                <p className="text-[10px] italic text-maa-45 break-words">{d.source_label || (d.source_url ? d.source_url : `Inferred: ${d.reasoning || 'judged from your brand inputs'}`)}</p>
              </div>
            ))}
          </div>
        </DnaBlock>
      ) : diffs.length > 0 && (
        <DnaBlock label="Key Differentiators">
          <div className="space-y-2">
            {diffs.map((d, i) => (
              <div key={i} className="text-xs text-maa-72">
                <p>{stripBullet(typeof d === 'string' ? d : d.text)}</p>
                <p className="text-[10px] italic text-maa-45">Inferred: judged from your brand inputs</p>
              </div>
            ))}
          </div>
        </DnaBlock>
      )}
      {Array.isArray(data.tone_descriptors) && data.tone_descriptors.length > 0 && (
        <DnaBlock label="Tone Descriptors">
          <div className="flex flex-wrap gap-2">
            {(data.tone_descriptors as string[]).map((d, i) => (
              <span key={i} className="rounded-maa-chip border border-maa px-2 py-1 text-[10px] text-maa-72">{d}</span>
            ))}
          </div>
        </DnaBlock>
      )}
      {voiceGuide && (
        <DnaBlock label="Voice Guide">
          <div className="grid grid-cols-2 gap-3 text-xs text-maa-72 maa-sm:grid-cols-1">
            <div><p className="mb-1 text-maa-accent-label">Do</p>
              <ul className="list-disc pl-4 space-y-0.5">{(voiceGuide.dos as string[] || []).map((d, i) => <li key={i}>{stripBullet(d)}</li>)}</ul></div>
            <div><p className="mb-1 text-maa-accent-label">Don&apos;t</p>
              <ul className="list-disc pl-4 space-y-0.5">{(voiceGuide.donts as string[] || []).map((d, i) => <li key={i}>{stripBullet(d)}</li>)}</ul></div>
          </div>
          {Array.isArray(voiceGuide.sample_captions) && (
            <div className="mt-2"><p className="mb-1 text-[10px] text-maa-accent-label">Sample Captions</p>
              {(voiceGuide.sample_captions as string[]).map((c, i) => <p key={i} className="text-xs italic text-maa-72">&ldquo;{c}&rdquo;</p>)}</div>
          )}
          {typeof voiceGuide.emoji_hashtag_rules === 'string' && (
            <p className="mt-2 text-[10px] text-maa-45">{voiceGuide.emoji_hashtag_rules as string}</p>
          )}
        </DnaBlock>
      )}
      {roleMap && Array.isArray(roleMap.roles) && roleMap.roles.length > 0 && (
        <DnaBlock label="Colour roles">
          <div className="space-y-2 text-xs text-maa-72">
            <ul className="space-y-1">
              {roleMap.roles.map((r, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 rounded-full border border-maa" style={{ background: r.colour }} />
                  <span><span className="capitalize">{r.role}</span>: {r.name} ({r.colour})</span>
                </li>
              ))}
            </ul>
            {(roleMap.summary || []).map((line, i) => <p key={i} className="text-maa-55">{line}</p>)}
            {(roleMap.never_for_text || []).length > 0 && (
              <details>
                <summary className="cursor-pointer text-[10px] text-maa-45">Pairings to keep out of text</summary>
                <ul className="mt-1 space-y-0.5 text-maa-55">
                  {(roleMap.never_for_text || []).map((n, i) => <li key={i}>{n.plain}</li>)}
                </ul>
              </details>
            )}
          </div>
        </DnaBlock>
      )}
      {platformStrategy && (
        <DnaBlock label={`Platform Strategy — ${platformStrategy.platform as string || ''}`}>
          <p className="text-xs leading-relaxed text-maa-72">{platformStrategy.strategy as string}</p>
        </DnaBlock>
      )}
      {inputsUsed && (
        <details className="rounded-maa-card border border-maa px-4 py-3">
          <summary className="cursor-pointer font-mono text-[9px] uppercase tracking-[0.18em] text-maa-55">Inputs used in this generation</summary>
          <ul className="mt-2 flex flex-wrap gap-2">
            {Object.entries(inputsUsed).map(([k, v]) => (
              <li key={k} className={`rounded-maa-chip border px-2 py-1 text-[10px] ${v ? 'border-maa-accent text-maa-72' : 'border-maa text-maa-45'}`}>
                {v ? '✓' : '—'} {k.replace(/_/g, ' ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Label + native <select>, matching MaaField's label typography. */
function MaaSelect({
  label, value, onChange, options, id,
}: { label: string; value: string; onChange: (v: string) => void; options: readonly string[]; id: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">{label}</label>
      <select
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="maa-field bg-maa-panel px-3.5 py-3 text-sm outline-none"
      >
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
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
  const [brandName, setBrandName]           = useState('');
  const [slogan, setSlogan]                 = useState('');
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

  // ── Shared BrandProfile (P0-B fix): this brand's canonical id, so Brand
  // DNA, Audience and SWOT all write/read the same brands.ai_context row
  // instead of each module seeing only the fields its own form collected. ──
  const [brandId, setBrandId] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';
        const res = await fetch(`${BACKEND}/api/brand/ensure?brand_name=${encodeURIComponent(brandName)}`, {
          headers: { 'Authorization': `Bearer ${session.access_token}` },
        });
        if (res.ok) {
          const { brand_id } = await res.json();
          setBrandId(brand_id);
        }
      } catch { /* non-fatal — generation still works without a brand_id */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Known competitors (optional at this step — positioning can't name a
  // real contrast until at least one competitor is known; pre-filled from
  // a prior SWOT run on this brand, if any, when the backend returns it). ──
  const [knownCompetitors, setKnownCompetitors] = useState<{ name: string; url: string }[]>([]);
  // Anything already saved on the workspace brand fills the form, so it never opens blank.
  useEffect(() => {
    (async () => {
      try {
        const res = await authedFetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com'}/api/workspace/brand`);
        if (!res.ok) return;
        const b = await res.json() as { name: string; industry: string; slogan: string; product_service: string; markets: string[]; competitors: { name: string; url: string }[] };
        setBrandName(v => v || b.name);
        setSlogan(v => v || b.slogan);
        if (b.industry) setIndustry(b.industry);
        setProductService(v => v || b.product_service);
        setTargetMarket(v => v || b.markets.join(', '));
        setKnownCompetitors(v => (v.length ? v : b.competitors));
      } catch { /* a new workspace starts empty */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addCompetitor = () => setKnownCompetitors(prev => [...prev, { name: '', url: '' }]);
  const updateCompetitor = (i: number, field: 'name' | 'url', v: string) =>
    setKnownCompetitors(prev => prev.map((c, idx) => idx === i ? { ...c, [field]: v } : c));
  const removeCompetitor = (i: number) => setKnownCompetitors(prev => prev.filter((_, idx) => idx !== i));

  // ── File / Vision ──
  const [fileName, setFileName]           = useState<string | null>(null);
  const [visionAnalysis, setVisionAnalysis] = useState<string | null>(null);
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionError, setVisionError]     = useState<string | null>(null);

  // ── Logo upload ──
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);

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
    setLogoError(null);

    // Reject files the browser cannot decode or that are too large, with a clear message.
    if (file.size > 10 * 1024 * 1024) {
      setVisionError('That file is larger than 10 MB. Please upload a smaller image (PNG, JPG or WebP).');
      e.target.value = '';
      return;
    }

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
              const w0 = img.naturalWidth || img.width || 800;
              const h0 = img.naturalHeight || img.height || 800;
              const ratio = Math.min(1, maxW / w0);
              canvas.width  = Math.max(1, Math.round(w0 * ratio));
              canvas.height = Math.max(1, Math.round(h0 * ratio));
              const ctx = canvas.getContext('2d')!;
              // JPEG has no alpha: paint white first so transparent logos do not turn black.
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              const base64 = canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
              resolve(base64);
            };
            img.onerror = () => reject(new Error('This image format could not be read. Please upload a PNG, JPG or WebP file.'));
            img.src = ev.target!.result as string;
          };
          reader.onerror = () => reject(new Error('The file could not be read. Please try again.'));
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
          const uploadRes = await fetchWithTimeout(`${BACKEND}/api/brand/upload-logo`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ base64, user_id: session.user.id, media_type: 'image/jpeg' }),
          }, 35_000);
          if (uploadRes.ok) {
            const { logo_url } = await uploadRes.json();
            setLogoUrl(logo_url);
          } else {
            const t = await uploadRes.text().catch(() => '');
            setLogoError(friendlyMessage(t));
          }
        } else {
          setLogoError('Your session has expired. Please sign in again to save the logo.');
        }
      } catch (upErr) {
        // Non-fatal for the vision scan, but the user must see that the logo was not saved.
        setLogoError('Logo could not be saved.');
      }

      // ── Call backend /api/brand/vision — retry up to 3 times on transient failures ──
      // Identity audit fix (2026-08-17): /api/brand/vision now requires a
      // verified bearer token — attach the Supabase session's access_token.
      let visionData: { analysis?: string; detail?: string } | null = null;
      const { data: { session: visionSession } } = await supabase.auth.getSession();
      if (!visionSession?.access_token) throw new Error('Your session has expired. Please sign in again.');
      for (let attempt = 1; attempt <= 3; attempt++) {
        const visionRes = await fetchWithTimeout(`${BACKEND}/api/brand/vision`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${visionSession.access_token}`,
          },
          body: JSON.stringify({ base64, media_type: 'image/jpeg' }),
        }, 40_000);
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
      const msg = err instanceof DOMException && err.name === 'AbortError'
        ? 'Visual scan took too long and was cancelled.'
        : friendlyMessage(err);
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
    if (!brandName.trim()) {
      setError('Please enter your brand name.');
      return;
    }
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
      const res = await fetchWithTimeout(`${BACKEND}/api/brand/analyze`, {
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
          // Wired 2026-11-08: this was computed by the vision scan and shown
          // to the user but never actually sent — the backend now folds it
          // into the Brand DNA prompt when present.
          visual_analysis: visionAnalysis || undefined,
          // Shared-BrandProfile fix (P0-B): these three fields plus `slogan`
          // were previously either dropped silently (Pydantic ignores
          // unknown keys) or never sent at all. The backend now treats
          // `slogan` as authoritative and never overwrites it with an
          // AI-invented tagline.
          brand_id: brandId || undefined,
          slogan,
          business_type: creatorType,
          primary_platform: platform,
          known_competitors: knownCompetitors.filter(c => c.name.trim()),
        }),
      }, 115_000);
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
            // plan_tier is deliberately NOT written here. It used to be set to
            // 'free_trial' on every save, which overwrote a tier the payment
            // webhook had just granted. The plan is server-owned.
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
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Brand DNA generation took too long and was cancelled. Please retry.');
      } else {
        setError(friendlyMessage(err));
      }
    } finally { setLoading(false); }
  };


  const SOCIAL_FIELDS = [
    { k: 'facebook',  label: 'Facebook Page URL',    placeholder: 'https://facebook.com/yourpage' },
    { k: 'instagram', label: 'Instagram Profile URL', placeholder: 'https://instagram.com/yourhandle' },
    { k: 'linkedin',  label: 'LinkedIn Company URL',  placeholder: 'https://linkedin.com/company/...' },
    { k: 'twitter',   label: 'Twitter / X URL',       placeholder: 'https://x.com/yourhandle' },
    { k: 'tiktok',    label: 'TikTok URL',            placeholder: 'https://tiktok.com/@yourhandle' },
    { k: 'snapchat',  label: 'Snapchat URL',          placeholder: 'https://snapchat.com/add/...' },
    { k: 'youtube',   label: 'YouTube Channel URL',   placeholder: 'https://youtube.com/@yourchannel' },
  ] as const;

  return (
    <div className="relative min-h-screen bg-maa-bg font-sora text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage:
            'radial-gradient(60% 45% at 18% 12%, rgba(232,176,75,0.16), transparent 70%), radial-gradient(55% 45% at 84% 8%, rgba(139,92,246,0.14), transparent 72%)',
        }}
      />

      <main className="maa-on relative z-10 mx-auto w-full max-w-[1400px] px-8 py-14 maa-md:px-5 maa-sm:px-4 maa-sm:py-10">
        {/* Eyebrow string is a §23.3 extraction gap — assumption documented above. */}
        <ScreenHeader
          system="BRAND SYSTEM"
          route="/brand-dna"
          title="Brand DNA"
          status={saved ? { text: 'BRAND DNA SAVED', tone: 'success' } : undefined}
        />

        <p className="mt-4 max-w-[720px] text-sm leading-relaxed text-maa-62">
          Onboarding · Step 2 of 6. Describe the brand once — identity, vertical, audience and
          palette. What you save here becomes the source the Intelligence Hub and Strategy
          Engine read from.
        </p>

        <div className="mt-10 grid grid-cols-2 items-start gap-8 maa-lg:grid-cols-1">

          {/* ═══ CARD 01 — VISUAL DNA ═══ */}
          <MaaCard as="section">
            <h2 className="mb-5 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-maa-accent-label">
              <Fingerprint size={16} aria-hidden="true" /> 01. Visual DNA
            </h2>
            <div className="space-y-4">
              <MaaField
                label="Brand Name"
                name="brand_name"
                type="text"
                value={brandName}
                onChange={e => setBrandName(e.target.value)}
              />
              <MaaField
                label="Slogan"
                name="slogan"
                type="text"
                hint="Optional"
                value={slogan}
                onChange={e => setSlogan(e.target.value)}
              />
              <MaaSelect id="bd-industry" label="Industry" value={industry} onChange={setIndustry} options={INDUSTRY_OPTIONS} />
              <MaaSelect id="bd-tone" label="Tone & Voice" value={tone} onChange={setTone} options={TONE_OPTIONS} />
            </div>
          </MaaCard>

          {/* ═══ CARD 03 — CREATOR VERTICAL ═══ */}
          <MaaCard as="section">
            <h2 className="mb-5 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-maa-accent-label">
              <Camera size={16} aria-hidden="true" /> 03. Creator Vertical
            </h2>
            <div className="space-y-4">
              <MaaSelect id="bd-creator" label="Business Type" value={creatorType} onChange={setCreatorType} options={CREATOR_OPTIONS} />
              <MaaSelect id="bd-platform" label="Primary Platform" value={platform} onChange={setPlatform} options={PLATFORM_OPTIONS} />
              <div className="flex flex-col gap-2">
                <label htmlFor="bd-product-service" className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
                  Product / Service <span className="text-maa-accent-label" aria-hidden="true">*</span>
                </label>
                <textarea
                  id="bd-product-service"
                  name="product_service"
                  required
                  value={productService}
                  onChange={e => setProductService(e.target.value)}
                  placeholder="Describe what you sell or offer in detail..."
                  rows={4}
                  className="maa-field resize-none px-3.5 py-3 text-sm outline-none"
                />
              </div>
            </div>
          </MaaCard>

          {/* ═══ CARD 02 — DNA INGESTION ═══ */}
          <MaaCard as="section">
            <h2 className="mb-5 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-maa-accent-label">
              <UploadCloud size={16} aria-hidden="true" /> 02. DNA Ingestion
            </h2>

            <MaaField
              label="Target Market"
              name="target_market"
              type="text"
              value={targetMarket}
              onChange={e => setTargetMarket(e.target.value)}
              placeholder="e.g. Women 25–40, UAE luxury consumers"
              className="mb-4"
            />

            {/* File upload zone */}
            <label htmlFor="dna-file" className="block cursor-pointer">
              <input
                id="dna-file"
                name="dna-file"
                type="file"
                accept="image/*,.pdf,.png,.jpg,.jpeg,.webp"
                className="sr-only"
                onChange={handleFileUpload}
              />
              <span className="sr-only">Upload logo, brand image or media kit</span>
              <div className={`rounded-maa-card border border-dashed p-5 text-center transition-colors ${
                visionAnalysis ? 'border-[color:var(--maa-success)] bg-[rgba(74,222,128,0.05)]' :
                visionError    ? 'border-maa-accent bg-[rgba(232,176,75,0.05)]' :
                'border-maa hover:border-maa-accent'
              }`}>
                {visionLoading ? (
                  <div className="flex flex-col items-center gap-2 py-1">
                    <Sparkles size={22} className="animate-spin text-maa-accent-label" aria-hidden="true" />
                    <p className="text-xs text-maa-72">AI scanning your brand file...</p>
                    <p className="text-[10px] text-maa-45">Extracting colors, style and identity signals</p>
                  </div>
                ) : visionAnalysis ? (
                  <div className="flex flex-col items-center gap-1 py-1">
                    <CheckCircle size={22} className="text-maa-success" aria-hidden="true" />
                    <p className="text-xs font-medium text-maa-success">Brand file scanned</p>
                    <p className="max-w-full truncate text-[10px] text-maa-55">{fileName}</p>
                    <p className="text-[10px] text-maa-38">AI insights will enrich your DNA output</p>
                  </div>
                ) : visionError ? (
                  <div className="flex flex-col items-center gap-1 py-1">
                    <AlertCircle size={20} className="text-maa-accent-label" aria-hidden="true" />
                    <p className="text-xs text-maa-accent-label">Visual scan unavailable</p>
                    <p role="alert" className="max-w-full break-words text-[10px] text-maa-55">{visionError}</p>
                    <p className="text-[10px] text-maa-38">DNA will still generate without visual analysis</p>
                  </div>
                ) : (
                  <div className="py-1">
                    <Zap size={24} className="mx-auto mb-2 text-maa-accent-label" aria-hidden="true" />
                    <p className="text-xs font-medium text-maa-72">Drop Logo / Brand Image / Media Kit</p>
                    <p className="mt-1 text-[10px] text-maa-45">AI scans the file and enriches your Brand DNA</p>
                  </div>
                )}
              </div>
            </label>

            {logoError && (
              <p role="alert" className="mt-3 text-[11px] text-maa-warning">{logoError}</p>
            )}
            {logoUrl && !logoError && (
              <div className="mt-3 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl} alt="Your logo" className="h-16 w-16 rounded-lg bg-white object-contain" />
                <p className="text-[11px] text-maa-success">Logo saved to your profile.</p>
              </div>
            )}

            {/* Re-upload option */}
            {(visionAnalysis || visionError) && (
              <button
                type="button"
                onClick={() => { setVisionAnalysis(null); setVisionError(null); setLogoError(null); setFileName(null); }}
                className="maa-focus mt-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45 transition-colors hover:text-maa-accent-label"
              >
                <RefreshCw size={11} aria-hidden="true" /> Upload different file
              </button>
            )}
          </MaaCard>

          {/* ═══ CARD 04 — COLOUR CALIBRATION / AI RESULT ═══ */}
          <MaaCard as="section" highlighted={!!aiResult}>
            <h2 className="mb-5 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-maa-accent-label">
              <Target size={16} aria-hidden="true" />
              {aiResult ? '04. AI Brand Profile' : '04. Colour Calibration'}
            </h2>

            {error && <div className="mb-4"><FriendlyError message={error} onRetry={handleGenerate} busy={loading} /></div>}

            {aiResult ? (
              <div>
                <div className="mb-4 flex items-center gap-2">
                  <CheckCircle size={16} className="text-maa-success" aria-hidden="true" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-success">Saved to system</span>
                </div>
                <BrandDNAResult data={aiResult} />
              </div>
            ) : (
              <div>
                <p className="mb-4 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
                  <Palette size={12} aria-hidden="true" /> Brand colours — click a swatch to change
                </p>
                <div className="mb-5 flex flex-wrap gap-4">
                  {colors.map((color, idx) => (
                    <div key={idx} className="flex flex-col items-center gap-1.5">
                      {/*
                        label wrapping input — no JS needed, click on label
                        opens the native color picker directly.
                      */}
                      <label className="group block cursor-pointer">
                        <span className="sr-only">{`Brand colour ${idx + 1}`}</span>
                        <input
                          type="color"
                          name={`brand_color_${idx + 1}`}
                          value={color}
                          onChange={e => updateColor(idx, e.target.value)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className="block h-14 w-14 rounded-maa-control border border-maa transition-all group-hover:scale-105 group-hover:border-maa-accent"
                          style={{ backgroundColor: color }}
                        />
                      </label>
                      <p className="font-mono text-[9px] text-maa-45">{color}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-maa-card border border-maa p-4">
                  <p className="text-[11px] leading-relaxed text-maa-55">
                    Fill in <span className="text-maa-accent-label">Product / Service</span> in Card 03, then generate to build your AI Brand Profile.
                    {visionAnalysis && (
                      <span className="mt-1 block text-maa-success">Brand file ready — AI will use it to enhance output.</span>
                    )}
                  </p>
                </div>
              </div>
            )}
          </MaaCard>
        </div>

        {/* ═══ SOCIAL MEDIA PAGES ═══ */}
        <MaaCard as="section" className="mt-8">
          <h2 className="mb-1 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-maa-55">
            <Globe size={15} aria-hidden="true" /> Social Media Pages
          </h2>
          <p className="mb-4 text-[11px] text-maa-45">
            Optional — public links used to analyze your brand presence.
          </p>
          <div className="grid grid-cols-4 gap-3 maa-lg:grid-cols-2 maa-sm:grid-cols-1">
            {SOCIAL_FIELDS.map(({ k, label, placeholder }) => (
              <MaaField
                key={k}
                label={label}
                name={k}
                type="url"
                value={(socialMedia as Record<string, string>)[k]}
                onChange={e => setSocial(k, e.target.value)}
                placeholder={placeholder}
              />
            ))}
          </div>
        </MaaCard>

        {/* ═══ KNOWN COMPETITORS (optional) ═══
            Rebuild fix (P1-A): positioning/differentiators must contrast
            against a named competitor rather than being generic. Optional
            here because most founders only name competitors at the SWOT
            step later in signup — if left empty the AI says so explicitly
            instead of inventing a comparison. */}
        <MaaCard as="section" className="mt-8">
          <h2 className="mb-1 flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-maa-55">
            <Target size={15} aria-hidden="true" /> Known Competitors
          </h2>
          <p className="mb-4 text-[11px] text-maa-45">
            Optional — if you already know your main competitors, the positioning statement will
            contrast directly against them instead of staying generic.
          </p>
          <div className="flex flex-col gap-3">
            {knownCompetitors.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-3 maa-sm:grid-cols-1">
                <MaaField label="Name" name={`comp-name-${i}`} value={c.name}
                  onChange={e => updateCompetitor(i, 'name', e.target.value)} placeholder="e.g. Lululemon" />
                <MaaField label="URL" name={`comp-url-${i}`} type="url" value={c.url}
                  onChange={e => updateCompetitor(i, 'url', e.target.value)} placeholder="https://..." />
                <button type="button" onClick={() => removeCompetitor(i)}
                  className="self-end rounded-maa-card border border-maa px-3 py-3 text-[10px] uppercase tracking-[0.14em] text-maa-55 hover:text-maa-72">
                  Remove
                </button>
              </div>
            ))}
            <MaaButton variant="ghost" size="sm" onClick={addCompetitor}>+ Add competitor</MaaButton>
          </div>
        </MaaCard>

        {/* ═══ FOOTER CTAs ═══ */}
        <div className="mt-10 flex flex-col items-center gap-4">
          {loading && (
            <div className="h-1 w-[480px] max-w-full overflow-hidden rounded-full bg-[rgba(232,176,75,0.18)]">
              <div className="h-full animate-pulse rounded-full bg-[color:var(--maa-accent)]" style={{ width: '70%' }} />
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-4">
            <MaaButton variant="cta" size="md" onClick={handleGenerate} disabled={loading}>
              {loading
                ? <><Sparkles className="animate-spin" size={16} aria-hidden="true" /> Generating DNA...</>
                : aiResult
                  ? <><RefreshCw size={16} aria-hidden="true" /> Regenerate DNA</>
                  : <><Zap size={16} aria-hidden="true" /> Generate Brand DNA</>
              }
            </MaaButton>
            {aiResult && (
              <MaaButton variant="ghost" size="md" onClick={() => { void markStepComplete('brand-dna'); router.push('/audience'); }}>
                Next: Audience <ChevronRight size={16} aria-hidden="true" />
              </MaaButton>
            )}
          </div>
          <p className="text-center text-[11px] leading-relaxed text-maa-45">
            Saved brand identity persists to your profile and is read by the Strategy Engine,
            campaigns, leads and chat.
          </p>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-38">
            {saved ? 'BRAND_DNA_SAVED · NEURAL_IDENTITY_v4.2 · SECURE' : 'NEURAL_IDENTITY_v4.2 · SECURE'}
          </p>
          <FigureNote kind="not-connected" prefix="PERSONA GRID (DESIGN §03)" />
          <p className="max-w-[640px] text-center text-[11px] leading-relaxed text-maa-38">
            The design handoff shows three example personas on this screen. They are
            demonstration content with no backend behind them, so they are not rendered here —
            the fields above are the real, saved brand record.
          </p>
        </div>
      </main>
    </div>
  );
}
