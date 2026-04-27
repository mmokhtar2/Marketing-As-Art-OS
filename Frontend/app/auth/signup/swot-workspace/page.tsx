'use client';
import React, { useState } from 'react';
import { ShieldAlert, Zap, Target, AlertTriangle, Plus, Sparkles, ArrowRight, CheckCircle, AlertCircle, X, Menu } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

const CATEGORIES = [
  { id: 'S', title: 'Strengths',     icon: ShieldAlert,   color: '#10B981', textColor: 'text-emerald-400',
    bg: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Strengths.jpg' },
  { id: 'W', title: 'Weaknesses',    icon: AlertTriangle, color: '#F59E0B', textColor: 'text-amber-400',
    bg: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/weaknesses%20.jpg' },
  { id: 'O', title: 'Opportunities', icon: Zap,           color: '#38BDF8', textColor: 'text-sky-400',
    bg: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/opportunities%20.jpg' },
  { id: 'T', title: 'Threats',       icon: Target,        color: '#F87171', textColor: 'text-red-400',
    bg: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/threats%20.jpg' },
];

type SwotData = {
  competitors?: { name: string; strengths: string[]; weaknesses: string[] }[];
  opportunities?: string[];
  threats?: string[];
  recommended_positioning?: string;
};

export default function SWOTWorkspace() {
  const router = useRouter();
  const [brandName, setBrandName]   = useState('');
  const [industry, setIndustry]     = useState('');
  const [competitors, setCompetitors] = useState<string[]>(['', '']);
  const [loading, setLoading]       = useState(false);
  const [swotData, setSwotData]     = useState<SwotData | null>(null);
  const [error, setError]           = useState<string | null>(null);
  const [progress, setProgress]     = useState('');

  const addCompetitor = () => competitors.length < 5 && setCompetitors(prev => [...prev, '']);
  const removeCompetitor = (i: number) => setCompetitors(prev => prev.filter((_,idx) => idx !== i));
  const updateCompetitor = (i: number, v: string) => setCompetitors(prev => prev.map((c,idx) => idx === i ? v : c));

  const handleAnalyze = async () => {
    const filled = competitors.filter(c => c.trim());
    if (!filled.length) { setError('Add at least one competitor name.'); return; }

    setLoading(true); setError(null); setSwotData(null);
    setProgress('Initializing analysis...');

    // Set a 60s timeout — prevents infinite hang
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      setError('Analysis timed out. Try with fewer competitors (1-2 for speed).');
      setLoading(false);
      setProgress('');
    }, 60000);

    try {
      setProgress(`Analyzing ${filled.length} competitor${filled.length > 1 ? 's' : ''} with DeepSeek-V3...`);

      const res = await fetch(`${BACKEND}/api/competitor/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          // Limit to 3 competitors max for speed
          competitors: filled.slice(0, 3),
          brand_name: brandName || 'My Brand',
          industry: industry || 'Marketing',
        }),
      });

      clearTimeout(timeout);

      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.detail || `Server error ${res.status}`);
      }

      setProgress('Processing results...');
      const data = await res.json();
      setSwotData(data.analysis || data);
      setProgress('');
    } catch (err: unknown) {
      clearTimeout(timeout);
      if ((err as Error).name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Analysis failed');
      setProgress('');
    } finally {
      setLoading(false);
    }
  };

  const swotBuckets: Record<string, string[]> = {
    S: swotData?.competitors?.flatMap(c => c.strengths?.slice(0,3) || []) || [],
    W: swotData?.competitors?.flatMap(c => c.weaknesses?.slice(0,3) || []) || [],
    O: swotData?.opportunities || [],
    T: swotData?.threats || [],
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Violet-Void', sans-serif" }}>
      {/* ✅ BG + Logo outside transform */}
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/swot.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/50" />

      <div className="fixed top-5 left-6 z-50 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden border border-white/30">
          <Image src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
            alt="MAA" width={40} height={40} className="object-cover" />
        </div>
        <div>
          <p className="text-sm font-black uppercase tracking-wider text-white">Marketing As Art</p>
          <p className="text-[8px] font-mono text-white/50">SWOT Intelligence — DeepSeek-V3.2</p>
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.82)', transformOrigin: 'top left', width: 'calc(100% / 0.82)', minHeight: 'calc(100vh / 0.82)' }}>
        <div className="relative z-10 flex flex-col min-h-screen px-10 pt-24 pb-8 gap-5">

          {/* Input row */}
          <div className="flex gap-3 items-end flex-wrap bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-5">
            <div>
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Your Brand</label>
              <input type="text" value={brandName} onChange={e => setBrandName(e.target.value)}
                placeholder="Brand name..."
                className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20 w-40" />
            </div>
            <div>
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">Industry</label>
              <input type="text" value={industry} onChange={e => setIndustry(e.target.value)}
                placeholder="e.g. Fashion, SaaS..."
                className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20 w-40" />
            </div>
            <div className="flex-1">
              <label className="text-[9px] text-white/50 uppercase tracking-widest font-bold block mb-1">
                Competitors (max 3 for speed)
              </label>
              <div className="flex gap-2 flex-wrap">
                {competitors.map((c, i) => (
                  <div key={i} className="flex items-center gap-1">
                    <input type="text" value={c} onChange={e => updateCompetitor(i, e.target.value)}
                      placeholder={`Competitor ${i+1}`}
                      className="w-32 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 text-white text-xs outline-none focus:border-emerald-400/50 placeholder:text-white/20" />
                    {competitors.length > 1 && (
                      <button onClick={() => removeCompetitor(i)} className="text-white/30 hover:text-red-400 transition-colors">
                        <X size={12}/>
                      </button>
                    )}
                  </div>
                ))}
                {competitors.length < 3 && (
                  <button onClick={addCompetitor}
                    className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 text-white/50 hover:text-white text-xs transition-colors">
                    <Plus size={12}/>Add
                  </button>
                )}
              </div>
            </div>
            <button onClick={handleAnalyze} disabled={loading}
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-500 text-black font-black uppercase text-xs tracking-widest rounded-xl hover:bg-emerald-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(16,185,129,0.3)]">
              {loading ? <><Sparkles size={14} className="animate-spin"/>{progress || 'Analyzing...'}</> : 'Run Analysis'}
            </button>
            {swotData && (
              <div className="flex items-center gap-2">
                <CheckCircle size={14} className="text-green-400"/>
                <span className="text-green-400 text-[10px] font-bold uppercase tracking-widest">Complete</span>
              </div>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
              <AlertCircle size={14} className="text-red-400 shrink-0"/>
              <p className="text-red-300 text-xs">{error}</p>
            </div>
          )}

          {/* Loading state with progress */}
          {loading && (
            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-5 py-3 flex items-center gap-3">
              <Sparkles size={14} className="text-emerald-400 animate-spin shrink-0"/>
              <div>
                <p className="text-emerald-400 text-xs font-bold">{progress}</p>
                <p className="text-white/30 text-[10px] mt-0.5">DeepSeek-V3.2 is a large reasoning model — deep analysis takes 20-40 seconds</p>
              </div>
            </div>
          )}

          {/* SWOT 4 cards */}
          <div className="grid grid-cols-2 gap-4 flex-1">
            {CATEGORIES.map((cat) => (
              <div key={cat.id} className="relative overflow-hidden rounded-2xl min-h-[200px] flex flex-col">
                <div className="absolute inset-0 bg-cover bg-center"
                  style={{ backgroundImage: `url('${cat.bg}')` }} />
                <div className="absolute inset-0 bg-black/55"/>
                <div className="absolute top-0 left-0 right-0 h-1 rounded-t-2xl" style={{ backgroundColor: cat.color }}/>
                <div className="relative z-10 flex flex-col h-full p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <cat.icon size={20} style={{ color: cat.color }}/>
                      <h3 className={`text-lg font-black uppercase tracking-widest ${cat.textColor}`}>{cat.title}</h3>
                    </div>
                    <span className="text-[9px] font-mono opacity-60" style={{ color: cat.color }}>
                      {swotBuckets[cat.id].length} signals
                    </span>
                  </div>
                  <div className="flex-1">
                    {swotBuckets[cat.id].length > 0 ? (
                      <ul className="space-y-2">
                        {swotBuckets[cat.id].slice(0,4).map((item,i) => (
                          <li key={i} className="flex items-start gap-2 text-[10px] text-white/90 font-medium leading-relaxed">
                            <span className="mt-0.5 shrink-0" style={{ color: cat.color }}>›</span>{item}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="italic text-[10px] text-white/25 uppercase font-bold tracking-tighter">
                        {loading ? 'Analyzing...' : 'Awaiting Intelligence Scan...'}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {swotData?.recommended_positioning && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-5 py-3">
              <p className="text-emerald-400 text-[9px] uppercase tracking-widest font-bold mb-1">AI Recommended Positioning</p>
              <p className="text-white text-xs leading-relaxed">{swotData.recommended_positioning}</p>
            </div>
          )}

          <div className="flex gap-4">
            <button onClick={handleAnalyze} disabled={loading}
              className="flex-1 py-4 bg-emerald-500 text-black font-black uppercase tracking-[0.4em] text-xs hover:bg-emerald-400 transition-colors disabled:opacity-60 flex items-center justify-center gap-3">
              {loading ? <><Sparkles size={16} className="animate-spin"/>Analyzing...</> : 'Run Intelligence Analysis'}
            </button>
            {swotData && (
              <button onClick={() => router.push('/auth/signup/ecosystem-connect')}
                className="px-8 py-4 bg-white/10 border border-white/20 text-white font-black uppercase tracking-[0.3em] text-xs rounded-xl hover:bg-white/20 transition-colors flex items-center gap-3">
                Next <ArrowRight size={16}/>
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
