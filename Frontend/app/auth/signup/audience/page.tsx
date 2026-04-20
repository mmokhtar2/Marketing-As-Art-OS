'use client';
import React, { useState } from 'react';
import { Target, Users, ArrowRight, ArrowLeft, Sparkles, CheckCircle, AlertCircle, Brain, Info, ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Updated options for 10/10 accuracy ──
const WHO_IS_CUSTOMER_OPTIONS = [
  'High-Net-Worth / Ultra-High-Net-Worth Individuals',
  'Tech-Savvy Early Adopters',
  'Fashion-Forward / Trend-Conscious Consumers',
  'Busy Professionals & Executives',
  'Sustainability-Conscious / Ethical Buyers',
  'E-Commerce / Online Shoppers',
  'Millennials (25–40)',
  'Gen Z (18–24)',
  'Gen X / Boomers (40+)',
  'Parents / Family Decision-Makers',
  'Small Business Owners / Entrepreneurs',
  'Mid-Market / Enterprise Decision-Makers (B2B)',
  'C-Level Executives (CEO, CTO, CMO, etc.)',
  'Mid-Level Managers / Specialists',
  'Freelancers / Solopreneurs',
  'Students / Young Professionals',
  'Health & Wellness Enthusiasts',
  'Luxury / Premium Seekers',
  'Value-Driven / Budget-Conscious Buyers',
  'Culturally Specific Segments (e.g., GCC Residents)'
];

const BUSINESS_TYPE_OPTIONS = [
  { label: 'Deep Tech / AI-Powered Platform', value: 'Deep Tech / AI-Powered Platform' },
  { label: 'Luxury Fashion & Apparel', value: 'Luxury Fashion & Apparel' },
  { label: 'Sustainable / Ethical Fashion Brand', value: 'Sustainable / Ethical Fashion Brand' },
  { label: 'Made-to-Measure / Custom Manufacturing', value: 'Made-to-Measure / Custom Manufacturing' },
  { label: 'B2B SaaS or Technology Provider', value: 'B2B SaaS or Technology Provider' },
  { label: 'E-Commerce / Direct-to-Consumer Brand', value: 'E-Commerce / Direct-to-Consumer Brand' },
  { label: 'On-Demand Manufacturing / Supply Chain Tech', value: 'On-Demand Manufacturing / Supply Chain Tech' },
  { label: 'Privacy-First / Data-Secure Solution', value: 'Privacy-First / Data-Secure Solution' },
  { label: 'Hardware + Software Integrated Product', value: 'Hardware + Software Integrated Product' },
  { label: 'Professional Services / Consulting', value: 'Professional Services / Consulting' },
  { label: 'Consumer Electronics / Wearables', value: 'Consumer Electronics / Wearables' },
  { label: 'Health & Wellness / Beauty Tech', value: 'Health & Wellness / Beauty Tech' },
  { label: 'Enterprise Software for Brands & Factories', value: 'Enterprise Software for Brands & Factories' },
  { label: 'Marketplace / Platform Connecting Brands & Consumers', value: 'Marketplace / Platform Connecting Brands & Consumers' },
  { label: 'Other — I\'ll describe it', value: 'other' }
];

const WHAT_SELL_OPTIONS = [
  'Physical Custom Clothing / Made-to-Measure Apparel',
  'AI Body Scanning & Fit Technology',
  'On-Demand Manufacturing Solutions (B2B)',
  'Privacy-First Biometric / 3D Scanning Tools',
  'Sustainable Zero-Waste Fashion Products',
  'Digital API / Integration for Factories',
  'Smartphone App for Consumer Scanning',
  'Premium Personalized Luxury Goods',
  'Hardware Scanners + Software Platform',
  'Subscription Model for Brands',
  'Ethical / Inclusive Fashion Solutions',
  'End-to-End Scan-to-Sewn Production System',
  'Other — I\'ll describe it'
];

const WHERE_CUSTOMERS_OPTIONS = [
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
  'Premium Fashion Capitals (Paris, Milan, New York, Dubai)',
  'Other — I\'ll describe it'
];

const WHAT_DRIVES_OPTIONS = [
  { label: 'Desire for Status & Impressive Appearance', value: 'Desire for Status & Impressive Appearance' },
  { label: 'Demand for Superior Quality & Perfect Fit', value: 'Demand for Superior Quality & Perfect Fit' },
  { label: 'Passion for Sustainability & Zero-Waste / Ethical Brands', value: 'Passion for Sustainability & Zero-Waste / Ethical Brands' },
  { label: 'Value for Time-Saving & Convenience Solutions', value: 'Value for Time-Saving & Convenience Solutions' },
  { label: 'Interest in Cutting-Edge Technology & Innovation', value: 'Interest in Cutting-Edge Technology & Innovation' },
  { label: 'Preference for Privacy-Protected & Secure Experiences', value: 'Preference for Privacy-Protected & Secure Experiences' },
  { label: 'Appreciation for Personalization & Individuality', value: 'Appreciation for Personalization & Individuality' },
  { label: 'Seeking Exclusivity & Bespoke / Luxury Experiences', value: 'Seeking Exclusivity & Bespoke / Luxury Experiences' },
  { label: 'Focus on Inclusivity Across Body Types & Cultures', value: 'Focus on Inclusivity Across Body Types & Cultures' },
  { label: 'Driven by ROI / Efficiency (for B2B buyers)', value: 'Driven by ROI / Efficiency (for B2B buyers)' },
  { label: 'Motivated by Body Positivity & Confidence', value: 'Motivated by Body Positivity & Confidence' },
  { label: 'Early Adopter of New Tech Tools', value: 'Early Adopter of New Tech Tools' },
  { label: 'Busy Lifestyle Seeking Hassle-Free Solutions', value: 'Busy Lifestyle Seeking Hassle-Free Solutions' },
  { label: 'Values Authenticity & Transparency', value: 'Values Authenticity & Transparency' }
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

  const [selectedWho, setSelectedWho]           = useState<string[]>([]);
  const [nicheValue, setNicheValue]             = useState('');
  const [nicheCustom, setNicheCustom]           = useState('');
  const [productValue, setProductValue]         = useState('');
  const [productCustom, setProductCustom]       = useState('');
  const [geoValue, setGeoValue]                 = useState('');
  const [geoCustom, setGeoCustom]               = useState('');
  const [selectedDrives, setSelectedDrives]     = useState<string[]>([]);

  const [loading, setLoading]     = useState(false);
  const [personas, setPersonas]   = useState<Persona[] | null>(null);
  const [error, setError]         = useState<string | null>(null);

  const toggleWho = (s: string) => {
    setSelectedWho(prev =>
      prev.includes(s) ? prev.filter(x => x !== s) : prev.length < 5 ? [...prev, s] : prev
    );
  };

  const toggleDrive = (v: string) => {
    setSelectedDrives(prev =>
      prev.includes(v) ? prev.filter(x => x !== v) : prev.length < 5 ? [...prev, v] : prev
    );
  };

  const finalNiche   = nicheValue === 'other' ? nicheCustom : nicheValue;
  const finalProduct = productValue === 'other' ? productCustom : productValue;
  const finalGeo     = geoValue === 'other' ? geoCustom : geoValue;
  const finalDrives  = selectedDrives.join(', ');

  const handleGenerate = async () => {
    if (selectedWho.length === 0) { setError('Select at least one target segment.'); return; }
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${BACKEND}/api/audience/personas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          industry: finalNiche || 'General',
          product_service: finalProduct || 'Products and services',
          target_description: `Target segments: ${selectedWho.join(', ')}. Geographic focus: ${finalGeo || 'Global'}. Psychographics: ${finalDrives || 'Not specified'}.`,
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

            {/* 1. Who is your customer? */}
            <div className="mb-5">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                Who is your customer? <Tip text="Choose up to 5 types of people most likely to buy from you." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedWho.length}/5 selected</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2">
                {WHO_IS_CUSTOMER_OPTIONS.map(s => (
                  <button key={s} onClick={() => toggleWho(s)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      selectedWho.includes(s)
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : selectedWho.length >= 5
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. What type of business are you? */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                What type of business are you? <Tip text="Pick the category that best describes what you do. This tells the AI which market to focus on." />
              </label>
              <select value={nicheValue} onChange={e => setNicheValue(e.target.value)}
                className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold outline-none rounded-t-lg">
                <option value="" className="bg-[#1a0020]">— Select your business type —</option>
                {BUSINESS_TYPE_OPTIONS.map(o => <option key={o.value} value={o.value} className="bg-[#1a0020]">{o.label}</option>)}
              </select>
              {nicheValue === 'other' && (
                <input type="text" value={nicheCustom} onChange={e => setNicheCustom(e.target.value)}
                  placeholder="Describe your business type..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/30 p-3 text-[#F8FAFC] text-[11px] outline-none mt-1 placeholder:text-white/30" />
              )}
            </div>

            {/* 3. What do you sell or offer? */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                What do you sell or offer? <Tip text="Choose the closest option. This helps the AI understand what your customers are buying." />
              </label>
              <div className="flex flex-wrap gap-2 mt-2">
                {WHAT_SELL_OPTIONS.map(p => (
                  <button key={p} onClick={() => setProductValue(productValue === p ? '' : p)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      productValue === p
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {p}
                  </button>
                ))}
              </div>
              {productValue === 'Other — I\'ll describe it' && (
                <input type="text" value={productCustom} onChange={e => setProductCustom(e.target.value)}
                  placeholder="Describe what you offer..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/30 p-3 text-[#F8FAFC] text-[11px] outline-none mt-2 placeholder:text-white/30" />
              )}
            </div>

            {/* 4. Where are your customers? */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                Where are your customers? <Tip text="Where are the people you want to sell to located?" />
              </label>
              <div className="flex flex-wrap gap-2 mt-2">
                {WHERE_CUSTOMERS_OPTIONS.map(g => (
                  <button key={g} onClick={() => setGeoValue(geoValue === g ? '' : g)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      geoValue === g ? 'bg-[#A855F7] border-[#A855F7] text-white' : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {g}
                  </button>
                ))}
              </div>
              {geoValue === 'Other — I\'ll describe it' && (
                <input type="text" value={geoCustom} onChange={e => setGeoCustom(e.target.value)}
                  placeholder="e.g. Jordan, North Africa..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/30 p-3 text-[#F8FAFC] text-[11px] outline-none mt-2 placeholder:text-white/30" />
              )}
            </div>

            {/* 5. What drives your customer? */}
            <div className="mb-2">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                What drives your customer? <Tip text="What motivates them to buy? Pick up to 5 options that best describe their mindset." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedDrives.length}/5</span>
              </label>
              <div className="space-y-2 mt-2">
                {WHAT_DRIVES_OPTIONS.map(p => (
                  <button key={p.value} onClick={() => toggleDrive(p.value)}
                    className={`w-full text-left px-4 py-2.5 rounded-xl text-[10px] font-bold border transition-all ${
                      selectedDrives.includes(p.value)
                        ? 'bg-[#A855F7]/30 border-[#A855F7] text-white'
                        : selectedDrives.length >= 5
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
              <button onClick={handleGenerate} disabled={loading || selectedWho.length === 0}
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