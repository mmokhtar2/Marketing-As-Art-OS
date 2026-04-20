'use client';
import React, { useState } from 'react';
import { Target, Users, ArrowRight, ArrowLeft, Sparkles, CheckCircle, AlertCircle, Brain } from 'lucide-react';
import { useRouter } from 'next/navigation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

const SEGMENT_OPTIONS = [
  'High-Net-Worth Individuals', 'Tech-Forward Enterprise', 'Small Business Owners',
  'E-Commerce Shoppers', 'Gen-Z Consumers', 'Millennial Professionals',
  'C-Suite Executives', 'Creative Freelancers', 'Health-Conscious Consumers'
];

type Persona = {
  name: string;
  age_range: string;
  occupation: string;
  income_level: string;
  pain_points: string[];
  goals: string[];
  preferred_platforms: string[];
  buying_behavior: string;
  content_preferences: string;
};

function PersonaCard({ persona, index }: { persona: Persona; index: number }) {
  const colors = ['#A855F7', '#7C3AED', '#6D28D9'];
  const color = colors[index % colors.length];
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

export default function AudiencePage() {
  const router = useRouter();

  const [segment, setSegment]           = useState(SEGMENT_OPTIONS[0]);
  const [geoZone, setGeoZone]           = useState('');
  const [psychographic, setPsychographic] = useState('');
  const [industry, setIndustry]         = useState('');
  const [productService, setProductService] = useState('');

  const [loading, setLoading]   = useState(false);
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [error, setError]       = useState<string | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BACKEND}/api/audience/personas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          industry: industry || segment,
          product_service: productService || 'AI Marketing Platform',
          target_description: `${segment}. Geographic focus: ${geoZone || 'Global'}. Psychographics: ${psychographic || 'Not specified'}.`,
        }),
      });
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      const p = data.personas?.personas || data.personas;
      if (Array.isArray(p)) setPersonas(p);
      else throw new Error('Unexpected response format');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent flex flex-col items-center justify-center"
      style={{ fontFamily: "'Sleek Glass', sans-serif" }}
    >
      {/* Background */}
      <div className="absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/2.jpg')" }} />

      {/* Grid overlay */}
      <div className="absolute inset-0 z-10 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:50px_50px]" />

      <div className="relative z-20 w-full max-w-[1400px] flex flex-col items-center justify-center h-full py-6 scale-90 md:scale-[0.80] lg:scale-90">

        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-5xl font-black text-[#F8FAFC] tracking-[0.3em] drop-shadow-2xl italic uppercase">Audience</h1>
          <p className="text-[#A855F7] text-xs tracking-[0.5em] mt-2 font-bold uppercase">
            Neural Targeting System // Stage 03
          </p>
        </div>

        {/* Back button */}
        <button onClick={() => router.push('/auth/signup/brand-dna')}
          className="absolute top-0 left-10 flex items-center gap-3 text-[#F8FAFC] hover:text-[#A855F7] transition-all uppercase text-[10px] tracking-widest font-black group px-4 py-2 bg-white/10 backdrop-blur-md rounded-full border border-white/20">
          <ArrowLeft size={14} /> Back
        </button>

        <div className="flex flex-col md:flex-row justify-between items-stretch w-full gap-8 md:gap-[8vw]">

          {/* LEFT — Inputs */}
          <div className="flex-1 max-w-[440px] bg-white/10 backdrop-blur-xl border-2 border-[#A855F7]/30 rounded-[2.5rem] p-8 shadow-2xl">
            <div className="flex items-center gap-4 mb-6">
              <div className="p-2 bg-[#A855F7] rounded-xl shadow-[0_0_15px_#A855F7]">
                <Target className="text-white" size={24} />
              </div>
              <h2 className="text-xl font-black text-[#F8FAFC] uppercase tracking-tighter italic">Audience_Target</h2>
            </div>

            <div className="space-y-5">
              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Primary_Segment</label>
                <select value={segment} onChange={e => setSegment(e.target.value)}
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase outline-none rounded-t-lg">
                  {SEGMENT_OPTIONS.map(o => <option key={o} className="bg-[#1a0020]">{o}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Industry / Niche</label>
                <input type="text" value={industry} onChange={e => setIndustry(e.target.value)}
                  placeholder="e.g. Luxury Fashion, B2B SaaS..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase placeholder:text-[#F8FAFC]/30 outline-none rounded-t-lg" />
              </div>
              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Product / Service</label>
                <input type="text" value={productService} onChange={e => setProductService(e.target.value)}
                  placeholder="What you offer..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase placeholder:text-[#F8FAFC]/30 outline-none rounded-t-lg" />
              </div>
              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Geographic_Zone</label>
                <input type="text" value={geoZone} onChange={e => setGeoZone(e.target.value)}
                  placeholder="DUBAI, UAE // GLOBAL"
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase placeholder:text-[#F8FAFC]/30 outline-none rounded-t-lg" />
              </div>
              <div>
                <label className="text-[9px] text-[#E9D5FF] font-black uppercase mb-2 block tracking-[0.2em]">Psychographic_Nodes</label>
                <textarea rows={2} value={psychographic} onChange={e => setPsychographic(e.target.value)}
                  placeholder="Aspirational, tech-savvy, ROI-driven..."
                  className="w-full bg-white/10 border-b-2 border-[#A855F7]/50 p-3 text-[#F8FAFC] text-[11px] font-bold uppercase placeholder:text-[#F8FAFC]/30 outline-none resize-none rounded-t-lg" />
              </div>
            </div>
          </div>

          {/* RIGHT — Preview / Results */}
          <div className="flex-1 max-w-[440px] bg-white/10 backdrop-blur-xl border-2 border-[#F8FAFC]/20 rounded-[2.5rem] p-8 flex flex-col justify-between shadow-2xl overflow-y-auto max-h-[520px]">

            {error && (
              <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-4">
                <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                <p className="text-red-300 text-xs leading-relaxed">{error}</p>
              </div>
            )}

            {personas ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle size={16} className="text-green-400" />
                  <span className="text-green-400 text-xs font-black uppercase tracking-widest">3 Personas Generated</span>
                </div>
                {personas.slice(0, 3).map((p, i) => <PersonaCard key={i} persona={p} index={i} />)}
              </div>
            ) : (
              <div className="text-center mt-4 flex-1 flex flex-col items-center justify-center">
                <div className="relative w-24 h-24 mx-auto mb-6">
                  <div className={`absolute inset-0 border-t-4 border-[#A855F7] rounded-full ${loading ? 'animate-spin' : ''} shadow-[0_0_20px_#A855F7]`} />
                  {loading
                    ? <Brain className="w-full h-full p-7 text-[#A855F7]" />
                    : <Users className="w-full h-full p-7 text-[#A855F7]/60" />
                  }
                </div>
                <h3 className="text-[#F8FAFC] font-black text-xl uppercase tracking-tighter italic mb-3">
                  {loading ? 'Building Personas...' : 'Neural_Preview'}
                </h3>
                <p className="text-[10px] text-[#E9D5FF] font-bold tracking-widest uppercase opacity-70">
                  {loading ? 'AI is analyzing your target market...' : 'Fill inputs and click Generate Personas'}
                </p>
              </div>
            )}

            <div className="flex flex-col gap-3 mt-6">
              <button onClick={handleGenerate} disabled={loading}
                className="group relative w-full overflow-hidden bg-[#A855F7] p-5 rounded-xl shadow-lg transition-all active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-between">
                <div className="absolute inset-0 w-0 bg-white group-hover:w-full transition-all duration-500 ease-out z-0" />
                <span className="relative z-10 font-black uppercase text-xs tracking-[0.3em] text-white group-hover:text-[#581C87]">
                  {loading ? 'Generating...' : personas ? 'Regenerate' : 'Generate Personas'}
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

        <div className="mt-8">
          <p className="text-[#581C87] text-[9px] font-black uppercase tracking-[1em] opacity-60">MAA // Neural_Targeting_v3</p>
        </div>
      </div>
    </div>
  );
}
