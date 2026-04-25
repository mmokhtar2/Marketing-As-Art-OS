'use client';
import React, { useState } from 'react';
import { Zap, Copy, RefreshCw, Menu, Sparkles, AlertCircle, CheckCircle, Plus, Hash, Clock, TrendingUp } from 'lucide-react';

// Instagram logo from Supabase (replaces the broken lucide-react Instagram icon)
const INSTAGRAM_ICON_URL = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/instagram.jpg';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

const PLATFORMS = ['Instagram', 'TikTok', 'LinkedIn', 'Facebook', 'Twitter/X', 'YouTube'];
const GOALS     = ['Drive Sales', 'Brand Awareness', 'Engagement', 'Lead Generation', 'Product Launch', 'Event Promotion'];

type ContentPiece = {
  type: string; caption: string; hashtags: string[];
  cta: string; best_posting_time: string; engagement_prediction: string;
};

function ContentCard({ piece, idx }: { piece: ContentPiece; idx: number }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(`${piece.caption}\n\n${piece.hashtags?.map(h => `#${h.replace('#','')}`).join(' ')}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const engColor = piece.engagement_prediction === 'high' ? 'text-emerald-400 bg-emerald-400/10 border-emerald-400/30'
    : piece.engagement_prediction === 'medium' ? 'text-amber-400 bg-amber-400/10 border-amber-400/30'
    : 'text-red-400 bg-red-400/10 border-red-400/30';

  return (
    <div className="bg-white/8 backdrop-blur-sm border border-white/15 rounded-2xl p-6 flex flex-col gap-4 hover:border-[#00D1FF]/30 transition-all group">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-black uppercase tracking-widest text-[#00D1FF] bg-[#00D1FF]/10 border border-[#00D1FF]/20 px-2 py-0.5 rounded-full">
          {piece.type || `Content ${idx + 1}`}
        </span>
        <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${engColor}`}>
          {piece.engagement_prediction} engagement
        </span>
      </div>

      <p className="text-sm text-white/80 leading-relaxed flex-1">{piece.caption}</p>

      {piece.hashtags?.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {piece.hashtags.slice(0, 6).map((h, i) => (
            <span key={i} className="flex items-center gap-0.5 text-[10px] text-[#00D1FF]/70 bg-[#00D1FF]/5 border border-[#00D1FF]/15 rounded-full px-2 py-0.5">
              <Hash size={8} />
              {h.replace('#', '')}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3 pt-2 border-t border-white/10">
        {piece.best_posting_time && (
          <div className="flex items-center gap-1.5 text-[10px] text-white/40 font-mono">
            <Clock size={10} />
            {piece.best_posting_time}
          </div>
        )}
        {piece.cta && (
          <span className="text-[10px] text-white/50 italic flex-1 truncate">CTA: {piece.cta}</span>
        )}
        <button onClick={copy}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white/8 border border-white/15 rounded-lg text-[10px] text-white/50 hover:text-white hover:border-[#00D1FF]/30 transition-all ml-auto">
          {copied ? <><CheckCircle size={11} className="text-emerald-400" /> Copied</> : <><Copy size={11} /> Copy</>}
        </button>
      </div>
    </div>
  );
}

export default function CampaignsPage() {
  const [platform, setPlatform]       = useState('Instagram');
  const [goal, setGoal]               = useState('Drive Sales');
  const [brandVoice, setBrandVoice]   = useState('');
  const [product, setProduct]         = useState('');
  const [quantity, setQuantity]       = useState(3);
  const [loading, setLoading]         = useState(false);
  const [content, setContent]         = useState<ContentPiece[]>([]);
  const [error, setError]             = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!product.trim()) { setError('Describe your product or service first.'); return; }
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${BACKEND}/api/content/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, campaign_goal: goal, brand_voice: brandVoice || 'Bold & Professional', product_service: product, quantity }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || `Error ${res.status}`); }
      const data = await res.json();
      const pieces = data.content?.content_pieces || data.content_pieces || [];
      if (!pieces.length) throw new Error('No content returned — try again');
      setContent(pieces);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  const copyAll = () => {
    const all = content.map((p, i) => `=== Post ${i+1} ===\n${p.caption}\n${p.hashtags?.map(h=>`#${h.replace('#','')}`).join(' ')}`).join('\n\n');
    navigator.clipboard.writeText(all);
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Flow-State', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/campaigns.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/45" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1700px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <h1 className="text-4xl font-black tracking-tighter uppercase italic text-white flex items-center gap-4">
                <Zap className="text-[#00D1FF]" /> Campaigns
              </h1>
              <p className="text-[#E0F7FA]/50 font-mono text-[10px] mt-1 tracking-widest">
                AI Content Generation Engine — z-ai/glm4.7 via NVIDIA NIM
              </p>
            </div>

            {/* Config panel */}
            <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-7">
              <h3 className="text-[11px] font-black text-[#00D1FF] uppercase tracking-widest mb-5">Campaign Configuration</h3>
              <div className="grid grid-cols-2 gap-5 mb-5">
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-2">Platform</p>
                  <div className="flex flex-wrap gap-2">
                    {PLATFORMS.map(p => (
                      <button key={p} onClick={() => setPlatform(p)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                          platform === p ? 'bg-[#00D1FF]/20 border-[#00D1FF]/50 text-[#00D1FF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                        }`}>
                        {/* Replace the lucide-react Instagram icon with the Supabase image */}
                        {p === 'Instagram' && (
                          <img src={INSTAGRAM_ICON_URL} alt="Instagram" className="w-3.5 h-3.5 rounded-sm" />
                        )}
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-2">Campaign Goal</p>
                  <div className="flex flex-wrap gap-2">
                    {GOALS.map(g => (
                      <button key={g} onClick={() => setGoal(g)}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                          goal === g ? 'bg-[#00D1FF]/20 border-[#00D1FF]/50 text-[#00D1FF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                        }`}>{g}</button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-5">
                <div className="col-span-2">
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Product / Service *</p>
                  <input value={product} onChange={e => setProduct(e.target.value)} placeholder="What are you promoting?"
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#00D1FF]/50" />
                </div>
                <div>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Brand Voice</p>
                  <input value={brandVoice} onChange={e => setBrandVoice(e.target.value)} placeholder="Bold, Luxury, Friendly..."
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#00D1FF]/50" />
                </div>
              </div>
              <div className="flex items-center gap-4 mt-5">
                <div className="flex items-center gap-3">
                  <p className="text-[9px] text-white/40 uppercase tracking-widest">Quantity:</p>
                  {[1, 3, 5, 10].map(n => (
                    <button key={n} onClick={() => setQuantity(n)}
                      className={`w-8 h-8 rounded-lg text-xs font-black border transition-all ${
                        quantity === n ? 'bg-[#00D1FF]/20 border-[#00D1FF]/50 text-[#00D1FF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                      }`}>{n}</button>
                  ))}
                </div>
                <div className="ml-auto flex gap-3">
                  {content.length > 0 && (
                    <button onClick={copyAll}
                      className="px-5 py-2.5 bg-white/8 border border-white/15 text-white/60 font-black uppercase text-[10px] tracking-widest rounded-xl hover:text-white hover:border-white/30 transition-all flex items-center gap-2">
                      <Copy size={13} /> Copy All
                    </button>
                  )}
                  <button onClick={handleGenerate} disabled={loading}
                    className="px-8 py-2.5 bg-[#00D1FF] text-[#01579B] font-black uppercase tracking-widest text-sm rounded-xl hover:bg-[#00B8D9] active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-3 shadow-[0_0_25px_rgba(0,209,255,0.3)]">
                    {loading ? <><Sparkles size={15} className="animate-spin" /> Generating...</> : <><Zap size={15} /> Generate Content</>}
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                <AlertCircle size={14} className="text-red-400 shrink-0" />
                <p className="text-red-300 text-sm">{error}</p>
              </div>
            )}

            {/* Content grid */}
            {loading ? (
              <div className="flex flex-col items-center justify-center h-48 gap-4 text-white/40">
                <Sparkles size={28} className="animate-spin text-[#00D1FF]" />
                <p className="text-sm font-mono">AI generating {quantity} {platform} posts...</p>
              </div>
            ) : content.length > 0 ? (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-black uppercase tracking-widest text-[#00D1FF]">
                    {content.length} {platform} Posts Generated
                  </h3>
                  <button onClick={handleGenerate}
                    className="flex items-center gap-2 text-[10px] text-white/40 hover:text-white transition-colors font-mono">
                    <RefreshCw size={11} /> Regenerate
                  </button>
                </div>
                <div className={`grid gap-5 ${content.length === 1 ? 'grid-cols-1 max-w-xl' : content.length <= 3 ? 'grid-cols-3' : 'grid-cols-3 xl:grid-cols-4'}`}>
                  {content.map((piece, i) => (
                    <ContentCard key={i} piece={piece} idx={i} />
                  ))}
                </div>
              </div>
            ) : (
              /* Placeholder cards */
              <div>
                <h3 className="text-xs font-black uppercase tracking-widest text-[#00D1FF]/60 mb-4">Recent Campaigns</h3>
                <div className="grid grid-cols-3 gap-5">
                  {['Campaign Strategy Rev B', 'Summer Collection Launch', 'Q3 Brand Awareness'].map((title, i) => (
                    <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-6 flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-black uppercase tracking-widest text-[#00D1FF]/60 border border-[#00D1FF]/20 px-2 py-0.5 rounded-full">
                          Campaign
                        </span>
                        <span className="text-[9px] text-white/20 font-mono">No content yet</span>
                      </div>
                      <h4 className="font-black text-white/60 text-sm uppercase">{title}</h4>
                      <p className="text-xs text-white/25 italic">Configure and generate content above to populate this campaign.</p>
                      <button onClick={handleGenerate} className="mt-auto flex items-center gap-2 text-[10px] text-[#00D1FF]/50 hover:text-[#00D1FF] transition-colors">
                        <Plus size={11} /> Generate Content
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}