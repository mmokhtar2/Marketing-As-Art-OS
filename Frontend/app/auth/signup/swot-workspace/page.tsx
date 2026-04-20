'use client';
import React, { useState } from 'react';
import { ShieldAlert, Zap, Target, AlertTriangle, Plus, Sparkles, ArrowRight, CheckCircle, AlertCircle, X } from 'lucide-react';
import { useRouter } from 'next/navigation';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

const CATEGORIES = [
  { id: 'S', title: 'Strengths',     icon: ShieldAlert,   color: 'text-emerald-400', border: 'border-emerald-500/30', bg: 'bg-emerald-500/10' },
  { id: 'W', title: 'Weaknesses',    icon: AlertTriangle,  color: 'text-amber-400',   border: 'border-amber-500/30',   bg: 'bg-amber-500/10' },
  { id: 'O', title: 'Opportunities', icon: Zap,            color: 'text-sky-400',     border: 'border-sky-500/30',     bg: 'bg-sky-500/10' },
  { id: 'T', title: 'Threats',       icon: Target,         color: 'text-red-400',     border: 'border-red-500/30',     bg: 'bg-red-500/10' }
];

type SwotData = {
  competitive_landscape?: string;
  competitors?: { name: string; strengths: string[]; weaknesses: string[]; threat_level: string; key_differentiator: string }[];
  opportunities?: string[];
  threats?: string[];
  recommended_positioning?: string;
  counter_strategy?: string;
};

