'use client';
import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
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
 *
 * UI MIGRATION NOTE (visual only — no functional change):
 *  - Restyled to the MAA design system (`EXECUTION SYSTEM · /landing-pages`).
 *  - The side-by-side AR (RTL, primary) / EN (LTR, secondary) preview in the
 *    builder is rendered from the CURRENT FORM STATE the user is typing, not
 *    from invented copy. Empty fields show a neutral placeholder string.
 *  - TRUTHFULNESS: the handoff's conversion comparison (AR 6.4% vs EN 3.1%,
 *    "1,900 sessions") has no source in this app — there is no analytics or
 *    per-language session endpoint — so those figures are NOT rendered. The
 *    comparison uses each page's real `conversion_rate` / `leads_count` from
 *    GET /api/zone/landing-pages, and the per-language split and session
 *    volume are disclosed as NOT COMPUTED / NOT CONNECTED.
 *  - Every fetch (URL, method, headers, body keys), confirm()/alert() guards,
 *    busyId gating, modal state and clipboard handler are carried over verbatim.
 *  - ACCESSIBILITY: the builder's field labels are now real <label htmlFor>
 *    bound to control ids (they were unbound <label> elements before).
 */
import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Plus, X, Copy, Check, Loader2, Trash2, Layers, Send } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { ScreenHeader, MaaCard, MaaButton, FigureNote, NotComputed } from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';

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
  draft:     'border-maa text-maa-55',
  published: 'border-maa-accent text-maa-success',
  archived:  'border-maa text-maa-38',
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

const FIELD_CLASS = 'maa-field w-full px-3 py-2 text-sm outline-none';
const LABEL_CLASS = 'mb-1 block font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55';

/**
 * Preview panel — mirrors whatever the user has typed into the builder.
 * `dir`/`font-arabic` on the Arabic side; the English side is marked
 * data-no-ar so localisation passes leave it in English.
 */
function PreviewPanel({
  lang,
  form,
}: {
  lang: 'ar' | 'en';
  form: BuildFormState;
}) {
  const ar = lang === 'ar';
  const headline = form.headline || (ar ? 'العنوان الرئيسي' : 'Your headline');
  const subhead = form.subheadline || (ar ? 'النص الفرعي' : 'Your subheadline');
  const cta = form.cta_text || (ar ? 'ابدأ الآن' : 'Get Started');

  return (
    <section
      dir={ar ? 'rtl' : 'ltr'}
      {...(ar ? {} : { 'data-no-ar': 'true' })}
      className={`rounded-maa-card border p-5 ${
        ar ? 'border-maa-accent bg-[rgba(232,176,75,0.06)]' : 'border-maa bg-[rgba(255,255,255,0.02)]'
      }`}
    >
      <p className={`font-mono text-[9px] uppercase tracking-[0.16em] ${ar ? 'text-maa-accent-label' : 'text-maa-45'}`}>
        {ar ? 'AR · PRIMARY' : 'EN · SECONDARY'}
      </p>
      <div
        className="mt-3 flex h-24 items-center justify-center rounded-maa-control border border-dashed border-maa text-[10px] uppercase tracking-[0.14em] text-maa-38"
        aria-label={ar ? 'Arabic hero image placeholder' : 'English hero image placeholder'}
        role="img"
      >
        Image placeholder
      </div>
      <h4 className={`mt-3 font-sora text-[17px] leading-snug text-white ${ar ? 'font-arabic' : ''}`}>
        {headline}
      </h4>
      <p className={`mt-1.5 text-[13px] leading-relaxed text-maa-55 ${ar ? 'font-arabic' : ''}`}>
        {subhead}
      </p>
      <span
        className={`mt-3 inline-flex rounded-maa-control px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] ${
          ar
            ? 'border border-maa-accent bg-[rgba(232,176,75,0.16)] text-maa-accent-label font-arabic'
            : 'border border-maa text-maa-72'
        }`}
      >
        {cta}
      </span>
    </section>
  );
}

interface OwnedBrand {
  id: string;
  name?: string | null;
}

