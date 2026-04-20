'use client';
import React, { useState } from 'react';
import { Target, Users, ArrowRight, ArrowLeft, Sparkles, CheckCircle, AlertCircle, Brain, Info, ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Guided options so non-marketers can't go wrong ──
const SEGMENTS = [
  'High-Net-Worth Individuals','Business Owners & Entrepreneurs','Corporate Executives (C-Suite)',
  'Young Professionals (25–35)','Gen-Z Consumers (18–25)','Millennial Parents',
  'E-Commerce Shoppers','Tech-Savvy Early Adopters','Health & Wellness Enthusiasts',
  'Fashion-Forward Consumers','Small Business Owners','Freelancers & Creators'
];

const NICHE_OPTIONS = [
  { label: 'Luxury Fashion & Apparel', value: 'Luxury Fashion & Apparel' },
  { label: 'Online Retail / E-Commerce', value: 'Online Retail / E-Commerce' },
  { label: 'Beauty & Skincare', value: 'Beauty & Skincare' },
  { label: 'Food & Beverage / Restaurant', value: 'Food & Beverage / Restaurant' },
  { label: 'Real Estate', value: 'Real Estate' },
  { label: 'Fitness & Wellness', value: 'Fitness & Wellness' },
  { label: 'Technology / Software (SaaS)', value: 'Technology / Software (SaaS)' },
  { label: 'Digital Marketing Agency', value: 'Digital Marketing Agency' },
  { label: 'Education / Online Courses', value: 'Education / Online Courses' },
  { label: 'Finance & Investment', value: 'Finance & Investment' },
  { label: 'Travel & Hospitality', value: 'Travel & Hospitality' },
  { label: 'Healthcare & Medical', value: 'Healthcare & Medical' },
  { label: 'Other — I\'ll describe it', value: 'other' },
];

const PRODUCT_PRESETS = [
  'Physical products (clothing, accessories, goods)',
  'Digital products (courses, ebooks, software)',
  'Services (consulting, freelance, agency work)',
  'Subscription / membership',
  'Restaurant / food delivery',
  'Real estate listings',
  'Mobile app',
  'SaaS platform',
];

const GEO_PRESETS = [
  'Dubai, UAE','Abu Dhabi, UAE','UAE — Nationwide',
  'Saudi Arabia (KSA)','GCC Region (UAE, KSA, Kuwait, Qatar)',
  'Middle East & North Africa (MENA)','United Kingdom','United States',
  'Global / Worldwide','Europe','Southeast Asia'
];

const PSYCHO_PRESETS = [
  { label: 'Wants to look successful / impressive to others', value: 'Status-driven, aspirational, success-oriented' },
  { label: 'Cares about quality and authenticity', value: 'Quality-focused, detail-oriented, values authenticity' },
  { label: 'Always looking for the best deal / value for money', value: 'Price-conscious, deal-seeking, value-driven' },
  { label: 'Follows trends and stays current with pop culture', value: 'Trend-follower, culturally aware, FOMO-driven' },
  { label: 'Health-conscious, values wellbeing', value: 'Health-conscious, wellness-focused, mindful' },
  { label: 'Tech-savvy, early adopter of new tools', value: 'Tech-forward, innovation-driven, early adopter' },
  { label: 'Busy professional who values time-saving solutions', value: 'Efficiency-driven, time-poor professional, convenience-seeker' },
  { label: 'Cares about sustainability and ethical brands', value: 'Eco-conscious, values-driven, ethical consumer' },
];

type Persona = {
  name: string; age_range: string; occupation: string; income_level: string;
  pain_points: string[]; goals: string[]; preferred_platforms: string[];
  buying_behavior: string; content_preferences: string;
};

function PersonaCard({ persona, index }: { persona: Persona; index: number }) {
  const colors = ['#A855F7','#7C3AED','#6D28D9'];
  const color = colors[index % 3];
  return (
    <div className="bg-white/10 border border-white/20 rounded-2xl p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[#F8FAFC] font-black text-sm uppercase tracking-wider">{persona.name}</p>
          <p className="text-[#E9D5FF] text-[10px] font-mono mt-0.5">{persona.age_range} · {persona.occupation}</p>
        </div>
        <span className="text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-lg border"
          style={{ color, borderColor: color, backgroundColor: `${color}20` }}>
          {persona.income_level}
        </span>
      </div>
      <div>
        <p className="text-[#A855F7] text-[9px] uppercase tracking-widest font-bold mb-1">Pain Points</p>
        <div className="flex flex-wrap gap-1">
          {persona.pain_points?.slice(0, 2).map((p, i) => (
            <span key={i} className="bg-white/10 text-[#E9D5FF] text-[9px] px-2 py-0.5 rounded-md">{p}</span>
          ))}
        </div>
      </div>
      <div>
        <p className="text-[#A855F7] text-[9px] uppercase tracking-widest font-bold mb-1">Platforms</p>
        <div className="flex flex-wrap gap-1">
          {persona.preferred_platforms?.map((p, i) => (
            <span key={i} className="bg-[#A855F7]/20 text-[#DDD6FE] text-[9px] px-2 py-0.5 rounded-md border border-[#A855F7]/30">{p}</span>
          ))}
        </div>
      </div>
      <p className="text-[#E9D5FF]/60 text-[9px] leading-relaxed italic">{persona.buying_behavior}</p>
    </div>
  );
}

// ── Tooltip helper ──
function Tip({ text }: { text: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative inline-block">
      <button onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}
        className="text-[#A855F7]/60 hover:text-[#A855F7] transition-colors">
        <Info size={12} />
      </button>
      {show && (
        <div className="absolute left-5 top-0 z-50 w-52 bg-[#1a0020]/95 border border-[#A855F7]/30 rounded-xl p-3 text-[10px] text-[#E9D5FF] leading-relaxed shadow-xl">
          {text}
        </div>
      )}
    </div>
  );
}

