'use client';
import { friendlyMessage } from '@/lib/friendlyError';
import FriendlyError from '@/components/FriendlyError';
import { buildDriverOptions } from '@/lib/audienceLabels';
import { stripBullet } from '@/lib/copy';
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { MaaButton, MaaCard, ScreenHeader, FigureNote } from '@/components/maa';
import { getAuthHeaders } from '@/lib/api/authedFetch';
import { markStepComplete } from '@/lib/onboarding';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// Fix (2026-11-08): this request had no timeout — a stuck backend call left
// the UI spinning "Generating…" indefinitely with no way to recover, and
// the "Save personas and continue" button never appears without a result.
function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

// ── Multi‑select options (first 5 questions) ──
const CUSTOMER_OPTIONS = [
  'Early adopters / innovation seekers',
  'Value-driven mainstream buyers',
  'Premium / luxury-oriented customers',
  'Cost-conscious / budget-focused buyers',
  'Sustainability-minded consumers',
  'Performance-focused professionals',
  'Convenience-oriented users',
  'Digital-first / mobile-native audiences',
  'Omnichannel shoppers',
  'Enterprise decision-makers',
  'Small business owners / founders',
  'Growth-stage startup teams',
  'Community-driven / influence seekers',
  'Health & wellness motivated buyers',
  'Quality-focused product evaluators',
  'Risk-averse / security-conscious users',
  'Cultural niche audiences',
  'Subscription-preferred customers',
  'Service-oriented buyers',
  'Experience-hungry consumers',
];

const BUSINESS_TYPE_OPTIONS = [
  'B2B SaaS / enterprise platform',
  'Consumer goods / retail brand',
  'Professional services / consultancy',
  'Healthcare / wellness provider',
  'Financial services / fintech',
  'Education / training solution',
  'Media / entertainment platform',
  'Travel / hospitality business',
  'Industrial / manufacturing solution',
  'Technology hardware + software offering',
  'Marketplace / network platform',
  'Subscription-based service model',
  'Logistics / supply chain operator',
  'Corporate / internal business tool',
];

const OFFER_OPTIONS = [
  'Subscription software or platform',
  'Consulting / strategy services',
  'Digital product or app',
  'Hardware-enabled solution',
  'Integrated software + service bundle',
  'Marketplace or community platform',
  'Training / certification offering',
  'Performance / productivity tool',
  'Sustainability-focused product',
  'Security / privacy solution',
  'Operational efficiency system',
  'Customer experience enhancement service',
];

const GEO_OPTIONS = [
  'Dubai & Abu Dhabi (UAE)',
  'GCC Region (UAE, Saudi Arabia, Qatar, Kuwait)',
  'Middle East & North Africa (MENA)',
  'Global / International Markets',
  'Urban / Metropolitan Areas',
  'Tech Hubs (e.g., Silicon Valley, London, Singapore)',
  'Luxury Retail Markets',
  'Emerging Markets with Growing Middle Class',
  'Online / Digital-First (No Geographic Limit)',
  'In-Store + Hybrid (Physical Retail + App)',
  'Major Global Cities (Paris, Milan, New York, Dubai)',
  // ── Regions ──
  'North America (USA & Canada)',
  'Latin America & Caribbean',
  'Europe (EU & EEA)',
  'Nordics (Sweden, Norway, Denmark, Finland)',
  'Eastern Europe & CIS',
  'Sub-Saharan Africa',
  'South Asia (India, Pakistan, Bangladesh)',
  'Southeast Asia (ASEAN)',
  'East Asia (China, Japan, South Korea)',
  'Oceania (Australia & New Zealand)',
  // ── Gulf & Middle East ──
  'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman',
  'Egypt', 'Jordan', 'Lebanon', 'Iraq', 'Turkey', 'Israel',
  // ── Africa ──
  'Morocco', 'Algeria', 'Tunisia', 'Nigeria', 'Kenya', 'South Africa', 'Ghana', 'Ethiopia',
  // ── Europe ──
  'United Kingdom', 'Germany', 'France', 'Italy', 'Spain', 'Netherlands', 'Switzerland',
  'Poland', 'Portugal', 'Ireland', 'Russia', 'Ukraine',
  // ── Americas ──
  'United States', 'Canada', 'Mexico', 'Brazil', 'Argentina', 'Colombia', 'Chile',
  // ── Asia-Pacific ──
  'India', 'Pakistan', 'Bangladesh', 'Indonesia', 'Malaysia', 'Singapore', 'Thailand',
  'Vietnam', 'Philippines', 'China', 'Japan', 'South Korea', 'Hong Kong', 'Australia', 'New Zealand',
];


