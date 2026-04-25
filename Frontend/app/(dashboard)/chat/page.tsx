'use client';
import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, Send, Bot, User, Paperclip, Menu, Plus, Trash2, Loader } from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

type Message = { role: 'user' | 'assistant'; content: string; ts: string };
type Thread  = { id: string; title: string; messages: Message[] };

const SUGGESTED = [
  'Analyze my competitors and suggest counter-strategies',
  'Generate 5 TikTok content ideas for this week',
  'What budget allocation would maximize my ROI?',
  'Predict my Q3 performance based on current trends',
];

export default function AIChat() {
  const [threads, setThreads]       = useState<Thread[]>([{ id: '1', title: 'New Session', messages: [] }]);
  const [activeId, setActiveId]     = useState('1');
  const [input, setInput]           = useState('');
  const [streaming, setStreaming]   = useState(false);
  const [currentAI, setCurrentAI]   = useState('');
  const bottomRef                   = useRef<HTMLDivElement>(null);
  const inputRef                    = useRef<HTMLInputElement>(null);

  const active = threads.find(t => t.id === activeId)!;

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [active.messages, currentAI]);

  const sendMessage = async (text?: string) => {
    const msg = (text || input).trim();
    if (!msg || streaming) return;
    setInput('');

    const userMsg: Message = { role: 'user', content: msg, ts: new Date().toLocaleTimeString('en-US', { hour12: false }) };

    setThreads(prev => prev.map(t => t.id === activeId
      ? { ...t, title: t.messages.length === 0 ? msg.slice(0, 40) : t.title, messages: [...t.messages, userMsg] }
      : t
    ));

    setStreaming(true);
    setCurrentAI('');

    try {
      const res = await fetch(`${BACKEND}/api/chat/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          history: active.messages.slice(-10),
          brand_context: localStorage.getItem('maa_brand_context') || '',
        }),
      });

      if (!res.body) throw new Error('No stream');
      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let full = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split('\n').filter(l => l.startsWith('data: '));
        for (const line of lines) {
          const json = line.replace('data: ', '').trim();
          if (json === '[DONE]') break;
          try {
            const parsed = JSON.parse(json);
            if (parsed.content) { full += parsed.content; setCurrentAI(full); }
          } catch { /* ignore parse errors */ }
        }
      }

      const aiMsg: Message = { role: 'assistant', content: full || 'Response received.', ts: new Date().toLocaleTimeString('en-US', { hour12: false }) };
      setThreads(prev => prev.map(t => t.id === activeId ? { ...t, messages: [...t.messages, aiMsg] } : t));
      setCurrentAI('');
    } catch {
      const errMsg: Message = { role: 'assistant', content: 'Connection error. Check that the backend is running.', ts: new Date().toLocaleTimeString('en-US', { hour12: false }) };
      setThreads(prev => prev.map(t => t.id === activeId ? { ...t, messages: [...t.messages, errMsg] } : t));
      setCurrentAI('');
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  };

  const newThread = () => {
    const id = Date.now().toString();
    setThreads(prev => [...prev, { id, title: 'New Session', messages: [] }]);
    setActiveId(id);
  };

  const deleteThread = (id: string) => {
    if (threads.length === 1) return;
    setThreads(prev => prev.filter(t => t.id !== id));
    if (activeId === id) setActiveId(threads.find(t => t.id !== id)!.id);
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Night-Tactical', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/32.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/30" />

      {/* Sidebar icon */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#6366F1]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="flex w-full h-screen max-w-[1700px] mx-auto gap-5 px-8 pt-6 pb-6 pl-24">

          {/* ── Thread sidebar ── */}
          <div className="w-72 bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl flex flex-col overflow-hidden">
            <div className="p-4 border-b border-white/15 flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-widest text-[#F1F5F9] flex items-center gap-2">
                <Bot size={14} className="text-[#6366F1]" /> AI Nexus
              </h2>
              <button onClick={newThread}
                className="w-7 h-7 rounded-lg bg-[#6366F1]/20 border border-[#6366F1]/30 flex items-center justify-center hover:bg-[#6366F1]/40 transition-colors">
                <Plus size={13} className="text-[#6366F1]" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 space-y-1 px-3">
              {threads.map(t => (
                <div key={t.id} onClick={() => setActiveId(t.id)}
                  className={`group flex items-center justify-between p-3 rounded-xl cursor-pointer border transition-all text-xs font-mono ${
                    t.id === activeId
                      ? 'bg-[#6366F1]/20 border-[#6366F1]/40 text-[#F1F5F9]'
                      : 'border-transparent text-[#C7D2FE]/60 hover:bg-white/8 hover:text-[#F1F5F9]'
                  }`}>
                  <span className="truncate flex-1"># {t.title}</span>
                  {threads.length > 1 && (
                    <button onClick={e => { e.stopPropagation(); deleteThread(t.id); }}
                      className="opacity-0 group-hover:opacity-100 text-white/30 hover:text-red-400 transition-all">
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {/* Suggested prompts */}
            <div className="p-4 border-t border-white/15">
              <p className="text-[9px] uppercase tracking-widest text-white/30 font-bold mb-3">Quick Commands</p>
              <div className="space-y-2">
                {SUGGESTED.slice(0, 2).map((s, i) => (
                  <button key={i} onClick={() => sendMessage(s)}
                    className="w-full text-left text-[9px] text-[#C7D2FE]/50 hover:text-[#C7D2FE] bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg px-3 py-2 transition-all leading-relaxed">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ── Chat area ── */}
          <div className="flex-1 flex flex-col bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl overflow-hidden">

            {/* Header */}
            <div className="h-14 border-b border-white/15 flex items-center justify-between px-6 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-[#6366F1] animate-pulse" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-[#C7D2FE]/80">
                  {active.title}
                </h3>
              </div>
              <span className="text-[9px] font-mono text-white/30 uppercase">llama-3.3-70b-instruct · streaming</span>
            </div>

            {/* Messages */}
            <div className="flex-1 p-6 overflow-y-auto space-y-6">
              {active.messages.length === 0 && !streaming && (
                <div className="flex flex-col items-center justify-center h-full gap-6">
                  <div className="w-16 h-16 rounded-2xl bg-[#6366F1]/20 border border-[#6366F1]/30 flex items-center justify-center">
                    <Sparkles size={28} className="text-[#6366F1]" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-white font-black text-xl mb-2">MAA AI Intel</h3>
                    <p className="text-white/40 text-sm">Your AI marketing strategist. Ask anything.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 max-w-xl w-full">
                    {SUGGESTED.map((s, i) => (
                      <button key={i} onClick={() => sendMessage(s)}
                        className="text-left text-xs text-[#C7D2FE]/70 bg-white/5 hover:bg-white/10 border border-white/15 hover:border-[#6366F1]/40 rounded-xl px-4 py-3 transition-all leading-relaxed">
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {active.messages.map((m, i) => (
                <div key={i} className={`flex gap-4 max-w-3xl ${m.role === 'user' ? 'ml-auto flex-row-reverse' : ''}`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
                    m.role === 'user'
                      ? 'bg-white/10 border-white/20'
                      : 'bg-[#6366F1]/20 border-[#6366F1]/40'
                  }`}>
                    {m.role === 'user'
                      ? <User size={14} className="text-[#F1F5F9]" />
                      : <Sparkles size={14} className="text-[#6366F1]" />
                    }
                  </div>
                  <div className={`flex flex-col gap-1 ${m.role === 'user' ? 'items-end' : ''}`}>
                    <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#6366F1]/30 border border-[#6366F1]/40 text-[#F1F5F9]'
                        : 'bg-white/8 border border-white/15 text-[#C7D2FE]/90'
                    }`} style={{ whiteSpace: 'pre-wrap' }}>
                      {m.content}
                    </div>
                    <span className="text-[9px] font-mono text-white/25">{m.ts}</span>
                  </div>
                </div>
              ))}

              {/* Streaming bubble */}
              {streaming && (
                <div className="flex gap-4 max-w-3xl">
                  <div className="w-8 h-8 rounded-full bg-[#6366F1]/20 border border-[#6366F1]/40 flex items-center justify-center shrink-0">
                    <Loader size={14} className="text-[#6366F1] animate-spin" />
                  </div>
                  <div className="px-4 py-3 rounded-2xl bg-white/8 border border-white/15 text-sm text-[#C7D2FE]/90 leading-relaxed max-w-2xl" style={{ whiteSpace: 'pre-wrap' }}>
                    {currentAI || <span className="flex gap-1">{[0,1,2].map(i => <span key={i} className="w-1.5 h-1.5 bg-[#6366F1]/60 rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}</span>}
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <div className="p-5 border-t border-white/15 shrink-0">
              <div className="flex items-center gap-3 bg-white/8 border border-white/20 rounded-full p-1.5 pl-5 focus-within:border-[#6366F1]/50 transition-all">
                <input ref={inputRef} type="text" value={input} onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
                  placeholder="Command the AI..." disabled={streaming}
                  className="flex-1 bg-transparent outline-none text-sm text-[#F1F5F9] placeholder:text-[#C7D2FE]/30 font-mono disabled:opacity-50" />
                <button disabled={streaming || !input.trim()}
                  onClick={() => sendMessage()}
                  className="w-9 h-9 rounded-full bg-[#6366F1] flex items-center justify-center text-white hover:bg-[#4F46E5] active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-lg">
                  <Send size={14} className="ml-0.5" />
                </button>
              </div>
              <p className="text-[9px] text-white/20 font-mono text-center mt-2">meta/llama-3.3-70b-instruct via NVIDIA NIM</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