export default function AudiencePage() {
  const router = useRouter();

  // Multi-select segments (up to 3)
  const [selectedSegments, setSelectedSegments] = useState<string[]>([]);
  const [nicheValue, setNicheValue]             = useState('');
  const [nicheCustom, setNicheCustom]           = useState('');
  const [productValue, setProductValue]         = useState('');
  const [productCustom, setProductCustom]       = useState('');
  const [geoValue, setGeoValue]                 = useState('');
  const [geoCustom, setGeoCustom]               = useState('');
  const [psychoSelected, setPsychoSelected]     = useState<string[]>([]);

  const [loading, setLoading]     = useState(false);
  const [personas, setPersonas]   = useState<Persona[] | null>(null);
  const [error, setError]         = useState<string | null>(null);

  const toggleSegment = (s: string) => {
    setSelectedSegments(prev =>
      prev.includes(s) ? prev.filter(x => x !== s) : prev.length < 3 ? [...prev, s] : prev
    );
  };
  const togglePsycho = (v: string) => {
    setPsychoSelected(prev => prev.includes(v) ? prev.filter(x => x !== v) : prev.length < 3 ? [...prev, v] : prev);
  };

  const finalNiche   = nicheValue === 'other' ? nicheCustom : nicheValue;
  const finalProduct = productValue === 'other' ? productCustom : productValue;
  const finalGeo     = geoValue === 'other' ? geoCustom : geoValue;
  const finalPsycho  = psychoSelected.join(', ');

  const handleGenerate = async () => {
    if (selectedSegments.length === 0) { setError('Select at least one target segment.'); return; }
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${BACKEND}/api/audience/personas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          industry: finalNiche || 'General',
          product_service: finalProduct || 'Products and services',
          target_description: `Target segments: ${selectedSegments.join(', ')}. Geographic focus: ${finalGeo || 'Global'}. Psychographics: ${finalPsycho || 'Not specified'}.`,
        }),
      });
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      const p = data.personas?.personas || data.personas;
      if (Array.isArray(p)) setPersonas(p);
      else throw new Error('Unexpected response format');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent flex flex-col items-center justify-center"
      style={{ fontFamily: "'Sleek Glass', sans-serif" }}>
      <div className="absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/2.jpg')" }} />
      <div className="absolute inset-0 z-10 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:50px_50px]" />

      <div className="relative z-20 w-full max-w-[1400px] flex flex-col items-center h-full py-4 scale-[0.78] origin-top">

        {/* Header */}
        <div className="text-center mb-5">
          <h1 className="text-5xl font-black text-[#F8FAFC] tracking-[0.3em] drop-shadow-2xl italic uppercase">Audience</h1>
          <p className="text-[#A855F7] text-xs tracking-[0.5em] mt-1 font-bold uppercase">Neural Targeting System // Stage 03</p>
        </div>

        {/* Back */}
        <button onClick={() => router.push('/auth/signup/brand-dna')}
          className="absolute top-2 left-10 flex items-center gap-2 text-[#F8FAFC] hover:text-[#A855F7] transition-all uppercase text-[10px] tracking-widest font-black px-4 py-2 bg-white/10 backdrop-blur-md rounded-full border border-white/20">
          <ArrowLeft size={14} /> Back
        </button>

        <div className="flex w-full gap-8">

          {/* LEFT — Smart Guided Inputs */}
          <div className="flex-1 max-w-[500px] bg-white/10 backdrop-blur-xl border-2 border-[#A855F7]/30 rounded-[2.5rem] p-7 shadow-2xl overflow-y-auto max-h-[680px]">
            <div className="flex items-center gap-4 mb-6">
              <div className="p-2 bg-[#A855F7] rounded-xl shadow-[0_0_15px_#A855F7]">
                <Target className="text-white" size={22} />
              </div>
              <h2 className="text-lg font-black text-[#F8FAFC] uppercase tracking-tighter italic">Audience_Target</h2>
            </div>

            {/* 1. Segment multi-select */}
            <div className="mb-5">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                Who is your customer? <Tip text="Choose up to 3 types of people most likely to buy from you." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedSegments.length}/3 selected</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2">
                {SEGMENTS.map(s => (
                  <button key={s} onClick={() => toggleSegment(s)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      selectedSegments.includes(s)
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : selectedSegments.length >= 3
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Industry / Niche */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                What type of business are you? <Tip text="Pick the category that best describes what you do. This tells the AI which market to focus on." />
              </label>
              <select value={nicheValue} onChange={e => setNicheValue(e.target.value)}
                className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold outline-none rounded-t-lg">
                <option value="" className="bg-[#1a0020]">— Select your business type —</option>
                {NICHE_OPTIONS.map(o => <option key={o.value} value={o.value} className="bg-[#1a0020]">{o.label}</option>)}
              </select>
              {nicheValue === 'other' && (
                <input type="text" value={nicheCustom} onChange={e => setNicheCustom(e.target.value)}
                  placeholder="Describe your business type..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/30 p-3 text-[#F8FAFC] text-[11px] outline-none mt-1 placeholder:text-white/30" />
              )}
            </div>

            {/* 3. Product / Service */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                What do you sell or offer? <Tip text="Choose the closest option. This helps the AI understand what your customers are buying." />
              </label>
              <div className="flex flex-wrap gap-2 mt-2">
                {PRODUCT_PRESETS.map(p => (
                  <button key={p} onClick={() => setProductValue(productValue === p ? '' : p)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      productValue === p
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {p}
                  </button>
                ))}
                <button onClick={() => setProductValue('other')}
                  className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                    productValue === 'other' ? 'bg-[#A855F7] border-[#A855F7] text-white' : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                  }`}>
                  Other
                </button>
              </div>
              {productValue === 'other' && (
                <input type="text" value={productCustom} onChange={e => setProductCustom(e.target.value)}
                  placeholder="Describe what you offer..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/30 p-3 text-[#F8FAFC] text-[11px] outline-none mt-2 placeholder:text-white/30" />
              )}
            </div>

            {/* 4. Geographic Zone */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                Where are your customers? <Tip text="Where are the people you want to sell to located?" />
              </label>
              <div className="flex flex-wrap gap-2 mt-2">
                {GEO_PRESETS.map(g => (
                  <button key={g} onClick={() => setGeoValue(geoValue === g ? '' : g)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      geoValue === g ? 'bg-[#A855F7] border-[#A855F7] text-white' : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {g}
                  </button>
                ))}
                <button onClick={() => setGeoValue('other')}
                  className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                    geoValue === 'other' ? 'bg-[#A855F7] border-[#A855F7] text-white' : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                  }`}>
                  Other
                </button>
              </div>
              {geoValue === 'other' && (
                <input type="text" value={geoCustom} onChange={e => setGeoCustom(e.target.value)}
                  placeholder="e.g. Jordan, North Africa..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/30 p-3 text-[#F8FAFC] text-[11px] outline-none mt-2 placeholder:text-white/30" />
              )}
            </div>

            {/* 5. Psychographic — plain language */}
            <div className="mb-2">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                What drives your customer? <Tip text="What motivates them to buy? Pick up to 3 options that best describe their mindset." />
                <span className="text-[#A855F7]/60 ml-auto">{psychoSelected.length}/3</span>
              </label>
              <div className="space-y-2 mt-2">
                {PSYCHO_PRESETS.map(p => (
                  <button key={p.value} onClick={() => togglePsycho(p.value)}
                    className={`w-full text-left px-4 py-2.5 rounded-xl text-[10px] font-bold border transition-all ${
                      psychoSelected.includes(p.value)
                        ? 'bg-[#A855F7]/30 border-[#A855F7] text-white'
                        : psychoSelected.length >= 3
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT — Preview / Results */}
          <div className="flex-1 max-w-[440px] bg-white/10 backdrop-blur-xl border-2 border-[#F8FAFC]/20 rounded-[2.5rem] p-7 flex flex-col justify-between shadow-2xl overflow-y-auto max-h-[680px]">

            {error && (
              <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-4">
                <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                <p className="text-red-300 text-xs leading-relaxed">{error}</p>
              </div>
            )}

            {personas ? (
              <div className="space-y-4 flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle size={16} className="text-green-400" />
                  <span className="text-green-400 text-xs font-black uppercase tracking-widest">3 Personas Generated</span>
                </div>
                {personas.slice(0, 3).map((p, i) => <PersonaCard key={i} persona={p} index={i} />)}
              </div>
            ) : (
              <div className="text-center flex-1 flex flex-col items-center justify-center">
                <div className="relative w-24 h-24 mx-auto mb-6">
                  <div className={`absolute inset-0 border-t-4 border-[#A855F7] rounded-full ${loading ? 'animate-spin' : ''} shadow-[0_0_20px_#A855F7]`} />
                  {loading ? <Brain className="w-full h-full p-7 text-[#A855F7]" /> : <Users className="w-full h-full p-7 text-[#A855F7]/60" />}
                </div>
                <h3 className="text-[#F8FAFC] font-black text-xl uppercase tracking-tighter italic mb-3">
                  {loading ? 'Building Personas...' : 'Neural_Preview'}
                </h3>
                <p className="text-[10px] text-[#E9D5FF] font-bold tracking-widest uppercase opacity-70">
                  {loading ? 'AI is mapping your target market...' : 'Select your audience above, then click Generate'}
                </p>
              </div>
            )}

            <div className="flex flex-col gap-3 mt-6">
              <button onClick={handleGenerate} disabled={loading || selectedSegments.length === 0}
                className="group relative w-full overflow-hidden bg-[#A855F7] p-5 rounded-xl shadow-lg transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-between">
                <div className="absolute inset-0 w-0 bg-white group-hover:w-full transition-all duration-500 ease-out z-0" />
                <span className="relative z-10 font-black uppercase text-xs tracking-[0.3em] text-white group-hover:text-[#581C87]">
                  {loading ? 'Generating...' : personas ? 'Regenerate Personas' : 'Generate Personas'}
                </span>
                <Sparkles size={18} className={`relative z-10 text-white group-hover:text-[#581C87] ${loading ? 'animate-spin' : ''}`} />
              </button>

              {personas && (
                <button onClick={() => router.push('/auth/signup/swot-workspace')}
                  className="w-full p-4 border-2 border-[#A855F7]/50 text-[#E9D5FF] font-black uppercase text-xs tracking-[0.3em] rounded-xl hover:bg-[#A855F7]/20 transition-all flex items-center justify-between">
                  <span>Next: SWOT Analysis</span>
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <p className="text-[#581C87] text-[9px] font-black uppercase tracking-[1em] opacity-60">MAA // Neural_Targeting_v4</p>
        </div>
      </div>
    </div>
  );
}
