'use client';
/**
 * Zone 10 — AI Landing Page Builder
 * Generates bilingual (AR/EN) landing pages with a WhatsApp CTA and lead capture form.
 * Endpoints:
 *   GET    /api/zone/landing-pages
 *   GET    /api/zone/landing-pages/{id}
 *   POST   /api/zone/landing-pages/build
 *   PATCH  /api/zone/landing-pages/{id}/status
 *   DELETE /api/zone/landing-pages/{id}
 *   POST   /api/zone/landing-pages/{id}/duplicate
 */
import { useEffect, useState } from 'react';
import { Plus, X, Copy, Check, Loader2, Trash2, Layers, Send } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

type LandingPage = {
  id: string;
  brand_name: string;
  campaign_name: string;
  language: 'ar' | 'en' | 'both';
  page_type: string;
  status: 'draft' | 'published' | 'archived';
  whatsapp_number?: string;
  leads_count: number;
  conversion_rate: number;
  created_at: string;
  html_content?: string;
};

type BuildFormState = {
  campaign_name: string;
  language: 'ar' | 'en' | 'both';
  page_type: 'lead_capture' | 'product' | 'event' | 'service';
  headline: string;
  subheadline: string;
  cta_text: string;
  whatsapp_number: string;
  primary_color: string;
  secondary_color: string;
};

type BuildResult = {
  status?: string;
  page_id: string;
  html_content: string;
  preview_url?: string;
  whatsapp_url?: string;
  created_at?: string;
};

const LANGUAGE_LABELS: Record<string, string> = { ar: 'Arabic', en: 'English', both: 'Bilingual' };
const PAGE_TYPE_LABELS: Record<string, string> = {
  lead_capture: 'Lead Capture', product: 'Product', event: 'Event', service: 'Service',
};
const STATUS_STYLES: Record<string, string> = {
  draft:     'border-zinc-600/40 text-zinc-400 bg-zinc-800/40',
  published: 'border-green-500/40 text-green-400 bg-green-500/10',
  archived:  'border-zinc-700/40 text-zinc-600 bg-zinc-900/40',
};

const DEFAULT_FORM: BuildFormState = {
  campaign_name: '',
  language: 'both',
  page_type: 'lead_capture',
  headline: '',
  subheadline: '',
  cta_text: 'Get Started',
  whatsapp_number: '',
  primary_color: '#7c3aed',
  secondary_color: '#0f0f14',
};