// ── Dropdown options (questions 6‑10) ──
const PAIN_POINTS_OPTIONS = [
  'Slow decision-making and long purchase cycles',
  'High operational or delivery costs',
  'Inconsistent customer experience across channels',
  'Poor product-market fit or low differentiation',
  'Lack of personalization and relevance',
  'Low trust due to privacy or security concerns',
  'Poor visibility into customer behavior or performance',
  'Difficulty scaling growth or adoption',
  'Fragmented systems and manual workflows',
  'High churn, returns, or low repeat usage',
];

const GOALS_OPTIONS = [
  'Increase conversion and revenue',
  'Improve customer retention and loyalty',
  'Deliver a consistent omni-channel experience',
  'Reduce friction and speed up adoption',
  'Enhance personalization and relevance',
  'Raise trust through security and transparency',
  'Scale operations with repeatable processes',
  'Differentiate from competitors through experience',
  'Create measurable impact from every interaction',
];

const CHANNELS_OPTIONS = [
  'Social media and visual platforms',
  'Short-form video and reels',
  'Professional networks and B2B forums',
  'Email and direct customer outreach',
  'Content marketing and thought leadership',
  'Search and digital advertising',
  'Partner and affiliate ecosystems',
  'In-person events and experiential channels',
];

const BUYING_BEHAVIOR_OPTIONS = [
  'Early adopters looking for innovation',
  'Research-driven decision makers',
  'Price-sensitive vs. value-seeking buyers',
  'Long-cycle enterprise procurement',
  'Fast, convenience-driven purchases',
];

const TECHNOGRAPHICS_OPTIONS = [
  'Mobile-first and app-first audiences',
  'Users comfortable with advanced analytics',
  'Cloud-native and SaaS-oriented buyers',
  'Privacy-conscious technology users',
  'Integrated with existing business systems',
];

// Rebuild (P1-B, 2026-11-08): personas now carry age/location/device
// behavior/motivations/objections/purchase triggers/ranked channels/
// messaging angle/day-in-the-life/inputs_used rather than the old
// age_range+income_level+preferred_platforms shape. Kept optional so a
// cached older result still renders.
type Persona = {
  name: string; age?: number | string; age_range?: string; occupation: string; income_level?: string;
  location?: string; device_behavior?: string;
  motivations?: string[]; objections?: string[]; purchase_triggers?: string[];
  pain_points?: string[]; goals?: string[];
  preferred_platforms?: string[]; ranked_channels?: string[];
  buying_behavior?: string; content_preferences?: string;
  messaging_angle?: string; day_in_the_life?: string;
  inputs_used?: string[];
};

// A persona missing pain points, channels, motivations, objections or inputs is never shown (the backend drops
// them too; this is the last line of defence for an older cached result).
const isCompletePersona = (p: Persona) =>
  Boolean(p?.name) && [p.motivations, p.objections, p.pain_points, p.ranked_channels, p.inputs_used]
    .every(v => Array.isArray(v) && v.some(x => String(x).trim()));
const cleanPersona = (p: Persona): Persona => {
  const clean = (v?: string[]) => (Array.isArray(v) ? v.map(stripBullet).filter(Boolean) : v);
  return { ...p, motivations: clean(p.motivations), objections: clean(p.objections), pain_points: clean(p.pain_points),
    purchase_triggers: clean(p.purchase_triggers), ranked_channels: clean(p.ranked_channels) };
};

