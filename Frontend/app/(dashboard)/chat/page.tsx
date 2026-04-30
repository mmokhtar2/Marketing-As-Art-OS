/**
 * File: app/(dashboard)/chat/page.tsx
 *
 * Backend endpoints called:
 *  - POST /api/chat/message      — streaming chat (extended with model_preference + task_type)
 *  - GET  /api/brand/memory      — loads brand+campaign context at mount
 *  - POST /api/voice/transcribe  — Riva ASR: FormData { audio } → { text }
 *  - POST /api/voice/synthesize  — Magpie TTS: { text } → audio/mpeg ArrayBuffer
 *  - POST /api/safety/check      — safety guard: { content } → { safe, filtered? }
 *  - POST /api/telemetry/log     — non-blocking metadata logging
 *
 * Assumptions:
 *  - /api/chat/message accepts optional model_preference (string) and task_type fields;
 *    backend routes to the appropriate NVIDIA NIM endpoint accordingly.
 *  - /api/brand/memory returns BrandMemory shape; falls back to localStorage on error.
 *  - Safety endpoint fails open (pass-through) if unavailable.
 *  - All BACKEND calls go through NEXT_PUBLIC_BACKEND_URL; add /api/backend proxy
 *    route (app/api/backend/[...path]/route.ts) to keep key out of browser.
 */

'use client';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Sparkles, Send, Bot, User, Menu, Plus, Trash2, Loader,
  Mic, MicOff, Volume2, VolumeX, ChevronDown, Zap, Brain,
} from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Types ─────────────────────────────────────────────────────────────────────

type Message = {
  role:   'user' | 'assistant';
  content: string;
  ts:      string;
  model?:  string; // which model produced this response
};

type Thread = { id: string; title: string; messages: Message[] };

// Task types determine which model the backend should use
type TaskType = 'content' | 'strategy' | 'fast' | 'default';

// Assumption: GET /api/brand/memory response shape
interface BrandMemory {
  brand_name?:       string;
  brand_voice?:      string;
  positioning?:      string;
  campaign_history?: string;
}

// Assumption: POST /api/chat/message extended body
interface ChatRequest {
  message:          string;
  history:          Message[];
  brand_context:    string;
  model_preference: string;
  task_type:        TaskType;
}

// Assumption: POST /api/voice/transcribe response
interface TranscribeResponse { text: string }

// Assumption: POST /api/safety/check response
interface SafetyResponse { safe: boolean; filtered?: string }

// ── Model routing map ─────────────────────────────────────────────────────────

/** Each task type maps to the optimal NVIDIA NIM model */
const MODEL_MAP: Record<TaskType, string> = {
  content:  'z-ai/glm4.7',                   // multilingual content & ad copy
  strategy: 'openai/gpt-oss-120b',            // deep strategic reasoning (conditional)
  fast:     'meta/llama3-8b-instruct',        // low-latency quick responses
  default:  'meta/llama-3.3-70b-instruct',   // main conversational brain
};

const MODEL_LABELS: Record<string, string> = {
  'z-ai/glm4.7':                 'GLM 4.7 · Content',
  'openai/gpt-oss-120b':         'GPT-OSS 120B · Strategy',
  'meta/llama3-8b-instruct':     'Llama 3 8B · Fast',
  'meta/llama-3.3-70b-instruct': 'Llama 3.3 70B · Default',
};

// ── Suggested prompts (kept identical to original) ────────────────────────────

const SUGGESTED = [
  'Analyze my competitors and suggest counter-strategies',
  'Generate 5 TikTok content ideas for this week',
  'What budget allocation would maximize my ROI?',
  'Predict my Q3 performance based on current trends',
];

// ── Utility helpers ───────────────────────────────────────────────────────────

/**
 * Intent detector — routes message to the optimal model.
 * strategy keywords → gpt-oss-120b (deep reasoning, called only when warranted)
 * content keywords  → glm4.7 (multilingual content generation)
 * short messages    → llama3-8b (low latency)
 * everything else   → llama-3.3-70b (main brain)
 */
