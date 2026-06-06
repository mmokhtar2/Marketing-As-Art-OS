'use client';
/**
 * Zone 10 — AI Landing Page Builder (Phase 2)
 * Build bilingual AR/EN pages with A/B variants and Nemotron conversion scoring.
 * Endpoints: POST /api/zone/landing-pages/build, GET /api/zone/landing-pages, PATCH /api/zone/landing-pages/{id}/status
 */
import { useEffect, useState } from 'react';
import { MAA_CONSTANTS } from '@/lib/supabase';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

type LandingPage = {
  id: string;
  slug: string;
  status: 'draft' | 'live' | 'paused';
  nemotron_score?: number;
  page_views: number;
  leads_count: number;
  conversion_rate: number;
  content_ar: { headline?: string; cta?: string };
  content_en: { headline?: string; cta?: string };
  created_at: string;
};

type BuildFormState = {
  brand_name: string;
  brand_voice: string;
  campaign_objective: string;
  industry: string;
  target_audience: string;
};

const STATUS_STYLES: Record<string, string> = {
  draft:  'border-zinc-600/40 text-zinc-500',
  live:   'border-green-600/40 text-green-400 bg-green-500/5',
  paused: 'border-amber-600/40 text-amber-400',
};

export default function LandingPagesPage() {
  const [pages, setPages] = useState<LandingPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [building, setBuilding] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [buildResult, setBuildResult] = useState<any>(null);

  const [form, setForm] = useState<BuildFormState>({
    brand_name: 'Marketing As Art',
    brand_voice: 'professional, creative, results-focused',
    campaign_objective: '',
    industry: '',
    target_audience: '',
  });

  const brandId = MAA_CONSTANTS.BRAND_ID;
  const userEmail = 'mohamedwafaey02@gmail.com';

  const fetchPages = async () => {
    const res = await fetch(`${BACKEND}/api/zone/landing-pages?brand_id=${brandId}&user_email=${encodeURIComponent(userEmail)}`);
    const data = await res.json();
    setPages(data.pages || []);
    setLoading(false);
  };

  useEffect(() => { fetchPages(); }, []);

  const handleBuild = async () => {
    if (!form.campaign_objective || !form.industry || !form.target_audience) {
      alert('Please fill in Campaign Objective, Industry, and Target Audience.');
      return;
    }
    setBuilding(true);
    setBuildResult(null);
    try {
      const res = await fetch(`${BACKEND}/api/zone/landing-pages/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, brand_id: brandId, user_email: userEmail }),
      });
      const data = await res.json();
      setBuildResult(data);
      fetchPages();
    } catch (e) {
      setBuildResult({ error: String(e) });
    } finally {
      setBuilding(false);
    }
  };

  const handleStatusChange = async (pageId: string, status: string) => {
    await fetch(`${BACKEND}/api/zone/landing-pages/${pageId}/status?status=${status}`, { method: 'PATCH' });
    fetchPages();
  };

  return (
    <div className="min-h-screen bg-black text-white p-6 font-mono">
      {/* Header */}
      <div className="mb-6 flex items-start justify-between">
        <div>
          <div className="text-xs text-cyan-400 tracking-widest uppercase mb-1">Zone 10 — Phase 2</div>
          <h1 className="text-2xl font-bold text-white tracking-tight">AI LANDING PAGE BUILDER</h1>
          <p className="text-zinc-500 text-sm mt-1">GLM4.7 Arabic · GPT-OSS English · Nemotron conversion score · A/B variants</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-4 py-2 border border-cyan-500/40 bg-cyan-500/10 text-cyan-400 text-sm rounded hover:bg-cyan-500/20 transition-colors"
        >
          + Build New Page
        </button>
      </div>

      {/* Build Form */}
      {showForm && (
        <div className="border border-cyan-500/20 bg-cyan-500/5 rounded p-5 mb-6">
          <div className="text-xs text-cyan-400 tracking-widest uppercase mb-4">New Landing Page</div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { key: 'brand_name', label: 'Brand Name', placeholder: 'Marketing As Art' },
              { key: 'brand_voice', label: 'Brand Voice', placeholder: 'professional, creative, direct' },
              { key: 'campaign_objective', label: 'Campaign Objective *', placeholder: 'Generate B2B leads for social media management service' },
              { key: 'industry', label: 'Industry *', placeholder: 'Real Estate, Hospitality, Retail...' },
              { key: 'target_audience', label: 'Target Audience *', placeholder: 'UAE SME marketing managers, age 28-45' },
            ].map(field => (
              <div key={field.key} className={field.key === 'campaign_objective' || field.key === 'target_audience' ? 'col-span-2' : ''}>
                <label className="block text-xs text-zinc-500 mb-1">{field.label}</label>
                <input
                  type="text"
                  value={form[field.key as keyof BuildFormState]}
                  onChange={e => setForm(prev => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={field.placeholder}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-cyan-500/50"
                />
              </div>
            ))}
          </div>
          <div className="flex gap-3 mt-4">
            <button
              onClick={handleBuild}
              disabled={building}
              className="px-5 py-2 bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 text-sm rounded hover:bg-cyan-500/30 disabled:opacity-50 transition-colors"
            >
              {building ? '⏳ Generating...' : '✦ Generate with AI'}
            </button>
            <button onClick={() => setShowForm(false)} className="px-4 py-2 border border-zinc-700 text-zinc-500 text-sm rounded">Cancel</button>
          </div>
        </div>
      )}

      {/* Build Result Preview */}
      {buildResult && !buildResult.error && (
        <div className="border border-green-500/30 bg-green-500/5 rounded p-5 mb-6">
          <div className="flex items-center justify-between mb-3">
            <div className="text-xs text-green-400 tracking-widest uppercase">Page Generated</div>
            <div className="text-xs text-zinc-500">Nemotron Score: <span className="text-green-300 font-bold">{buildResult.nemotron_score?.toFixed(1)}/10</span></div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-zinc-600 uppercase tracking-wider mb-2">Arabic Version 🇦🇪</div>
              <div className="bg-zinc-900 rounded p-3 border border-zinc-800" dir="rtl">
                <div className="text-sm font-bold text-orange-300 mb-1">{buildResult.content_ar?.headline}</div>
                <div className="text-xs text-zinc-400">{buildResult.content_ar?.subheadline}</div>
                <div className="mt-2 inline-block px-3 py-1 bg-orange-500/20 border border-orange-500/30 text-orange-400 text-xs rounded">
                  {buildResult.content_ar?.cta}
                </div>
              </div>
            </div>
            <div>
              <div className="text-xs text-zinc-600 uppercase tracking-wider mb-2">English Version</div>
              <div className="bg-zinc-900 rounded p-3 border border-zinc-800">
                <div className="text-sm font-bold text-cyan-300 mb-1">{buildResult.content_en?.headline}</div>
                <div className="text-xs text-zinc-400">{buildResult.content_en?.subheadline}</div>
                <div className="mt-2 inline-block px-3 py-1 bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 text-xs rounded">
                  {buildResult.content_en?.cta}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-3 text-xs text-zinc-600">Slug: <code className="text-zinc-400">/{buildResult.slug}</code> · ID: {buildResult.page_id}</div>
        </div>
      )}

      {/* Pages list */}
      <div>
        <div className="text-xs text-zinc-600 uppercase tracking-widest mb-3">All Pages ({pages.length})</div>
        {loading ? (
          <div className="text-zinc-600 text-sm py-8 text-center">Loading...</div>
        ) : pages.length === 0 ? (
          <div className="text-zinc-700 text-sm py-8 text-center border border-zinc-800 rounded">
            No pages yet. Click "Build New Page" to generate your first AI landing page.
          </div>
        ) : (
          <div className="space-y-2">
            {pages.map(page => (
              <div key={page.id} className={`border rounded p-4 ${STATUS_STYLES[page.status] || 'border-zinc-800'}`}>
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      /{page.slug}
                    </div>
                    <div className="text-xs text-zinc-600 mt-0.5 truncate">
                      AR: {page.content_ar?.headline} · EN: {page.content_en?.headline}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 text-xs">
                    <span className="text-zinc-500">{page.page_views} views</span>
                    <span className="text-zinc-400">{page.leads_count} leads</span>
                    <span className="text-zinc-400">{page.conversion_rate}% CVR</span>
                    {page.nemotron_score && (
                      <span className="text-green-400">{page.nemotron_score.toFixed(1)}/10</span>
                    )}
                    <div className="flex gap-1">
                      {page.status !== 'live' && (
                        <button
                          onClick={() => handleStatusChange(page.id, 'live')}
                          className="px-2 py-1 border border-green-600/40 text-green-400 rounded hover:bg-green-500/10"
                        >
                          Publish
                        </button>
                      )}
                      {page.status === 'live' && (
                        <button
                          onClick={() => handleStatusChange(page.id, 'paused')}
                          className="px-2 py-1 border border-amber-600/40 text-amber-400 rounded hover:bg-amber-500/10"
                        >
                          Pause
                        </button>
                      )}
                    </div>
                    <span className={`px-2 py-0.5 border rounded uppercase text-xs ${STATUS_STYLES[page.status]}`}>
                      {page.status}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