/** Chip multi-select group — same toggle semantics and max-limit behaviour as before. */
function ChipGroup({
  legend, hint, options, selected, onToggle, max, tall,
}: {
  legend: string; hint: string; options: string[];
  selected: string[]; onToggle: (v: string) => void; max: number; tall?: boolean;
}) {
  return (
    <fieldset className="mb-6 border-0 p-0">
      <legend className="mb-2 flex w-full items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
        <span>{legend}</span>
        <span className="text-maa-45 normal-case tracking-normal">{hint}</span>
        <span className="ml-auto text-maa-accent-label" aria-live="polite">
          {selected.length}/{max}
        </span>
      </legend>
      <div className={`mt-2 flex ${tall ? 'max-h-[260px]' : 'max-h-[150px]'} flex-wrap gap-2 overflow-y-auto pr-1`}>
        {options.map(opt => {
          const on = selected.includes(opt);
          const atLimit = !on && selected.length >= max;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onToggle(opt)}
              aria-pressed={on}
              className={[
                'rounded-maa-chip border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors',
                on
                  ? 'maa-on border-maa-accent text-maa-accent-label'
                  : atLimit
                    ? 'border-maa text-maa-38 cursor-not-allowed'
                    : 'border-maa text-maa-62 hover:border-maa-accent hover:text-maa-accent-label',
              ].join(' ')}
            >
              {opt}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Single-select dropdown — real <label htmlFor> + native <select>. */
function SelectField({
  id, label, hint, value, onChange, options,
}: {
  id: string; label: string; hint: string; value: string;
  onChange: (v: string) => void; options: string[];
}) {
  return (
    <div className="mb-5 flex flex-col gap-2">
      <label htmlFor={id} className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        aria-describedby={`${id}-hint`}
        className="maa-field w-full px-3.5 py-3 text-sm outline-none"
      >
        <option value="">— Select —</option>
        {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
      </select>
      <p id={`${id}-hint`} className="text-[11px] text-maa-45">{hint}</p>
    </div>
  );
}

function PersonaCard({ persona }: { persona: Persona }) {
  const ageLabel = persona.age != null ? String(persona.age) : persona.age_range || '—';
  const channels = persona.ranked_channels?.length ? persona.ranked_channels : persona.preferred_platforms;
  return (
    <MaaCard as="article" className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">Audience type</p>
          <p className="mt-1 font-sora text-base text-white">{persona.name}</p>
          <p className="mt-1 font-mono text-[10px] text-maa-55">
            Age {ageLabel} · {persona.occupation}{persona.location ? ` · ${persona.location}` : ''}
          </p>
        </div>
        {persona.income_level ? (
          <span className="rounded-maa-chip border border-maa-accent px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em] text-maa-accent-label">
            {persona.income_level}
          </span>
        ) : null}
      </div>

      {persona.device_behavior && (
        <p className="text-[11px] text-maa-55"><span className="text-maa-45">Device:</span> {persona.device_behavior}</p>
      )}

      {persona.pain_points && persona.pain_points.length > 0 && (
        <div>
          <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-45">Pain points</p>
          <div className="flex flex-wrap gap-1">
            {persona.pain_points.slice(0, 3).map((p, i) => (
              <span key={i} className="rounded-maa-chip border border-maa px-2 py-[3px] text-[10px] text-maa-62">{p}</span>
            ))}
          </div>
        </div>
      )}

      {channels && channels.length > 0 && (
        <div>
          <p className="mb-1 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-45">Ranked channels</p>
          <div className="flex flex-wrap gap-1">
            {channels.map((p, i) => (
              <span key={i} className="rounded-maa-chip border border-maa-accent px-2 py-[3px] text-[10px] text-maa-accent-label">
                {i + 1}. {p}
              </span>
            ))}
          </div>
        </div>
      )}

      {persona.motivations && persona.motivations.length > 0 && (
        <p className="text-[11px] leading-relaxed text-maa-55">
          <span className="text-maa-45">Motivations:</span> {persona.motivations.join('; ')}
        </p>
      )}
      {persona.objections && persona.objections.length > 0 && (
        <p className="text-[11px] leading-relaxed text-maa-55">
          <span className="text-maa-45">Objections:</span> {persona.objections.join('; ')}
        </p>
      )}
      {persona.day_in_the_life && (
        <p className="text-[11px] italic leading-relaxed text-maa-45">&ldquo;{persona.day_in_the_life}&rdquo;</p>
      )}
      {persona.inputs_used && persona.inputs_used.length > 0 && (
        <p className="text-[10px] text-maa-38">Inputs used: {persona.inputs_used.join(', ')}</p>
      )}
      {persona.buying_behavior && <p className="text-[11px] leading-relaxed text-maa-55">{persona.buying_behavior}</p>}
    </MaaCard>
  );
}

export default function AudiencePage() {
  const router = useRouter();

  // Multi‑select states (first 5)
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);
  const [selectedBusinessTypes, setSelectedBusinessTypes] = useState<string[]>([]);
  const [selectedOffers, setSelectedOffers] = useState<string[]>([]);
  const [selectedGeos, setSelectedGeos] = useState<string[]>([]);
  const [selectedDrivers, setSelectedDrivers] = useState<string[]>([]);

  // Single‑select dropdown states (6‑10)
  const [painPoints, setPainPoints] = useState('');
  const [goals, setGoals] = useState('');
  const [channels, setChannels] = useState('');
  const [buyingBehavior, setBuyingBehavior] = useState('');
  const [technographics, setTechnographics] = useState('');

  const [loading, setLoading] = useState(false);
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audienceNote, setAudienceNote] = useState<string | null>(null);
  const [driverOptions, setDriverOptions] = useState<string[]>(buildDriverOptions());

  // Shared BrandProfile (P0-B fix): resolve this user's brand_id so the
  // backend can pull the REAL industry/product_service/target-age-range
  // set during the Brand DNA step, instead of this page guessing them from
  // audience-chip selections (which is the P1-B bug: industry and product
  // were previously reconstructed by joining business-type/offer choices).
  const [brandId, setBrandId] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        // The brand's own profile gives both the brand id and the words the driver labels are built from.
        const res = await fetch(`${BACKEND}/api/brand/profile`, { headers: await getAuthHeaders() });
        if (res.ok) {
          const body = await res.json();
          setBrandId(body.brand_id);
          setDriverOptions(buildDriverOptions({ product: body.profile?.product_service, industry: body.profile?.industry }));
        }
      } catch { /* non-fatal */ }
    })();
  }, []);

  // Toggle with max limits
  const toggleCustomer = (val: string) => {
    setSelectedCustomers(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : prev.length < 5 ? [...prev, val] : prev
    );
  };
  const toggleBusinessType = (val: string) => {
    setSelectedBusinessTypes(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : prev.length < 3 ? [...prev, val] : prev
    );
  };
  const toggleOffer = (val: string) => {
    setSelectedOffers(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : prev.length < 3 ? [...prev, val] : prev
    );
  };
  const toggleGeo = (val: string) => {
    setSelectedGeos(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : prev.length < 6 ? [...prev, val] : prev
    );
  };
  const toggleDriver = (val: string) => {
    setSelectedDrivers(prev =>
      prev.includes(val) ? prev.filter(v => v !== val) : prev.length < 5 ? [...prev, val] : prev
    );
  };

  const handleGenerate = async () => {
    if (selectedCustomers.length === 0) { setError('Please select at least one customer type.'); return; }
    if (selectedBusinessTypes.length === 0) { setError('Please select at least one business type.'); return; }
    if (selectedOffers.length === 0) { setError('Please select at least one offer.'); return; }
    if (selectedGeos.length === 0) { setError('Please select at least one location.'); return; }
    if (selectedDrivers.length === 0) { setError('Please select at least one driver.'); return; }

    setLoading(true); setError(null);
    try {
      const res = await fetchWithTimeout(`${BACKEND}/api/audience/personas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          // Rebuild fix (P1-B, 2026-11-08): the 10 categories now travel as
          // their own fields — the backend weights all of them instead of
          // whichever string this page used to collapse them into. Industry
          // and product_service are still sent as a fallback for when no
          // brand_id/profile exists yet, but the backend prefers the real
          // values saved during Brand DNA when brand_id resolves.
          brand_id: brandId || undefined,
          industry: selectedBusinessTypes.join(', ') || 'General',
          product_service: selectedOffers.join(', ') || 'Products and services',
          target_description: `Customer: ${selectedCustomers.join(', ')}. Geographic: ${selectedGeos.join(', ')}. Driver: ${selectedDrivers.join(', ')}. Pain points: ${painPoints || 'N/A'}. Goals: ${goals || 'N/A'}. Channels: ${channels || 'N/A'}. Buying behavior: ${buyingBehavior || 'N/A'}. Technographics: ${technographics || 'N/A'}.`,
          customer_type: selectedCustomers,
          business_type: selectedBusinessTypes,
          offer: selectedOffers,
          geographic: selectedGeos,
          customer_drivers: selectedDrivers,
          pain_points: painPoints ? [painPoints] : [],
          goals: goals ? [goals] : [],
          channels: channels ? [channels] : [],
          buying_behavior: buyingBehavior ? [buyingBehavior] : [],
          technographics: technographics ? [technographics] : [],
        }),
      }, 90_000);
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      const p = data.personas?.personas || data.personas;
      // Internal checks are never shown; only an honest, calm note when fewer personas could be built.
      setAudienceNote(typeof data.audience_note === 'string' && data.audience_note ? data.audience_note : null);
      if (Array.isArray(p)) setPersonas(p.filter(isCompletePersona).map(cleanPersona));
      else throw new Error('Unexpected response format');
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Persona generation took too long and was cancelled. Please retry.');
      } else {
        setError(friendlyMessage(err));
      }
    } finally { setLoading(false); }
  };

  return (
    <main className="min-h-screen bg-maa-bg px-6 py-10 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-8">

        <ScreenHeader
          system="PERSONA ENGINE"
          route="/audience"
          title="Audience"
          status={{ text: 'ONBOARDING STAGE 03', tone: 'neutral' }}
        />

        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,420px)] gap-8 maa-lg:grid-cols-1">

          {/* LEFT — structured audience inputs */}
          <MaaCard as="section" className="bg-maa-panel">
            <h2 className="mb-6 font-sora text-[17px] text-white">Audience target</h2>

            <ChipGroup
              legend="1. Who is your customer?"
              hint="Choose up to 5."
              options={CUSTOMER_OPTIONS}
              selected={selectedCustomers}
              onToggle={toggleCustomer}
              max={5}
            />
            <ChipGroup
              legend="2. What type of business are you?"
              hint="Choose up to 3."
              options={BUSINESS_TYPE_OPTIONS}
              selected={selectedBusinessTypes}
              onToggle={toggleBusinessType}
              max={3}
            />
            <ChipGroup
              legend="3. What do you sell or offer?"
              hint="Choose up to 3."
              options={OFFER_OPTIONS}
              selected={selectedOffers}
              onToggle={toggleOffer}
              max={3}
            />
            <ChipGroup
              legend="4. Where are your customers?"
              hint="Choose up to 6."
              options={GEO_OPTIONS}
              selected={selectedGeos}
              onToggle={toggleGeo}
              max={6}
              tall
            />
            <ChipGroup
              legend="5. What drives your customer?"
              hint="Most important. Choose up to 5."
              options={driverOptions}
              selected={selectedDrivers}
              onToggle={toggleDriver}
              max={5}
            />

            <div className="grid grid-cols-2 gap-x-6 maa-sm:grid-cols-1">
              <SelectField
                id="audience-pain-points"
                label="6. Main pain points / challenges"
                hint="Select the most pressing issue."
                value={painPoints}
                onChange={setPainPoints}
                options={PAIN_POINTS_OPTIONS}
              />
              <SelectField
                id="audience-goals"
                label="7. Goals & desired outcomes"
                hint="What does success look like?"
                value={goals}
                onChange={setGoals}
                options={GOALS_OPTIONS}
              />
              <SelectField
                id="audience-channels"
                label="8. Preferred channels & sources"
                hint="Where do they consume information?"
                value={channels}
                onChange={setChannels}
                options={CHANNELS_OPTIONS}
              />
              <SelectField
                id="audience-buying-behavior"
                label="9. Buying behaviour / stage"
                hint="How do they make purchase decisions?"
                value={buyingBehavior}
                onChange={setBuyingBehavior}
                options={BUYING_BEHAVIOR_OPTIONS}
              />
              <SelectField
                id="audience-technographics"
                label="10. Technographics (tech usage)"
                hint="What technology do they use or prefer?"
                value={technographics}
                onChange={setTechnographics}
                options={TECHNOGRAPHICS_OPTIONS}
              />
            </div>
          </MaaCard>

          {/* RIGHT — personas outcome */}
          <section className="flex flex-col gap-4" aria-label="Generated personas">

            {error && <FriendlyError message={error} onRetry={handleGenerate} busy={loading} />}

            {personas ? (
              <div className="flex flex-col gap-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-success">
                  {personas.length} audience {personas.length === 1 ? 'type' : 'types'} generated
                </p>
                {audienceNote && <p className="text-[11px] leading-relaxed text-maa-55">{audienceNote}</p>}
                {personas.map((p, i) => <PersonaCard key={i} persona={p} />)}
              </div>
            ) : (
              <MaaCard className="flex flex-col items-start gap-3 bg-maa-panel">
                <p className="font-sora text-[17px] text-white">
                  {loading ? 'Building personas…' : 'Persona preview'}
                </p>
                <p className="text-[12px] leading-relaxed text-maa-55">
                  {loading
                    ? 'Mapping your target market…'
                    : 'Select your audience inputs, then generate personas.'}
                </p>
                <FigureNote kind="not-computed" />
              </MaaCard>
            )}

            <div className="mt-2 flex flex-wrap gap-3">
              <MaaButton variant="cta" onClick={handleGenerate} disabled={loading}>
                {loading ? 'Generating…' : personas ? 'Regenerate personas' : 'Generate personas'}
              </MaaButton>

              {personas && (
                <MaaButton variant="cta" onClick={() => { void markStepComplete('audience'); router.push('/swot-workspace'); }}>
                  Save personas and continue
                </MaaButton>
              )}

              <MaaButton variant="ghost" onClick={() => router.push('/brand-dna')}>
                Back
              </MaaButton>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
