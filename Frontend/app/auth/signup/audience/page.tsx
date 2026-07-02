'use client';
import React, { useState } from 'react';
import { Target, Users, ArrowRight, ArrowLeft, Sparkles, CheckCircle, AlertCircle, Brain, Info } from 'lucide-react';
import { useRouter } from 'next/navigation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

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
  'Premium Fashion Capitals (Paris, Milan, New York, Dubai)',
];

const DRIVER_OPTIONS = [
  'Desire for Status & Impressive Appearance',
  'Demand for Superior Quality & Perfect Fit',
  'Passion for Sustainability & Zero-Waste / Ethical Brands',
  'Value for Time-Saving & Convenience Solutions',
  'Interest in Cutting-Edge Technology & Innovation',
  'Preference for Privacy-Protected & Secure Experiences',
  'Appreciation for Personalization & Individuality',
  'Seeking Exclusivity & Bespoke / Luxury Experiences',
  'Focus on Inclusivity Across Body Types & Cultures',
  'Driven by ROI / Efficiency (for B2B buyers)',
  'Motivated by Body Positivity & Confidence',
  'Early Adopter of New Tech Tools',
  'Busy Lifestyle Seeking Hassle-Free Solutions',
  'Values Authenticity & Transparency',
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
          <p className="text-[#F8FAFC] font-black text-sm uppercase tracking-wider">Audience Type</p>
          <p className="text-[#E9D5FF] text-[10px] font-mono mt-0.5">{persona.name}</p>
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
      prev.includes(val) ? prev.filter(v => v !== val) : prev.length < 3 ? [...prev, val] : prev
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
      const res = await fetch(`${BACKEND}/api/audience/personas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          industry: selectedBusinessTypes.join(', ') || 'General',
          product_service: selectedOffers.join(', ') || 'Products and services',
          target_description: `Customer: ${selectedCustomers.join(', ')}. Geographic: ${selectedGeos.join(', ')}. Driver: ${selectedDrivers.join(', ')}. Pain points: ${painPoints || 'N/A'}. Goals: ${goals || 'N/A'}. Channels: ${channels || 'N/A'}. Buying behavior: ${buyingBehavior || 'N/A'}. Technographics: ${technographics || 'N/A'}.`,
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

        <div className="flex w-full justify-between gap-8">

          {/* LEFT — Input Card */}
          <div className="w-[500px] bg-white/10 backdrop-blur-xl border-2 border-[#A855F7]/30 rounded-[2.5rem] p-7 shadow-2xl overflow-y-auto max-h-[680px]">
            <div className="flex items-center gap-4 mb-6">
              <div className="p-2 bg-[#A855F7] rounded-xl shadow-[0_0_15px_#A855F7]">
                <Target className="text-white" size={22} />
              </div>
              <h2 className="text-lg font-black text-[#F8FAFC] uppercase tracking-tighter italic">Audience_Target</h2>
            </div>

            {/* 1. Who Is Your Customer? (max 5) */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                1. Who Is Your Customer?
                <Tip text="Choose up to 5." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedCustomers.length}/5</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2 max-h-[140px] overflow-y-auto pr-1">
                {CUSTOMER_OPTIONS.map(opt => (
                  <button key={opt} onClick={() => toggleCustomer(opt)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      selectedCustomers.includes(opt)
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : selectedCustomers.length >= 5
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Business Type (max 3) */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                2. What Type of Business Are You?
                <Tip text="Choose up to 3." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedBusinessTypes.length}/3</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2 max-h-[140px] overflow-y-auto pr-1">
                {BUSINESS_TYPE_OPTIONS.map(opt => (
                  <button key={opt} onClick={() => toggleBusinessType(opt)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      selectedBusinessTypes.includes(opt)
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : selectedBusinessTypes.length >= 3
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Offer (max 3) */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                3. What Do You Sell or Offer?
                <Tip text="Choose up to 3." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedOffers.length}/3</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2 max-h-[140px] overflow-y-auto pr-1">
                {OFFER_OPTIONS.map(opt => (
                  <button key={opt} onClick={() => toggleOffer(opt)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      selectedOffers.includes(opt)
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : selectedOffers.length >= 3
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Geography (max 3) */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                4. Where Are Your Customers?
                <Tip text="Choose up to 3." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedGeos.length}/3</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2 max-h-[140px] overflow-y-auto pr-1">
                {GEO_OPTIONS.map(opt => (
                  <button key={opt} onClick={() => toggleGeo(opt)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      selectedGeos.includes(opt)
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : selectedGeos.length >= 3
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* 5. Drivers (max 5) */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                5. What Drives Your Customer?
                <Tip text="Most important. Choose up to 5." />
                <span className="text-[#A855F7]/60 ml-auto">{selectedDrivers.length}/5</span>
              </label>
              <div className="flex flex-wrap gap-2 mt-2 max-h-[140px] overflow-y-auto pr-1">
                {DRIVER_OPTIONS.map(opt => (
                  <button key={opt} onClick={() => toggleDriver(opt)}
                    className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wide border transition-all ${
                      selectedDrivers.includes(opt)
                        ? 'bg-[#A855F7] border-[#A855F7] text-white'
                        : selectedDrivers.length >= 5
                          ? 'bg-white/5 border-white/10 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 border-white/20 text-[#E9D5FF] hover:border-[#A855F7]/50'
                    }`}>
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* 6‑10: Dropdowns */}
            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                6. Main Pain Points / Challenges
                <Tip text="Select the most pressing issue." />
              </label>
              <select value={painPoints} onChange={e => setPainPoints(e.target.value)}
                className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold outline-none rounded-t-lg">
                <option value="" className="bg-[#1a0020]">— Select —</option>
                {PAIN_POINTS_OPTIONS.map(opt => <option key={opt} value={opt} className="bg-[#1a0020]">{opt}</option>)}
              </select>
            </div>

            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                7. Goals & Desired Outcomes
                <Tip text="What does success look like?" />
              </label>
              <select value={goals} onChange={e => setGoals(e.target.value)}
                className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold outline-none rounded-t-lg">
                <option value="" className="bg-[#1a0020]">— Select —</option>
                {GOALS_OPTIONS.map(opt => <option key={opt} value={opt} className="bg-[#1a0020]">{opt}</option>)}
              </select>
            </div>

            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                8. Preferred Channels & Sources
                <Tip text="Where do they consume information?" />
              </label>
              <select value={channels} onChange={e => setChannels(e.target.value)}
                className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold outline-none rounded-t-lg">
                <option value="" className="bg-[#1a0020]">— Select —</option>
                {CHANNELS_OPTIONS.map(opt => <option key={opt} value={opt} className="bg-[#1a0020]">{opt}</option>)}
              </select>
            </div>

            <div className="mb-4">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                9. Buying Behavior / Stage
                <Tip text="How do they make purchase decisions?" />
              </label>
              <select value={buyingBehavior} onChange={e => setBuyingBehavior(e.target.value)}
                className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold outline-none rounded-t-lg">
                <option value="" className="bg-[#1a0020]">— Select —</option>
                {BUYING_BEHAVIOR_OPTIONS.map(opt => <option key={opt} value={opt} className="bg-[#1a0020]">{opt}</option>)}
              </select>
            </div>

            <div className="mb-2">
              <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-1 flex items-center gap-2 tracking-[0.2em]">
                10. Technographics (Tech Usage)
                <Tip text="What technology do they use or prefer?" />
              </label>
              <select value={technographics} onChange={e => setTechnographics(e.target.value)}
                className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold outline-none rounded-t-lg">
                <option value="" className="bg-[#1a0020]">— Select —</option>
                {TECHNOGRAPHICS_OPTIONS.map(opt => <option key={opt} value={opt} className="bg-[#1a0020]">{opt}</option>)}
              </select>
            </div>
          </div>

          {/* RIGHT — Outcome Card */}
          <div className="w-[440px] bg-white/10 backdrop-blur-xl border-2 border-[#F8FAFC]/20 rounded-[2.5rem] p-7 flex flex-col justify-between shadow-2xl overflow-y-auto max-h-[680px]">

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
                  <span className="text-green-400 text-xs font-black uppercase tracking-widest">3 Audience Types Generated</span>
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
              <button onClick={handleGenerate} disabled={loading}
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