export default function LandingPagesPage() {
  const brandId = MAA_CONSTANTS.BRAND_ID;
  const userEmail = 'mohamedwafaey02@gmail.com';

  const [pages, setPages] = useState<LandingPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);
  const [building, setBuilding] = useState(false);
  const [form, setForm] = useState<BuildFormState>(DEFAULT_FORM);
  const [buildResult, setBuildResult] = useState<BuildResult | null>(null);
  const [previewHtml, setPreviewHtml] = useState<{ id: string; html: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchPages = async () => {
    try {
      const res = await fetch(`${BACKEND}/api/zone/landing-pages?brand_id=${brandId}&user_email=${encodeURIComponent(userEmail)}`);
      const data = await res.json();
      setPages(data.pages || []);
    } catch {
      setPages([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchPages(); }, []);

  const openBuilder = () => {
    setForm(DEFAULT_FORM);
    setBuildResult(null);
    setShowBuilder(true);
  };

  const handleBuild = async () => {
    if (!form.campaign_name.trim()) {
      alert('Campaign Name is required.');
      return;
    }
    setBuilding(true);
    setBuildResult(null);
    try {
      const res = await fetch(`${BACKEND}/api/zone/landing-pages/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_name: 'Marketing As Art',
          campaign_name: form.campaign_name,
          language: form.language,
          page_type: form.page_type,
          headline: form.headline || undefined,
          subheadline: form.subheadline || undefined,
          cta_text: form.cta_text,
          whatsapp_number: form.whatsapp_number || undefined,
          brand_colors: { primary: form.primary_color, secondary: form.secondary_color },
          brand_id: brandId,
          user_email: userEmail,
        }),
      });
      const data = await res.json();
      setBuildResult(data);
      fetchPages();
    } catch (e) {
      alert(`Failed to generate page: ${e}`);
    } finally {
      setBuilding(false);
    }
  };

  const handlePreview = async (page: LandingPage) => {
    if (page.html_content) {
      setPreviewHtml({ id: page.id, html: page.html_content });
      return;
    }
    setBusyId(page.id);
    try {
      const res = await fetch(`${BACKEND}/api/zone/landing-pages/${page.id}`);
      const data = await res.json();
      setPreviewHtml({ id: page.id, html: data.page?.html_content || '<p style="font-family:sans-serif;padding:20px">No preview available.</p>' });
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (pageId: string, status: string) => {
    setBusyId(pageId);
    try {
      await fetch(`${BACKEND}/api/zone/landing-pages/${pageId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await fetchPages();
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (pageId: string) => {
    setBusyId(pageId);
    try {
      await fetch(`${BACKEND}/api/zone/landing-pages/${pageId}/duplicate`, { method: 'POST' });
      await fetchPages();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (pageId: string) => {
    if (!confirm('Archive this landing page?')) return;
    setBusyId(pageId);
    try {
      await fetch(`${BACKEND}/api/zone/landing-pages/${pageId}`, { method: 'DELETE' });
      await fetchPages();
    } finally {
      setBusyId(null);
    }
  };

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="min-h-screen bg-black text-white p-6 font-mono">
      {/* Header */}
      <div className="mb-6 flex items-start justify-between">
        <div>
          <div className="text-xs text-violet-400 tracking-widest uppercase mb-1">Zone 10 — Landing Pages</div>
          <h1 className="text-2xl font-bold text-white tracking-tight">AI LANDING PAGE BUILDER</h1>
          <p className="text-zinc-500 text-sm mt-1">Bilingual AR/EN pages with WhatsApp CTA &amp; lead capture, generated instantly.</p>
        </div>
        <button
          onClick={openBuilder}
          className="flex items-center gap-2 px-4 py-2 border border-violet-500/40 bg-violet-500/10 text-violet-300 text-sm rounded-lg hover:bg-violet-500/20 transition-colors"
        >
          <Plus size={16} /> New Page
        </button>
      </div>

      {/* Pages grid */}
      {loading ? (
        <div className="text-zinc-600 text-sm py-16 text-center">Loading landing pages...</div>
      ) : pages.length === 0 ? (
        <div className="border border-dashed border-zinc-800 rounded-xl py-16 text-center">
          <Layers className="mx-auto mb-3 text-zinc-700" size={32} />
          <p className="text-zinc-500 text-sm mb-4">No landing pages yet.</p>
          <button
            onClick={openBuilder}
            className="px-5 py-2 bg-violet-500/20 border border-violet-500/40 text-violet-300 text-sm rounded-lg hover:bg-violet-500/30 transition-colors"
          >
            Build Your First Landing Page
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pages.map(page => (
            <div key={page.id} className="border border-zinc-800 bg-zinc-900/50 rounded-xl p-4 flex flex-col gap-3 hover:border-violet-500/30 transition-colors">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">{page.campaign_name}</div>
                  <div className="text-xs text-zinc-500 truncate">{page.brand_name}</div>
                </div>
                <span className={`px-2 py-0.5 border rounded uppercase text-[10px] shrink-0 ${STATUS_STYLES[page.status] || STATUS_STYLES.draft}`}>
                  {page.status}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap text-[10px]">
                <span className="px-2 py-0.5 border border-violet-500/30 text-violet-300 rounded uppercase">
                  {LANGUAGE_LABELS[page.language] || page.language}
                </span>
                <span className="px-2 py-0.5 border border-zinc-700 text-zinc-400 rounded uppercase">
                  {PAGE_TYPE_LABELS[page.page_type] || page.page_type}
                </span>
              </div>

              <div className="flex items-center gap-4 text-xs text-zinc-400">
                <span>{page.leads_count} leads</span>
                <span>{page.conversion_rate}% CVR</span>
              </div>

              <div className="flex items-center gap-2 flex-wrap mt-auto pt-2 border-t border-zinc-800">
                <button
                  onClick={() => handlePreview(page)}
                  disabled={busyId === page.id}
                  className="px-2 py-1 text-xs border border-zinc-700 text-zinc-300 rounded hover:border-violet-500/40 disabled:opacity-50"
                >
                  Preview
                </button>
                {page.status !== 'published' ? (
                  <button
                    onClick={() => handleStatusChange(page.id, 'published')}
                    disabled={busyId === page.id}
                    className="px-2 py-1 text-xs border border-green-600/40 text-green-400 rounded hover:bg-green-500/10 disabled:opacity-50"
                  >
                    Publish
                  </button>
                ) : (
                  <button
                    onClick={() => handleStatusChange(page.id, 'draft')}
                    disabled={busyId === page.id}
                    className="px-2 py-1 text-xs border border-amber-600/40 text-amber-400 rounded hover:bg-amber-500/10 disabled:opacity-50"
                  >
                    Unpublish
                  </button>
                )}
                <button
                  onClick={() => handleDuplicate(page.id)}
                  disabled={busyId === page.id}
                  className="px-2 py-1 text-xs border border-zinc-700 text-zinc-400 rounded hover:border-zinc-500 disabled:opacity-50"
                >
                  Duplicate
                </button>
                <button
                  onClick={() => handleDelete(page.id)}
                  disabled={busyId === page.id}
                  className="px-2 py-1 text-xs border border-red-600/30 text-red-400 rounded hover:bg-red-500/10 disabled:opacity-50 ml-auto"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Builder Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-zinc-950 border border-violet-500/30 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="text-xs text-violet-400 tracking-widest uppercase">New Landing Page</div>
              <button onClick={() => setShowBuilder(false)} className="text-zinc-500 hover:text-white">
                <X size={18} />
              </button>
            </div>

            {!buildResult ? (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <label className="block text-xs text-zinc-500 mb-1">Campaign Name *</label>
                    <input
                      type="text"
                      value={form.campaign_name}
                      onChange={e => setForm(prev => ({ ...prev, campaign_name: e.target.value }))}
                      placeholder="Ramadan Lead Gen Push"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">Language</label>
                    <select
                      value={form.language}
                      onChange={e => setForm(prev => ({ ...prev, language: e.target.value as BuildFormState['language'] }))}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-violet-500/50"
                    >
                      <option value="en">English</option>
                      <option value="ar">Arabic</option>
                      <option value="both">Bilingual (AR + EN)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">Page Type</label>
                    <select
                      value={form.page_type}
                      onChange={e => setForm(prev => ({ ...prev, page_type: e.target.value as BuildFormState['page_type'] }))}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-violet-500/50"
                    >
                      <option value="lead_capture">Lead Capture</option>
                      <option value="product">Product</option>
                      <option value="event">Event</option>
                      <option value="service">Service</option>
                    </select>
                  </div>

                  <div className="col-span-2">
                    <label className="block text-xs text-zinc-500 mb-1">Headline</label>
                    <input
                      type="text"
                      value={form.headline}
                      onChange={e => setForm(prev => ({ ...prev, headline: e.target.value }))}
                      placeholder="Grow Your Brand With AI-Powered Marketing"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500/50"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-xs text-zinc-500 mb-1">Subheadline</label>
                    <input
                      type="text"
                      value={form.subheadline}
                      onChange={e => setForm(prev => ({ ...prev, subheadline: e.target.value }))}
                      placeholder="Book a free strategy call today"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">CTA Text</label>
                    <input
                      type="text"
                      value={form.cta_text}
                      onChange={e => setForm(prev => ({ ...prev, cta_text: e.target.value }))}
                      placeholder="Get Started"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">WhatsApp Number</label>
                    <input
                      type="text"
                      value={form.whatsapp_number}
                      onChange={e => setForm(prev => ({ ...prev, whatsapp_number: e.target.value.replace(/[^0-9]/g, '') }))}
                      placeholder="971501234567"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500/50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">Primary Color</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={form.primary_color}
                        onChange={e => setForm(prev => ({ ...prev, primary_color: e.target.value }))}
                        className="w-10 h-9 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
                      />
                      <span className="text-xs text-zinc-500">{form.primary_color}</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-500 mb-1">Background Color</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={form.secondary_color}
                        onChange={e => setForm(prev => ({ ...prev, secondary_color: e.target.value }))}
                        className="w-10 h-9 bg-zinc-900 border border-zinc-700 rounded cursor-pointer"
                      />
                      <span className="text-xs text-zinc-500">{form.secondary_color}</span>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 mt-5">
                  <button
                    onClick={handleBuild}
                    disabled={building}
                    className="flex items-center gap-2 px-5 py-2 bg-violet-500/20 border border-violet-500/40 text-violet-300 text-sm rounded-lg hover:bg-violet-500/30 disabled:opacity-50 transition-colors"
                  >
                    {building ? (<><Loader2 size={14} className="animate-spin" /> Generating...</>) : 'Generate Page'}
                  </button>
                  <button onClick={() => setShowBuilder(false)} className="px-4 py-2 border border-zinc-700 text-zinc-500 text-sm rounded-lg">
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs text-green-400 tracking-widest uppercase">Page Generated</div>
                </div>
                <div className="border border-zinc-800 rounded-lg overflow-hidden bg-white mb-4" style={{ height: 420 }}>
                  <iframe title="Landing page preview" srcDoc={buildResult.html_content} className="w-full h-full" sandbox="allow-forms allow-scripts" />
                </div>
                {buildResult.whatsapp_url && (
                  <div className="flex items-center gap-2 mb-4 text-xs">
                    <span className="text-zinc-500">WhatsApp CTA:</span>
                    <code className="text-green-400 truncate flex-1">{buildResult.whatsapp_url}</code>
                    <button
                      onClick={() => copyText(buildResult.whatsapp_url as string, 'wa-build')}
                      className="p-1 border border-zinc-700 rounded text-zinc-400 hover:text-white"
                    >
                      {copied === 'wa-build' ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  </div>
                )}
                <div className="flex gap-3">
                  <button
                    onClick={async () => { await handleStatusChange(buildResult.page_id, 'published'); setShowBuilder(false); }}
                    className="flex items-center gap-2 px-5 py-2 bg-green-500/20 border border-green-500/40 text-green-300 text-sm rounded-lg hover:bg-green-500/30 transition-colors"
                  >
                    <Send size={14} /> Publish
                  </button>
                  <button onClick={() => setShowBuilder(false)} className="px-4 py-2 border border-zinc-700 text-zinc-500 text-sm rounded-lg">
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewHtml && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl max-h-[90vh] bg-zinc-950 border border-violet-500/30 rounded-xl p-4 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs text-violet-400 tracking-widest uppercase">Page Preview</div>
              <button onClick={() => setPreviewHtml(null)} className="text-zinc-500 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <div className="border border-zinc-800 rounded-lg overflow-hidden bg-white flex-1" style={{ minHeight: 480 }}>
              <iframe title="Landing page preview" srcDoc={previewHtml.html} className="w-full h-full" sandbox="allow-forms allow-scripts" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