export default function LandingPagesPage() {
  /**
   * BRAND + IDENTITY (2026-09-14). This screen used to hold two hardcoded
   * values: MAA_CONSTANTS.BRAND_ID and a literal email address. Both were
   * wrong in the same way — a client cannot know who the caller is or which
   * brands they own, only the server can.
   *
   * The constant was not a row in `brands` at all, so every page built was
   * filed under a brand nobody owns and the list route (scoped to brands the
   * caller owns) filtered it straight back out. The literal email meant every
   * other account would have queried against one person's address.
   *
   * Brands now come from GET /api/brands, and the caller's email is taken
   * from the verified session server-side and never sent by this page.
   */
  const [brands, setBrands] = useState<OwnedBrand[]>([]);
  const [brandId, setBrandId] = useState<string>('');

  const [pages, setPages] = useState<LandingPage[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);
  const [building, setBuilding] = useState(false);
  const [form, setForm] = useState<BuildFormState>(DEFAULT_FORM);
  const [buildResult, setBuildResult] = useState<BuildResult | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<{ id: string; html: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchBrands = async () => {
    try {
      const res = await authedFetch(`${BACKEND}/api/brands`);
      if (!res.ok) throw new Error(`Brands request failed (${res.status})`);
      const data = await res.json();
      const list: OwnedBrand[] = Array.isArray(data.brands) ? data.brands : [];
      setBrands(list);
      if (list.length > 0) setBrandId((prev: string) => prev || list[0].id);
      return list;
    } catch (e) {
      setLoadError(friendlyMessage(e));
      return [];
    }
  };

  // A failed request is NOT an empty account. This used to `catch { setPages([]) }`,
  // so a 500 rendered as "No landing pages yet" with a build button that would
  // fail too. The error is surfaced instead.
  const fetchPages = async (forBrand?: string) => {
    const target = forBrand ?? brandId;
    try {
      setLoadError(null);
      const qs = target ? `?brand_id=${encodeURIComponent(target)}` : '';
      const res = await authedFetch(`${BACKEND}/api/zone/landing-pages${qs}`);
      if (!res.ok) {
        let detail = `Request failed (${res.status})`;
        try {
          const body = await res.json();
          // FastAPI validation errors (422) send `detail` as an array of
          // {loc, msg, type} objects, not a string — String(body.detail) on
          // that array stringified each entry to the literal text
          // "[object Object]" instead of a readable message. Join the
          // messages when it's an array of objects; otherwise use it as-is.
          if (Array.isArray(body?.detail)) {
            detail = body.detail
              .map((d: unknown) => (d && typeof d === 'object' && 'msg' in d ? String((d as { msg: unknown }).msg) : String(d)))
              .join('; ') || detail;
          } else if (body?.detail) {
            detail = String(body.detail);
          }
        } catch {
          /* response had no JSON body — keep the status-code message */
        }
        throw new Error(detail);
      }
      const data = await res.json();
      setPages(Array.isArray(data.pages) ? data.pages : []);
    } catch (e) {
      setPages([]);
      setLoadError(friendlyMessage(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      const list = await fetchBrands();
      await fetchPages(list[0]?.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openBuilder = () => {
    setForm(DEFAULT_FORM);
    setBuildResult(null);
    setBuildError(null);
    setShowBuilder(true);
  };

  const handleBuild = async () => {
    if (!form.campaign_name.trim()) {
      alert('Campaign Name is required.');
      return;
    }
    setBuilding(true);
    setBuildResult(null);
    setBuildError(null);
    try {
      const res = await authedFetch(`${BACKEND}/api/zone/landing-pages/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand_name: brands.find((b: OwnedBrand) => b.id === brandId)?.name || 'My brand',
          campaign_name: form.campaign_name,
          language: form.language,
          page_type: form.page_type,
          headline: form.headline || undefined,
          subheadline: form.subheadline || undefined,
          cta_text: form.cta_text,
          whatsapp_number: form.whatsapp_number || undefined,
          brand_colors: { primary: form.primary_color, secondary: form.secondary_color },
          // user_email is deliberately NOT sent: the server takes it from the
          // verified session. A client-supplied identity is not an identity.
          brand_id: brandId,
        }),
      });
      // FABRICATED SUCCESS (2026-09-14). This used to setBuildResult(data)
      // unconditionally. On an error response the body has no html_content,
      // so the modal rendered its "Page Generated" heading over an iframe
      // with srcDoc={undefined} — a blank white box — while nothing had been
      // generated or saved. A failure was indistinguishable from a success.
      let data: Partial<BuildResult> & { detail?: unknown } = {};
      try {
        data = await res.json();
      } catch {
        /* non-JSON body — handled by the !res.ok branch below */
      }

      if (!res.ok) {
        console.error('[landing-pages] build failed:', res.status, data?.detail);
        setBuildError(friendlyMessage(null));
        return;
      }
      if (!data.html_content || !data.page_id) {
        setBuildError(
          'The server reported success but returned no page content. Nothing was saved.',
        );
        return;
      }

      setBuildError(null);
      setBuildResult(data as BuildResult);
      fetchPages();
    } catch (e) {
      setBuildError(friendlyMessage(e));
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
      const res = await authedFetch(`${BACKEND}/api/zone/landing-pages/${page.id}`);
      const data = await res.json();
      setPreviewHtml({ id: page.id, html: data.page?.html_content || '<p style="font-family:sans-serif;padding:20px">No preview available.</p>' });
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (pageId: string, status: string) => {
    setBusyId(pageId);
    try {
      // CONTRACT (2026-09-14): the live route reads `status` as a QUERY
      // parameter, not a JSON body. Sending it in the body meant FastAPI saw
      // no status at all and answered 422, so Publish never worked.
      const res = await authedFetch(
        `${BACKEND}/api/zone/landing-pages/${pageId}/status?status=${encodeURIComponent(status)}`,
        { method: 'PATCH' },
      );
      if (!res.ok) {
        let detail = `Status change failed (${res.status}).`;
        try {
          const body = await res.json();
          if (body?.detail) detail = String(body.detail);
        } catch {
          /* no JSON body */
        }
        throw new Error(detail);
      }
      await fetchPages();
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (pageId: string) => {
    setBusyId(pageId);
    try {
      await authedFetch(`${BACKEND}/api/zone/landing-pages/${pageId}/duplicate`, { method: 'POST' });
      await fetchPages();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (pageId: string, permanent: boolean) => {
    if (!confirm(permanent ? 'Delete this draft permanently?' : 'Archive this landing page?')) return;
    setBusyId(pageId);
    try {
      const res = await authedFetch(`${BACKEND}/api/zone/landing-pages/${pageId}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`delete failed: ${res.status}`);
      await fetchPages();
    } catch (e) {
      setLoadError(friendlyMessage(e, permanent ? 'That page could not be deleted. Please try again.' : 'That page could not be archived. Please try again.'));
    } finally {
      setBusyId(null);
    }
  };

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  // Real conversion comparison inputs, straight from the pages list.
  const arPages = pages.filter(p => p.language === 'ar');
  const enPages = pages.filter(p => p.language === 'en');
  const avgCvr = (list: LandingPage[]) =>
    list.length ? list.reduce((s, p) => s + (p.conversion_rate || 0), 0) / list.length : null;
  const arCvr = avgCvr(arPages);
  const enCvr = avgCvr(enPages);
  const totalLeads = pages.reduce((s, p) => s + (p.leads_count || 0), 0);

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg text-white">
      <div className="flex flex-col gap-5 p-6 maa-md:p-4">
        <ScreenHeader
          system="EXECUTION SYSTEM"
          route="/landing-pages"
          title="AI Landing Page Builder"
          status={{
            text: loading ? 'LOADING' : `${pages.length} PAGES · ${totalLeads} LEADS`,
            tone: loading ? 'neutral' : 'success',
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[70ch] text-[13px] leading-relaxed text-maa-55">
            Bilingual AR/EN pages with WhatsApp CTA &amp; lead capture, generated instantly.
          </p>
          <div className="flex items-center gap-2">
            {brands.length > 1 ? (
              <>
                <label
                  htmlFor="lp-brand"
                  className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45"
                >
                  Brand
                </label>
                <select
                  id="lp-brand"
                  value={brandId}
                  onChange={(e: ChangeEvent<HTMLSelectElement>) => {
                    const next = e.target.value;
                    setBrandId(next);
                    setLoading(true);
                    fetchPages(next);
                  }}
                  className="rounded-maa-chip border border-maa bg-transparent px-2 py-1 text-[12px] text-maa-72"
                >
                  {brands.map((b: OwnedBrand) => (
                    <option key={b.id} value={b.id} className="bg-maa-bg">
                      {b.name || b.id}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
            <MaaButton
              variant="cta"
              size="sm"
              onClick={openBuilder}
              disabled={brands.length === 0}
            >
              <Plus size={14} aria-hidden="true" /> New Page
            </MaaButton>
          </div>
        </div>

        {loadError ? (
          <div
            role="alert"
            className="rounded-maa-card border border-maa-warning bg-[rgba(220,80,80,0.08)] px-4 py-3"
          >
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-warning">
              Could not load this screen
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-maa-72">{loadError}</p>
            <RetryButton onRetry={() => { void fetchBrands(); void fetchPages(); }} />
            <p className="mt-1 text-[11px] text-maa-55">
              This is a load failure, not an empty account &mdash; existing pages are not
              shown and may still exist.
            </p>
          </div>
        ) : null}

        {!loading && !loadError && brands.length === 0 ? (
          <div className="rounded-maa-card border border-dashed border-maa py-10 text-center">
            <p className="text-sm text-maa-45">
              No brand is set up for this account, so a page has nowhere to be filed.
            </p>
            <p className="mt-1 text-[12px] text-maa-38">Complete brand onboarding first.</p>
          </div>
        ) : null}

        {/* Pages grid */}
        {loading ? (
          <div className="py-16 text-center text-sm text-maa-45">Loading landing pages...</div>
        ) : loadError || brands.length === 0 ? null : pages.length === 0 ? (
          <div className="rounded-maa-card border border-dashed border-maa py-16 text-center">
            <Layers className="mx-auto mb-3 text-maa-38" size={32} aria-hidden="true" />
            <p className="mb-4 text-sm text-maa-45">No landing pages yet.</p>
            <MaaButton variant="cta" size="sm" onClick={openBuilder}>
              Build Your First Landing Page
            </MaaButton>
          </div>
        ) : (
          <ul className="grid grid-cols-3 gap-4 maa-lg:grid-cols-2 maa-md:grid-cols-1">
            {pages.map(page => (
              <MaaCard as="li" key={page.id} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate font-sora text-[15px] text-white">{page.campaign_name}</h2>
                    <p className="truncate text-[12px] text-maa-45">{page.brand_name}</p>
                  </div>
                  <span className={`shrink-0 rounded-maa-chip border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${STATUS_STYLES[page.status] || STATUS_STYLES.draft}`}>
                    {page.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-maa-chip border border-maa-accent px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label">
                    {LANGUAGE_LABELS[page.language] || page.language}
                  </span>
                  <span className="rounded-maa-chip border border-maa px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-55">
                    {PAGE_TYPE_LABELS[page.page_type] || page.page_type}
                  </span>
                </div>

                <div className="flex items-center gap-4 font-mono text-[11px] text-maa-62">
                  <span>{page.leads_count} leads</span>
                  <span>{page.conversion_rate}% CVR</span>
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-maa pt-3">
                  <MaaButton variant="ghost" size="sm" onClick={() => handlePreview(page)} disabled={busyId === page.id}>
                    Preview
                  </MaaButton>
                  {page.status !== 'published' ? (
                    <MaaButton variant="ghost" size="sm" onClick={() => handleStatusChange(page.id, 'published')} disabled={busyId === page.id}>
                      Publish
                    </MaaButton>
                  ) : (
                    <MaaButton variant="ghost" size="sm" onClick={() => handleStatusChange(page.id, 'draft')} disabled={busyId === page.id}>
                      Unpublish
                    </MaaButton>
                  )}
                  <MaaButton variant="ghost" size="sm" onClick={() => handleDuplicate(page.id)} disabled={busyId === page.id}>
                    Duplicate
                  </MaaButton>
                  <MaaButton
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    onClick={() => handleDelete(page.id, page.status === 'archived')}
                    disabled={busyId === page.id}
                    aria-label={`${page.status === 'archived' ? 'Delete' : 'Archive'} landing page ${page.campaign_name}`}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </MaaButton>
                </div>
              </MaaCard>
            ))}
          </ul>
        )}

        {/* Conversion comparison — real values only */}
        {!loading && pages.length > 0 && (
          <MaaCard as="section">
            <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
              Conversion comparison
            </h2>
            <div className="mt-3 grid grid-cols-3 gap-5 maa-md:grid-cols-1">
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                  Arabic pages · avg CVR
                </p>
                <p className="mt-1 font-sora text-[22px] font-light text-white">
                  {arCvr === null ? <NotComputed /> : `${arCvr.toFixed(1)}%`}
                </p>
                <p className="mt-1 text-[11px] text-maa-45">{arPages.length} page(s)</p>
              </div>
              <div data-no-ar="true">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                  English pages · avg CVR
                </p>
                <p className="mt-1 font-sora text-[22px] font-light text-white">
                  {enCvr === null ? <NotComputed /> : `${enCvr.toFixed(1)}%`}
                </p>
                <p className="mt-1 text-[11px] text-maa-45">{enPages.length} page(s)</p>
              </div>
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Sessions</p>
                <p className="mt-1 font-sora text-[22px] font-light text-white">
                  <NotComputed />
                </p>
                <div className="mt-2">
                  <FigureNote kind="not-connected" prefix="ANALYTICS" />
                </div>
              </div>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-maa-45">
              CVR figures are the averages of each page&apos;s stored <code className="font-mono">conversion_rate</code>.
              Bilingual pages are excluded because the API reports one rate per page, not per language,
              and no session volume is available.
            </p>
          </MaaCard>
        )}

        {/* Page intelligence note */}
        <MaaCard as="section">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            Page intelligence
          </h2>
          <p className="mt-2.5 text-[13px] leading-relaxed text-maa-55">
            Copy, layout and colours are produced by the build endpoint at generation time. There is no
            ongoing page-performance model scoring these pages after publish, so no recommendation,
            heat-map or variant-lift figure is shown.
          </p>
          <div className="mt-2.5">
            <FigureNote kind="not-computed" prefix="PAGE INTELLIGENCE" />
          </div>
        </MaaCard>

        {/* Builder Modal */}
        {showBuilder && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="New landing page"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          >
            <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-maa-card border border-maa-accent bg-maa-panel p-6">
              <div className="mb-5 flex items-center justify-between">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                  New Landing Page
                </p>
                <button
                  type="button"
                  onClick={() => setShowBuilder(false)}
                  aria-label="Close builder"
                  className="maa-focus text-maa-45 hover:text-white"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              {buildError ? (
                <div
                  role="alert"
                  className="mb-4 rounded-maa-card border border-maa-warning bg-[rgba(220,80,80,0.08)] px-4 py-3"
                >
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-warning">
                    Page not generated
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-maa-72">{buildError}</p>
                  <RetryButton onRetry={() => void handleBuild()} />
                  <p className="mt-1 text-[11px] text-maa-55">
                    Nothing was saved. Your settings below are unchanged &mdash; you can
                    adjust them and try again.
                  </p>
                </div>
              ) : null}

              {!buildResult ? (
                <>
                  <div className="grid grid-cols-2 gap-4 maa-md:grid-cols-1">
                    <div className="col-span-2 maa-md:col-span-1">
                      <label htmlFor="lp-campaign-name" className={LABEL_CLASS}>Campaign Name *</label>
                      <input
                        id="lp-campaign-name"
                        type="text"
                        required
                        value={form.campaign_name}
                        onChange={e => setForm(prev => ({ ...prev, campaign_name: e.target.value }))}
                        placeholder="Ramadan Lead Gen Push"
                        className={FIELD_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="lp-language" className={LABEL_CLASS}>Language</label>
                      <select
                        id="lp-language"
                        value={form.language}
                        onChange={e => setForm(prev => ({ ...prev, language: e.target.value as BuildFormState['language'] }))}
                        className={FIELD_CLASS}
                      >
                        <option value="en">English</option>
                        <option value="ar">Arabic</option>
                        <option value="both">Bilingual (AR + EN)</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="lp-page-type" className={LABEL_CLASS}>Page Type</label>
                      <select
                        id="lp-page-type"
                        value={form.page_type}
                        onChange={e => setForm(prev => ({ ...prev, page_type: e.target.value as BuildFormState['page_type'] }))}
                        className={FIELD_CLASS}
                      >
                        <option value="lead_capture">Lead Capture</option>
                        <option value="product">Product</option>
                        <option value="event">Event</option>
                        <option value="service">Service</option>
                      </select>
                    </div>

                    <div className="col-span-2 maa-md:col-span-1">
                      <label htmlFor="lp-headline" className={LABEL_CLASS}>Headline</label>
                      <input
                        id="lp-headline"
                        type="text"
                        value={form.headline}
                        onChange={e => setForm(prev => ({ ...prev, headline: e.target.value }))}
                        placeholder="Grow Your Brand With AI-Powered Marketing"
                        className={FIELD_CLASS}
                      />
                    </div>

                    <div className="col-span-2 maa-md:col-span-1">
                      <label htmlFor="lp-subheadline" className={LABEL_CLASS}>Subheadline</label>
                      <input
                        id="lp-subheadline"
                        type="text"
                        value={form.subheadline}
                        onChange={e => setForm(prev => ({ ...prev, subheadline: e.target.value }))}
                        placeholder="Book a free strategy call today"
                        className={FIELD_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="lp-cta-text" className={LABEL_CLASS}>CTA Text</label>
                      <input
                        id="lp-cta-text"
                        type="text"
                        value={form.cta_text}
                        onChange={e => setForm(prev => ({ ...prev, cta_text: e.target.value }))}
                        placeholder="Get Started"
                        className={FIELD_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="lp-whatsapp" className={LABEL_CLASS}>WhatsApp Number</label>
                      <input
                        id="lp-whatsapp"
                        type="text"
                        inputMode="numeric"
                        value={form.whatsapp_number}
                        onChange={e => setForm(prev => ({ ...prev, whatsapp_number: e.target.value.replace(/[^0-9]/g, '') }))}
                        placeholder="971501234567"
                        className={FIELD_CLASS}
                      />
                    </div>

                    <div>
                      <label htmlFor="lp-primary-color" className={LABEL_CLASS}>Primary Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          id="lp-primary-color"
                          type="color"
                          value={form.primary_color}
                          onChange={e => setForm(prev => ({ ...prev, primary_color: e.target.value }))}
                          className="h-9 w-10 cursor-pointer rounded-maa-control border border-maa bg-maa-cell"
                        />
                        <span className="font-mono text-[11px] text-maa-45">{form.primary_color}</span>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="lp-secondary-color" className={LABEL_CLASS}>Background Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          id="lp-secondary-color"
                          type="color"
                          value={form.secondary_color}
                          onChange={e => setForm(prev => ({ ...prev, secondary_color: e.target.value }))}
                          className="h-9 w-10 cursor-pointer rounded-maa-control border border-maa bg-maa-cell"
                        />
                        <span className="font-mono text-[11px] text-maa-45">{form.secondary_color}</span>
                      </div>
                    </div>
                  </div>

                  {/* Side-by-side AR (primary) / EN (secondary) preview of the typed content */}
                  <div className="mt-5">
                    <h3 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                      Preview — Arabic primary · English secondary
                    </h3>
                    <div className="mt-2.5 grid grid-cols-2 gap-4 maa-md:grid-cols-1">
                      <PreviewPanel lang="ar" form={form} />
                      <PreviewPanel lang="en" form={form} />
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-maa-45">
                      This is a layout preview of what you have typed. The final page is rendered by the
                      build endpoint; Arabic copy is not machine-translated here.
                    </p>
                  </div>

                  <div className="mt-5 flex gap-3">
                    <MaaButton variant="cta" size="md" onClick={handleBuild} disabled={building}>
                      {building ? (<><Loader2 size={14} className="animate-spin" aria-hidden="true" /> Generating...</>) : 'Generate Page'}
                    </MaaButton>
                    <MaaButton variant="ghost" size="md" onClick={() => setShowBuilder(false)}>
                      Cancel
                    </MaaButton>
                  </div>
                </>
              ) : (
                <div>
                  <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-success">
                    Page Generated
                  </p>
                  <div className="mb-4 overflow-hidden rounded-maa-card border border-maa bg-white" style={{ height: 420 }}>
                    <iframe title="Landing page preview" srcDoc={buildResult.html_content} className="h-full w-full" sandbox="allow-forms allow-scripts" />
                  </div>
                  {buildResult.whatsapp_url && (
                    <div className="mb-4 flex items-center gap-2 text-xs">
                      <span className="text-maa-45">WhatsApp CTA:</span>
                      <code className="flex-1 truncate font-mono text-maa-success">{buildResult.whatsapp_url}</code>
                      <button
                        type="button"
                        onClick={() => copyText(buildResult.whatsapp_url as string, 'wa-build')}
                        aria-label="Copy WhatsApp CTA link"
                        className="maa-focus rounded-maa-control border border-maa p-1 text-maa-55 hover:text-white"
                      >
                        {copied === 'wa-build' ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                      </button>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <MaaButton
                      variant="cta"
                      size="md"
                      onClick={async () => { await handleStatusChange(buildResult.page_id, 'published'); setShowBuilder(false); }}
                    >
                      <Send size={14} aria-hidden="true" /> Publish
                    </MaaButton>
                    <MaaButton variant="ghost" size="md" onClick={() => setShowBuilder(false)}>
                      Close
                    </MaaButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Preview Modal */}
        {previewHtml && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Page preview"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          >
            <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-maa-card border border-maa-accent bg-maa-panel p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                  Page Preview
                </p>
                <button
                  type="button"
                  onClick={() => setPreviewHtml(null)}
                  aria-label="Close preview"
                  className="maa-focus text-maa-45 hover:text-white"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden rounded-maa-card border border-maa bg-white" style={{ minHeight: 480 }}>
                <iframe title="Landing page preview" srcDoc={previewHtml.html} className="h-full w-full" sandbox="allow-forms allow-scripts" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