export default function SWOTWorkspace() {
  const router = useRouter();

  const [brandName, setBrandName]   = useState('');
  const [industry, setIndustry]     = useState('');
  const [competitors, setCompetitors] = useState<string[]>(['', '']);
  const [loading, setLoading]       = useState(false);
  const [swotData, setSwotData]     = useState<SwotData | null>(null);
  const [error, setError]           = useState<string | null>(null);

  const addCompetitor = () => setCompetitors(prev => [...prev, '']);
  const removeCompetitor = (i: number) => setCompetitors(prev => prev.filter((_, idx) => idx !== i));
  const updateCompetitor = (i: number, val: string) => setCompetitors(prev => prev.map((c, idx) => idx === i ? val : c));

  const handleAnalyze = async () => {
    const filledCompetitors = competitors.filter(c => c.trim());
    if (filledCompetitors.length === 0) {
      setError('Add at least one competitor to analyze.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BACKEND}/api/competitor/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competitors: filledCompetitors,
          brand_name: brandName || 'My Brand',
          industry: industry || 'Marketing',
        }),
      });
      if (!res.ok) throw new Error(`Server error ${res.status}`);
      const data = await res.json();
      setSwotData(data.analysis || data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  };

  // Map AI response into the 4 SWOT buckets
  const swotBuckets: Record<string, string[]> = {
    S: swotData?.competitors?.flatMap(c => c.strengths?.slice(0, 2) || []) || [],
    W: swotData?.competitors?.flatMap(c => c.weaknesses?.slice(0, 2) || []) || [],
    O: swotData?.opportunities || [],
    T: swotData?.threats || [],
  };

  return (
    <div className="fixed inset-0 h-screen w-full bg-transparent overflow-hidden"
      style={{ fontFamily: "'Violet-Void', sans-serif" }}>

      {/* Background */}
      <div className="absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/swot.jpg')" }} />
      <div className="absolute inset-0 z-0 bg-black/40" />

      <div className="relative z-10 w-full h-full flex flex-col items-center justify-center px-8 py-6"
        style={{ transform: 'scale(0.85)', transformOrigin: 'center center', width: '117.6%', height: '117.6%', marginLeft: '-8.8%', marginTop: '-8.8%' }}>

        <div className="w-full max-w-[1300px] h-full flex flex-col gap-5">

          {/* Header */}
          <div className="flex justify-between items-end border-b border-white/10 pb-4">
            <div>
              <h2 className="text-3xl font-black text-white tracking-tighter uppercase italic">SWOT_STRATEGY_WAR_ROOM</h2>
              <p className="text-emerald-400 text-[10px] font-mono tracking-[0.3em] uppercase mt-1">Engine: DeepSeek-V3.2 // Competitive Intelligence</p>
            </div>
            {swotData && (
              <div className="flex items-center gap-2">
                <CheckCircle size={14} className="text-green-400" />
                <span className="text-green-400 text-[10px] font-bold uppercase tracking-widest">Analysis Complete</span>
              </div>
            )}
          </div>

          {/* Input row */}
          <div className="flex gap-4 items-end">
            <div className="flex-1">
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Your Brand</label>
              <input type="text" value={brandName} onChange={e => setBrandName(e.target.value)}
                placeholder="Your brand name..."
                className="w-full bg-white/5 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20" />
            </div>
            <div className="flex-1">
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Industry</label>
              <input type="text" value={industry} onChange={e => setIndustry(e.target.value)}
                placeholder="e.g. Marketing, SaaS, Fashion..."
                className="w-full bg-white/5 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20" />
            </div>
            <div className="flex-[2]">
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Competitors</label>
              <div className="flex gap-2 flex-wrap">
                {competitors.map((c, i) => (
                  <div key={i} className="flex items-center gap-1">
                    <input type="text" value={c} onChange={e => updateCompetitor(i, e.target.value)}
                      placeholder={`Competitor ${i + 1}`}
                      className="w-32 bg-white/5 border border-white/20 rounded-xl px-3 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20" />
                    {competitors.length > 1 && (
                      <button onClick={() => removeCompetitor(i)} className="text-white/30 hover:text-red-400 transition-colors">
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
                <button onClick={addCompetitor}
                  className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 text-white/50 hover:text-white text-xs transition-colors">
                  <Plus size={12} /> Add
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
              <AlertCircle size={14} className="text-red-400 shrink-0" />
              <p className="text-red-300 text-xs">{error}</p>
            </div>
          )}

          {/* SWOT Grid */}
          <div className="grid grid-cols-2 gap-4 flex-1">
            {CATEGORIES.map((cat) => (
              <div key={cat.id}
                className={`p-6 border-t-2 ${cat.border} ${cat.bg} backdrop-blur-md rounded-2xl flex flex-col bg-white/[0.03]`}>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <cat.icon size={20} className={cat.color} />
                    <h3 className={`text-lg font-black uppercase tracking-widest ${cat.color}`}>{cat.title}</h3>
                  </div>
                  <span className={`text-[9px] font-mono ${cat.color} opacity-60`}>
                    {swotBuckets[cat.id].length} signals
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {swotBuckets[cat.id].length > 0 ? (
                    <ul className="space-y-2">
                      {swotBuckets[cat.id].map((item, i) => (
                        <li key={i} className="flex items-start gap-2 text-[10px] text-slate-300 font-medium">
                          <span className={`${cat.color} mt-0.5 shrink-0`}>›</span>
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex items-center justify-center h-full">
                      <p className="italic text-[10px] text-slate-500 uppercase font-bold tracking-tighter">
                        {loading ? 'Analyzing...' : 'Awaiting Neural Data Scrape...'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Strategy summary */}
          {swotData?.recommended_positioning && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-5 py-3">
              <p className="text-emerald-400 text-[9px] uppercase tracking-widest font-bold mb-1">AI Recommended Positioning</p>
              <p className="text-white text-xs leading-relaxed">{swotData.recommended_positioning}</p>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-4">
            <button onClick={handleAnalyze} disabled={loading}
              className="flex-1 py-4 bg-emerald-500 text-black font-black uppercase tracking-[0.4em] text-xs shadow-[0_0_30px_rgba(16,185,129,0.2)] hover:bg-emerald-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-3">
              {loading ? <><Sparkles size={16} className="animate-spin" /> Analyzing Competitors...</> : 'Run Intelligence Analysis'}
            </button>
            {swotData && (
              <button onClick={() => router.push('/auth/signup/ecosystem-connect')}
                className="px-8 py-4 bg-white/10 border border-white/20 text-white font-black uppercase tracking-[0.3em] text-xs rounded-xl hover:bg-white/20 transition-colors flex items-center gap-3">
                Next <ArrowRight size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