function detectTaskType(msg: string): TaskType {
  const lower = msg.toLowerCase();
  if (/\b(strategy|roadmap|forecast|plan|quarter|annual|market|competitive|positioning|swot|scenario)\b/.test(lower))
    return 'strategy';
  if (/\b(generate|write|create|caption|copy|ad|post|draft|content|blog|script|email|linkedin|tiktok|instagram)\b/.test(lower))
    return 'content';
  if (msg.trim().length < 30 || /\b(quick|fast|briefly|short|tldr|what is|define)\b/.test(lower))
    return 'fast';
  return 'default';
}

/** Exponential-backoff retry wrapper for critical fetch calls */
async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 800,
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < maxAttempts; i++) {
    try { return await fn(); }
    catch (err) {
      lastErr = err;
      if (i < maxAttempts - 1)
        await new Promise(r => setTimeout(r, baseDelayMs * 2 ** i));
    }
  }
  throw lastErr;
}

/** Fire-and-forget telemetry — must never throw or block UX */
function logTelemetry(data: Record<string, unknown>): void {
  fetch(`${BACKEND}/api/telemetry/log`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ ...data, ts: Date.now() }),
  }).catch(() => {/* swallow — telemetry is non-critical */});
}

/** Safety guard — filters AI output before displaying. Fails open. */
async function checkSafety(content: string): Promise<string> {
  try {
    const res = await fetch(`${BACKEND}/api/safety/check`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ content }),
    });
    if (!res.ok) return content; // fail open: safety endpoint down → pass through
    const data: SafetyResponse = await res.json();
    return data.safe ? content : (data.filtered ?? '[Response filtered by safety guard]');
  } catch {
    return content; // fail open
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function AIChat() {
  // ── Core state (identical to original) ───────────────────────────────────
  const [threads, setThreads]     = useState<Thread[]>([{ id: '1', title: 'New Session', messages: [] }]);
  const [activeId, setActiveId]   = useState('1');
  const [input, setInput]         = useState('');
  const [streaming, setStreaming] = useState(false);
  const [currentAI, setCurrentAI] = useState('');

  // ── New state ─────────────────────────────────────────────────────────────
  const [voiceInput, setVoiceInput]   = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [modelOverride, setModelOverride] = useState<string | null>(null); // null = auto-route
  const [showModelMenu, setShowModelMenu] = useState(false);
  const [brandMemory, setBrandMemory] = useState<BrandMemory>({});
  const [activeModel, setActiveModel] = useState('meta/llama-3.3-70b-instruct');

  // ── Refs ──────────────────────────────────────────────────────────────────
  const bottomRef  = useRef<HTMLDivElement>(null);
  const inputRef   = useRef<HTMLInputElement>(null);
  const mediaRef   = useRef<MediaRecorder | null>(null);
  const chunksRef  = useRef<Blob[]>([]);

  const active = threads.find(t => t.id === activeId)!;

  // ── Scroll to bottom on new messages ─────────────────────────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [active.messages, currentAI]);

  // ── Load brand + campaign memory at mount ─────────────────────────────────
  useEffect(() => {
    const fetchBrandMemory = async () => {
      try {
        const res = await fetch(`${BACKEND}/api/brand/memory`);
        if (res.ok) {
          const data: BrandMemory = await res.json();
          setBrandMemory(data);
        }
      } catch {
        // Non-critical — will fall back to localStorage brand_context
      }
    };
    fetchBrandMemory();
  }, []);

  // ── Voice input — Riva ASR ────────────────────────────────────────────────
  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream   = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const form = new FormData();
        form.append('audio', blob, 'recording.webm');
        try {
          const res = await fetch(`${BACKEND}/api/voice/transcribe`, { method: 'POST', body: form });
          if (res.ok) {
            const { text }: TranscribeResponse = await res.json();
            if (text?.trim()) {
              setInput(text.trim());
              inputRef.current?.focus();
            }
          }
        } catch {
          // Riva ASR unavailable — user can still type manually
        }
        stream.getTracks().forEach(t => t.stop());
      };
      recorder.start();
      mediaRef.current = recorder;
      setIsRecording(true);
    } catch {
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    mediaRef.current?.stop();
    mediaRef.current = null;
    setIsRecording(false);
  };

  const toggleRecording = () => (isRecording ? stopRecording() : startRecording());

  // ── Voice output — Magpie TTS ─────────────────────────────────────────────
  const speakText = useCallback(async (text: string) => {
    if (!voiceOutput || !text) return;
    try {
      const res = await fetch(`${BACKEND}/api/voice/synthesize`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ text }),
      });
      if (!res.ok) return;
      const arrayBuffer = await res.arrayBuffer();
      const audioCtx = new AudioContext();
      const buffer   = await audioCtx.decodeAudioData(arrayBuffer);
      const source   = audioCtx.createBufferSource();
      source.buffer  = buffer;
      source.connect(audioCtx.destination);
      source.start();
    } catch {
      // TTS unavailable — silent fallback, never surfaces to user
    }
  }, [voiceOutput]);

  // ── Send message ──────────────────────────────────────────────────────────
  const sendMessage = async (text?: string) => {
    const msg = (text || input).trim();
    if (!msg || streaming) return;
    setInput('');

    // Model routing — auto-detect intent or use manual override
    const taskType = detectTaskType(msg);
    const model    = modelOverride ?? MODEL_MAP[taskType];
    setActiveModel(model);

    const userMsg: Message = {
      role:    'user',
      content: msg,
      ts:      new Date().toLocaleTimeString('en-US', { hour12: false }),
    };

    setThreads(prev => prev.map(t =>
      t.id === activeId
        ? { ...t, title: t.messages.length === 0 ? msg.slice(0, 40) : t.title, messages: [...t.messages, userMsg] }
        : t
    ));

    setStreaming(true);
    setCurrentAI('');
    const startTs = Date.now();

    try {
      // Merge fetched brand memory with localStorage context
      const brandCtx = JSON.stringify({
        ...brandMemory,
        manual: localStorage.getItem('maa_brand_context') || '',
      });

      const body: ChatRequest = {
        message:          msg,
        history:          active.messages.slice(-10),
        brand_context:    brandCtx,
        model_preference: model,
        task_type:        taskType,
      };

      // Retry up to 3× with backoff for critical chat calls
      const res = await withRetry(() =>
        fetch(`${BACKEND}/api/chat/message`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify(body),
        })
      );

      if (!res.body) throw new Error('No stream body');

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let full = '';

      // Progressive streaming render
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
          } catch { /* ignore malformed SSE frames */ }
        }
      }

      // Safety guard before committing to chat history
      const safeContent = await checkSafety(full || 'Response received.');

      const aiMsg: Message = {
        role:    'assistant',
        content: safeContent,
        ts:      new Date().toLocaleTimeString('en-US', { hour12: false }),
        model,
      };
      setThreads(prev => prev.map(t =>
        t.id === activeId ? { ...t, messages: [...t.messages, aiMsg] } : t
      ));
      setCurrentAI('');

      // Non-blocking telemetry
      logTelemetry({
        event:         'chat_response',
        model,
        task_type:     taskType,
        latency_ms:    Date.now() - startTs,
        tokens_approx: Math.round(safeContent.length / 4),
      });

      // Voice output via Magpie TTS (no-op if disabled)
      speakText(safeContent);

    } catch {
      const errMsg: Message = {
        role:    'assistant',
        content: 'Connection error. Check that the backend is running and retry.',
        ts:      new Date().toLocaleTimeString('en-US', { hour12: false }),
      };
      setThreads(prev => prev.map(t =>
        t.id === activeId ? { ...t, messages: [...t.messages, errMsg] } : t
      ));
      setCurrentAI('');
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  };

  // ── Thread management ─────────────────────────────────────────────────────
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

  const modelLabel = MODEL_LABELS[activeModel] ?? activeModel.split('/').pop() ?? activeModel;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Night-Tactical', sans-serif" }}>
      {/* Background — preserved exactly from original */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/32.jpg')" }}
      />
      <div className="fixed inset-0 -z-10 bg-black/30" />

      {/* Sidebar icon — preserved exactly from original */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#6366F1]" />
        </div>
      </div>

      {/* Scale wrapper — preserved exactly from original */}
      <div
        className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}
      >
        <div className="flex w-full h-screen max-w-[1700px] mx-auto gap-5 px-8 pt-6 pb-6 pl-24">

          {/* ── Thread sidebar ── */}
          <div className="w-72 bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl flex flex-col overflow-hidden">
            <div className="p-4 border-b border-white/15 flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-widest text-[#F1F5F9] flex items-center gap-2">
                <Bot size={14} className="text-[#6366F1]" /> AI Nexus
              </h2>
              <button
                onClick={newThread}
                aria-label="Start new session"
                className="w-7 h-7 rounded-lg bg-[#6366F1]/20 border border-[#6366F1]/30 flex items-center justify-center hover:bg-[#6366F1]/40 transition-colors"
              >
                <Plus size={13} className="text-[#6366F1]" />
              </button>
            </div>

            {/* Thread list */}
            <div className="flex-1 overflow-y-auto py-3 space-y-1 px-3">
              {threads.map(t => (
                <div
                  key={t.id}
                  onClick={() => setActiveId(t.id)}
                  role="button"
                  tabIndex={0}
                  aria-selected={t.id === activeId}
                  onKeyDown={e => e.key === 'Enter' && setActiveId(t.id)}
                  className={`group flex items-center justify-between p-3 rounded-xl cursor-pointer border transition-all text-xs font-mono ${
                    t.id === activeId
                      ? 'bg-[#6366F1]/20 border-[#6366F1]/40 text-[#F1F5F9]'
                      : 'border-transparent text-[#C7D2FE]/60 hover:bg-white/8 hover:text-[#F1F5F9]'
                  }`}
                >
                  <span className="truncate flex-1"># {t.title}</span>
                  {threads.length > 1 && (
                    <button
                      onClick={e => { e.stopPropagation(); deleteThread(t.id); }}
                      aria-label={`Delete session: ${t.title}`}
                      className="opacity-0 group-hover:opacity-100 text-white/30 hover:text-red-400 transition-all"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Model preference selector */}
            <div className="p-4 border-t border-white/15">
              <p className="text-[9px] uppercase tracking-widest text-white/30 font-bold mb-2">Model Preference</p>
              <div className="relative">
                <button
                  onClick={() => setShowModelMenu(v => !v)}
                  aria-expanded={showModelMenu}
                  aria-haspopup="listbox"
                  aria-label="Select AI model"
                  className="w-full flex items-center justify-between text-[9px] font-mono text-[#C7D2FE]/60 bg-white/5 border border-white/10 rounded-lg px-3 py-2 hover:bg-white/10 transition-all"
                >
                  <span className="truncate">
                    {modelOverride ? MODEL_LABELS[modelOverride] ?? modelOverride : '⚡ Auto-route'}
                  </span>
                  <ChevronDown
                    size={10}
                    className={`shrink-0 ml-1 transition-transform ${showModelMenu ? 'rotate-180' : ''}`}
                  />
                </button>

                {showModelMenu && (
                  <div
                    role="listbox"
                    aria-label="Model options"
                    className="absolute bottom-full mb-1 left-0 right-0 bg-[#0d0d1a]/95 border border-white/20 rounded-lg overflow-hidden z-30"
                  >
                    <button
                      role="option"
                      aria-selected={modelOverride === null}
                      onClick={() => { setModelOverride(null); setShowModelMenu(false); }}
                      className="w-full text-left text-[9px] font-mono text-[#C7D2FE]/70 hover:bg-[#6366F1]/20 px-3 py-2 transition-colors flex items-center gap-2"
                    >
                      <Zap size={9} className="text-[#6366F1]" /> Auto-route (recommended)
                    </button>
                    {Object.entries(MODEL_LABELS).map(([model, label]) => (
                      <button
                        key={model}
                        role="option"
                        aria-selected={modelOverride === model}
                        onClick={() => { setModelOverride(model); setShowModelMenu(false); }}
                        className={`w-full text-left text-[9px] font-mono px-3 py-2 transition-colors flex items-center gap-2 ${
                          modelOverride === model
                            ? 'text-[#6366F1] bg-[#6366F1]/10'
                            : 'text-[#C7D2FE]/60 hover:bg-white/8'
                        }`}
                      >
                        <Brain size={9} /> {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Suggested prompts — kept from original */}
            <div className="p-4 border-t border-white/15">
              <p className="text-[9px] uppercase tracking-widest text-white/30 font-bold mb-3">Quick Commands</p>
              <div className="space-y-2">
                {SUGGESTED.slice(0, 2).map((s, i) => (
                  <button
                    key={i}
                    onClick={() => sendMessage(s)}
                    className="w-full text-left text-[9px] text-[#C7D2FE]/50 hover:text-[#C7D2FE] bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg px-3 py-2 transition-all leading-relaxed"
                  >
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
              <div className="flex items-center gap-3">
                {/* Voice input toggle */}
                <button
                  onClick={() => setVoiceInput(v => !v)}
                  aria-label={voiceInput ? 'Disable voice input (Riva ASR)' : 'Enable voice input (Riva ASR)'}
                  aria-pressed={voiceInput}
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all ${
                    voiceInput
                      ? 'bg-[#6366F1]/30 border-[#6366F1]/50 text-[#6366F1]'
                      : 'bg-white/5 border-white/15 text-white/30 hover:text-white/60'
                  }`}
                >
                  {voiceInput ? <Mic size={11} /> : <MicOff size={11} />}
                </button>
                {/* Voice output toggle */}
                <button
                  onClick={() => setVoiceOutput(v => !v)}
                  aria-label={voiceOutput ? 'Disable voice output (TTS)' : 'Enable voice output (TTS)'}
                  aria-pressed={voiceOutput}
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all ${
                    voiceOutput
                      ? 'bg-[#6366F1]/30 border-[#6366F1]/50 text-[#6366F1]'
                      : 'bg-white/5 border-white/15 text-white/30 hover:text-white/60'
                  }`}
                >
                  {voiceOutput ? <Volume2 size={11} /> : <VolumeX size={11} />}
                </button>
                <span className="text-[9px] font-mono text-white/30 uppercase">
                  {modelLabel} · streaming
                </span>
              </div>
            </div>

            {/* Messages */}
            <div
              className="flex-1 p-6 overflow-y-auto space-y-6"
              role="log"
              aria-live="polite"
              aria-label="Chat messages"
            >
              {/* Empty state — identical to original */}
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
                      <button
                        key={i}
                        onClick={() => sendMessage(s)}
                        className="text-left text-xs text-[#C7D2FE]/70 bg-white/5 hover:bg-white/10 border border-white/15 hover:border-[#6366F1]/40 rounded-xl px-4 py-3 transition-all leading-relaxed"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Message bubbles — identical layout to original, + model badge on AI messages */}
              {active.messages.map((m, i) => (
                <div
                  key={i}
                  className={`flex gap-4 max-w-3xl ${m.role === 'user' ? 'ml-auto flex-row-reverse' : ''}`}
                >
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
                    m.role === 'user'
                      ? 'bg-white/10 border-white/20'
                      : 'bg-[#6366F1]/20 border-[#6366F1]/40'
                  }`}>
                    {m.role === 'user'
                      ? <User size={14} className="text-[#F1F5F9]" aria-hidden />
                      : <Sparkles size={14} className="text-[#6366F1]" aria-hidden />
                    }
                  </div>
                  <div className={`flex flex-col gap-1 ${m.role === 'user' ? 'items-end' : ''}`}>
                    <div
                      className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-[#6366F1]/30 border border-[#6366F1]/40 text-[#F1F5F9]'
                          : 'bg-white/8 border border-white/15 text-[#C7D2FE]/90'
                      }`}
                      style={{ whiteSpace: 'pre-wrap' }}
                    >
                      {m.content}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] font-mono text-white/25">{m.ts}</span>
                      {/* Model badge on AI responses */}
                      {m.model && m.role === 'assistant' && (
                        <span className="text-[8px] font-mono text-[#6366F1]/40">
                          {m.model.split('/').pop()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {/* Streaming bubble — identical to original */}
              {streaming && (
                <div className="flex gap-4 max-w-3xl" aria-live="polite" aria-label="AI is responding">
                  <div className="w-8 h-8 rounded-full bg-[#6366F1]/20 border border-[#6366F1]/40 flex items-center justify-center shrink-0">
                    <Loader size={14} className="text-[#6366F1] animate-spin" aria-hidden />
                  </div>
                  <div
                    className="px-4 py-3 rounded-2xl bg-white/8 border border-white/15 text-sm text-[#C7D2FE]/90 leading-relaxed max-w-2xl"
                    style={{ whiteSpace: 'pre-wrap' }}
                  >
                    {currentAI || (
                      <span className="flex gap-1" aria-label="Generating response">
                        {[0, 1, 2].map(i => (
                          <span
                            key={i}
                            className="w-1.5 h-1.5 bg-[#6366F1]/60 rounded-full animate-bounce"
                            style={{ animationDelay: `${i * 0.15}s` }}
                          />
                        ))}
                      </span>
                    )}
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input bar */}
            <div className="p-5 border-t border-white/15 shrink-0">
              <div className="flex items-center gap-3 bg-white/8 border border-white/20 rounded-full p-1.5 pl-5 focus-within:border-[#6366F1]/50 transition-all">
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
                  placeholder="Command the AI..."
                  disabled={streaming}
                  aria-label="Message input"
                  className="flex-1 bg-transparent outline-none text-sm text-[#F1F5F9] placeholder:text-[#C7D2FE]/30 font-mono disabled:opacity-50"
                />
                {/* Voice record button — only shown when voice input is enabled */}
                {voiceInput && (
                  <button
                    onClick={toggleRecording}
                    disabled={streaming}
                    aria-label={isRecording ? 'Stop recording' : 'Start voice recording'}
                    aria-pressed={isRecording}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-all disabled:opacity-40 ${
                      isRecording
                        ? 'bg-red-500 text-white animate-pulse'
                        : 'bg-white/10 text-[#C7D2FE]/60 hover:bg-white/20 border border-white/20'
                    }`}
                  >
                    <Mic size={14} />
                  </button>
                )}
                {/* Send button — identical to original */}
                <button
                  disabled={streaming || !input.trim()}
                  onClick={() => sendMessage()}
                  aria-label="Send message"
                  className="w-9 h-9 rounded-full bg-[#6366F1] flex items-center justify-center text-white hover:bg-[#4F46E5] active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-lg"
                >
                  <Send size={14} className="ml-0.5" />
                </button>
              </div>
              <p className="text-[9px] text-white/20 font-mono text-center mt-2">
                {modelOverride
                  ? `${MODEL_LABELS[modelOverride] ?? modelOverride} · NVIDIA NIM`
                  : 'Auto-routing to optimal model · NVIDIA NIM'}
              </p>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
