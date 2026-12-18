/**
 * File: app/(dashboard)/chat/page.tsx
 *
 * Backend endpoints called:
 *  - POST /api/chat/message      — streaming chat
 *  - GET  /api/brand/memory      — loads brand context at mount
 *  - POST /api/voice/transcribe  — Riva ASR
 *  - POST /api/voice/synthesize  — Magpie TTS
 *  - POST /api/safety/check      — safety guard
 *  - POST /api/telemetry/log     — non-blocking logging
 */

'use client';
import Markdown from '@/components/Markdown';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useBrandContext } from '@/components/brand/BrandContextProvider';
import { ScreenHeader, MaaButton, FigureNote, NotComputed } from '@/components/maa';
import {
  Sparkles, Send, User, Plus, Trash2, Loader,
  Mic, MicOff, Volume2, VolumeX, ChevronDown, Zap, Brain,
  AlertCircle, WifiOff,
} from 'lucide-react';
import { authedFetch, getAuthHeaders } from '@/lib/api/authedFetch';
import { friendlyDetail } from '@/lib/friendlyError';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Types ─────────────────────────────────────────────────────────────────────
type Message  = { role: 'user' | 'assistant'; content: string; ts: string; model?: string };
type Thread   = { id: string; title: string; messages: Message[] };
type TaskType = 'content' | 'strategy' | 'fast' | 'default';

interface BrandMemory    { brand_name?: string; brand_voice?: string; positioning?: string; campaign_history?: string }
interface ChatRequest    { message: string; history: Message[]; brand_context: string; model_preference?: string; task_type: TaskType; session_id?: string }
interface TranscribeResp { text: string }
interface SafetyResp     { safe: boolean; filtered?: string }

// ── Route routing, not model routing ─────────────────────────────────────────
//
// FICTION REMOVED (2026-09-21). This mapped each task to a named model and
// displayed that name to the user, per message and in the header. Two problems:
//
//   1. ALL THREE IDS ARE DEAD. meta/llama-3.1-70b-instruct and
//      meta/llama-3.3-70b-instruct return HTTP 410 Gone (retired 2026-08-26);
//      meta/llama3-8b-instruct is from the same retired family. The comment
//      above them said "Verified NVIDIA NIM models (July 2026)" — another
//      dated verification that stopped being true.
//
//   2. THE SERVER NEVER USED THEM ANYWAY. /api/chat/message ignores
//      model_preference and always uses MODEL_FAST. So the page stamped a
//      model name onto every reply that had not produced it, and the header
//      read "Llama 3.3 70B · Strategy Brain" while something else answered.
//
// The second point is the real defect: a confident, specific, wrong statement
// about how the answer was produced. The route is what actually varies and is
// true, so that is what is shown.
const ROUTE_MAP: Record<TaskType, string> = {
  content:  'content',
  strategy: 'strategy',
  fast:     'fast',
  default:  'fast',
};

const ROUTE_LABELS: Record<string, string> = {
  strategy: 'Strategy · deeper reasoning',
  content:  'Content · generation',
  fast:     'Fast · low latency',
};

const SUGGESTED = [
  'Analyze my competitors and suggest counter-strategies',
  'Generate 5 TikTok content ideas for this week',
  'What budget allocation would maximize my ROI?',
  'Predict my Q3 performance based on current trends',
];

// ── Helpers ───────────────────────────────────────────────────────────────────
function detectTaskType(msg: string): TaskType {
  const l = msg.toLowerCase();
  if (/\b(strategy|roadmap|forecast|plan|quarter|annual|market|competitive|positioning|swot|scenario)\b/.test(l)) return 'strategy';
  if (/\b(generate|write|create|caption|copy|ad|post|draft|content|blog|script|email|linkedin|tiktok|instagram)\b/.test(l)) return 'content';
  if (msg.trim().length < 30 || /\b(quick|fast|briefly|short|tldr|what is|define)\b/.test(l)) return 'fast';
  return 'default';
}

// Retry only on network errors, not on 4xx/5xx (those won't improve with retry)
async function withRetry<T>(fn: () => Promise<T>, attempts = 2, delay = 1000): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); }
    catch (e) {
      last = e;
      const isNetworkErr = e instanceof TypeError && e.message.toLowerCase().includes('fetch');
      if (!isNetworkErr || i >= attempts - 1) throw e;
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw last;
}

function logTelemetry(data: Record<string, unknown>) {
  // Fire-and-forget. /api/telemetry/log now requires a verified session
  // (it previously accepted anonymous writes, which allowed log flooding),
  // so the bearer token is resolved before the POST. Failures stay silent —
  // telemetry must never surface an error to the user.
  void (async () => {
    try {
      await fetch(`${BACKEND}/api/telemetry/log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ ...data, ts: Date.now() }),
      });
    } catch { /* non-blocking */ }
  })();
}

async function checkSafety(content: string): Promise<string> {
  try {
    const res = await fetch(`${BACKEND}/api/safety/check`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: JSON.stringify({ content }),
    });
    if (!res.ok) return content;
    const data: SafetyResp = await res.json();
    return data.safe ? content : (data.filtered ?? '[Response filtered by safety guard]');
  } catch { return content; }
}

function friendlyError(err: unknown): string {
  if (err instanceof TypeError && err.message.toLowerCase().includes('fetch'))
    return 'Cannot reach the server. Check your connection or wait for the server to wake up.';
  if (err instanceof Error) {
    if (err.message.includes('504') || err.message.includes('timeout'))
      return 'The AI model took too long to respond. Try a shorter message or switch to the Fast model.';
    if (err.message.includes('503') || err.message.includes('502'))
      return 'Server is temporarily unavailable. It may be starting up — retry in 15 seconds.';
    return friendlyDetail(err.message);
  }
  return 'Something went wrong. Please retry.';
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function AIChat() {
  const [threads,       setThreads]       = useState<Thread[]>([{ id: '1', title: 'New Session', messages: [] }]);
  const [activeId,      setActiveId]      = useState('1');
  const [input,         setInput]         = useState('');
  const [streaming,     setStreaming]      = useState(false);
  const [currentAI,     setCurrentAI]     = useState('');
  const [voiceInput,    setVoiceInput]    = useState(false);
  const [voiceOutput,   setVoiceOutput]   = useState(false);
  const [isRecording,   setIsRecording]   = useState(false);
  const [modelOverride, setModelOverride] = useState<string | null>(null);
  const [showModelMenu, setShowModelMenu] = useState(false);
  const [brandMemory,   setBrandMemory]   = useState<BrandMemory>({});
  // Initial route, not a model id — see the ROUTE_MAP note above.
  const [activeModel,   setActiveModel]   = useState('fast');
  const [backendError,  setBackendError]  = useState<string | null>(null);
  // UI-only: index of the assistant message whose routing trace is expanded.
  const [openTrace,     setOpenTrace]     = useState<number | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);
  const mediaRef  = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const active = threads.find(t => t.id === activeId)!;

  // Day 3.2: brand memory now comes from the shared root-layout provider
  // (fetched once per session) instead of a per-page fetch here.
  const { memory: providerBrandMemory, sessionId } = useBrandContext();
  useEffect(() => {
    if (providerBrandMemory && Object.keys(providerBrandMemory).length) {
      setBrandMemory(providerBrandMemory as BrandMemory);
    }
  }, [providerBrandMemory]);

  // Scroll to bottom
  useEffect(() => {
    const list = bottomRef.current?.parentElement;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
  }, [active.messages, currentAI]);

  // Day 3.2: restore conversation on refresh via the persisted session_id,
  // instead of always starting a fresh "New Session" thread.
  useEffect(() => {
    if (!sessionId) return;
    const restore = async () => {
      try {
        const res = await authedFetch(`${BACKEND}/api/chat/history?session_id=${encodeURIComponent(sessionId)}&limit=40`);
        if (!res.ok) return;
        const data = await res.json();
        const rows: { role: string; content: string; created_at?: string }[] = data.messages || [];
        const restored: Message[] = rows
          .filter(r => r.role === 'user' || r.role === 'assistant')
          .map(r => ({
            role: r.role as 'user' | 'assistant',
            content: r.content,
            ts: r.created_at ? new Date(r.created_at).toLocaleTimeString('en-US', { hour12: false }) : '',
          }));
        if (restored.length) {
          setThreads([{ id: '1', title: restored[0].content.slice(0, 40), messages: restored }]);
          setActiveId('1');
        }
      } catch { /* non-critical — start fresh if history can't be restored */ }
    };
    restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // Test backend connectivity at mount
  useEffect(() => {
    const init = async () => {
      try {
        const res = await fetch(`${BACKEND}/health`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Server health check failed: ${res.status}`);
        setBackendError(null);
      } catch (e) {
        setBackendError('Backend server is offline or waking up. First message may take 15-30 seconds.');
      }
    };
    init();
  }, []);

  // ── Voice input ────────────────────────────────────────────────────────────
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
          const res = await fetch(`${BACKEND}/api/voice/transcribe`, { method: 'POST', body: form, headers: await getAuthHeaders() });
          if (res.ok) {
            const { text }: TranscribeResp = await res.json();
            if (text?.trim()) { setInput(text.trim()); inputRef.current?.focus(); }
            else setBackendError('Nothing was heard in that recording.');
          } else {
            // A failed transcription used to be dropped silently, so the
            // microphone looked like it did nothing.
            const body = await res.json().catch(() => ({}));
            const detail = (body as { detail?: unknown }).detail;
            setBackendError(
              typeof detail === 'string' ? detail
                : (detail as { message?: string })?.message ?? `Voice input failed (${res.status}).`,
            );
          }
        } catch {
          setBackendError('Voice input could not reach the server.');
        }
        stream.getTracks().forEach(t => t.stop());
      };
      recorder.start();
      mediaRef.current = recorder;
      setIsRecording(true);
    } catch { setIsRecording(false); }
  };

  const stopRecording = () => { mediaRef.current?.stop(); mediaRef.current = null; setIsRecording(false); };
  const toggleRecording = () => isRecording ? stopRecording() : startRecording();

  // ── Voice output ───────────────────────────────────────────────────────────
  const speakText = useCallback(async (text: string) => {
    if (!voiceOutput || !text) return;
    try {
      const res = await fetch(`${BACKEND}/api/voice/synthesize`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) return;
      // The endpoint answers with JSON carrying base64 audio. This used to
      // hand the JSON itself to the audio decoder, which can never play.
      const { audio_base64 } = (await res.json()) as { audio_base64?: string };
      if (!audio_base64) return;
      const bytes  = Uint8Array.from(atob(audio_base64), ch => ch.charCodeAt(0));
      const buf    = bytes.buffer;
      const ctx    = new AudioContext();
      const source = ctx.createBufferSource();
      source.buffer = await ctx.decodeAudioData(buf);
      source.connect(ctx.destination);
      source.start();
    } catch {}
  }, [voiceOutput]);

  // ── Send message — works for BOTH typed input and suggested prompts ─────────
  const sendMessage = async (text?: string) => {
    // text is provided by suggested prompt clicks; input state is used for typed messages
    const msg = (text ?? input).trim();
    if (!msg || streaming) return;

    setInput('');
    setBackendError(null);

    const taskType = detectTaskType(msg);
    // `route` is a routing hint only. The server chooses the model.
    const route    = modelOverride ?? ROUTE_MAP[taskType];
    setActiveModel(route);

    const userMsg: Message = {
      role: 'user', content: msg,
      ts: new Date().toLocaleTimeString('en-US', { hour12: false }),
    };

    setThreads(prev => prev.map(t => t.id === activeId
      ? { ...t, title: t.messages.length === 0 ? msg.slice(0, 40) : t.title, messages: [...t.messages, userMsg] }
      : t
    ));

    setStreaming(true);
    setCurrentAI('');
    /* eslint-disable-next-line react-hooks/purity --
       Date.now() here is inside sendMessage, which only ever runs from a user
       event, never during render. The compiler cannot prove that for a plain
       async function declared in the component body, so it flags the whole
       body as render scope. Timing a request is a legitimate side effect. */
    const startTs = Date.now();

    try {
      let brandCtx = '';
      try {
        brandCtx = JSON.stringify({ ...brandMemory, manual: localStorage.getItem('maa_brand_context') || '' });
      } catch { brandCtx = JSON.stringify(brandMemory); }

      const body: ChatRequest = {
        message: msg, history: active.messages.slice(-10),
        // model_preference deliberately omitted — the server picks the model
        // per role and falls back across providers. A client-supplied id
        // bypasses that, and every id this page used to send was dead.
        brand_context: brandCtx, task_type: taskType,
        session_id: sessionId,
      };

      // Resolve the session token once, outside the retry closure.
      const authHeaders = await getAuthHeaders();
      const res = await withRetry(() =>
        authedFetch(`${BACKEND}/api/chat/message`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify(body),
        })
      );

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({})) as Record<string, unknown>;
        throw new Error(friendlyDetail(errBody.detail, res.status));
      }

      if (!res.body) throw new Error('No stream body received');

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let full = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value).split('\n').filter(l => l.startsWith('data: '))) {
          const json = line.replace('data: ', '').trim();
          if (json === '[DONE]') break;
          try {
            const p = JSON.parse(json);
            if (p.content) { full += p.content; setCurrentAI(full); }
            if (p.error)   throw new Error(p.error);
          } catch (parseErr) {
            if (parseErr instanceof SyntaxError) continue; // malformed SSE frame — skip
            throw parseErr;
          }
        }
      }

      if (!full) throw new Error('Empty response from AI — the model may be overloaded, please retry.');

      const safe = await checkSafety(full);
      const aiMsg: Message = {
        role: 'assistant', content: safe,
        // Stamp the ROUTE, not a model name we did not choose and cannot verify.
        ts: new Date().toLocaleTimeString('en-US', { hour12: false }), model: route,
      };
      setThreads(prev => prev.map(t => t.id === activeId ? { ...t, messages: [...t.messages, aiMsg] } : t));
      setCurrentAI('');

      logTelemetry({ event: 'chat_response', route, task_type: taskType,
        /* eslint-disable-next-line react-hooks/purity --
           Date.now() here is inside sendMessage, which only ever runs from a user
           event, never during render. The compiler cannot prove that for a plain
           async function declared in the component body, so it flags the whole
           body as render scope. Timing a request is a legitimate side effect. */
        latency_ms: Date.now() - startTs, tokens_approx: Math.round(safe.length / 4) });

      speakText(safe);

    } catch (err: unknown) {
      const msg = friendlyError(err);
      // Show as a banner so the user can't miss it
      setBackendError(msg);
      // Also add as chat message so context is preserved
      const errMsg: Message = {
        role: 'assistant', content: `⚠️ ${msg}`,
        ts: new Date().toLocaleTimeString('en-US', { hour12: false }),
      };
      setThreads(prev => prev.map(t => t.id === activeId ? { ...t, messages: [...t.messages, errMsg] } : t));
      setCurrentAI('');
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  };

  // ── Thread management ──────────────────────────────────────────────────────
  const newThread = () => {
    const id = Date.now().toString();
    setThreads(prev => [...prev, { id, title: 'New Session', messages: [] }]);
    setActiveId(id);
  };
  const deleteThread = (id: string) => {
    // Deleting the only session leaves an empty one in its place.
    const rest = threads.filter(t => t.id !== id);
    const next = rest.length ? rest : [{ id: Date.now().toString(), title: 'New Session', messages: [] }];
    setThreads(next);
    if (activeId === id) setActiveId(next[0].id);
  };

  const modelLabel = ROUTE_LABELS[activeModel] ?? activeModel;

  // Presentation-only: which assistant turn has its routing trace expanded.
  // No backend involvement — purely a disclosure toggle over data already held.
  const contextSources = Object.entries(brandMemory)
    .filter(([, v]) => typeof v === 'string' && v.trim().length > 0) as [string, string][];
  const hasBrandMemory = contextSources.length > 0;

  // ── Render ─────────────────────────────────────────────────────────────────
  // SCROLL OWNERSHIP: the dashboard group layout is overflow-hidden. This root
  // fills that box (h-full min-h-0) and does NOT scroll — the message list and
  // the two rails own their own scroll via overflow-y-auto + min-h-0.
  return (
    <div className="flex h-full min-h-0 w-full gap-4 overflow-hidden bg-maa-bg p-4 font-sora maa-lg:gap-3 maa-md:flex-col maa-md:overflow-y-auto">

      {/* ── Thread rail ───────────────────────────────────────────────────── */}
      <aside className="flex w-64 min-h-0 shrink-0 flex-col rounded-maa-card border border-maa bg-maa-panel maa-lg:w-56 maa-md:w-full maa-md:shrink">

        <div className="flex shrink-0 items-center justify-between border-b border-maa px-4 py-3">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-55">Sessions</h2>
          <button
            onClick={newThread}
            aria-label="Start new session"
            className="maa-ghost inline-flex h-7 w-7 items-center justify-center rounded-maa-control"
          >
            <Plus size={13} aria-hidden="true" />
          </button>
        </div>

        {/* Thread list — scrolls independently */}
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {threads.map(t => (
            <div key={t.id} onClick={() => setActiveId(t.id)} role="button" tabIndex={0}
              aria-selected={t.id === activeId} onKeyDown={e => e.key === 'Enter' && setActiveId(t.id)}
              className={`group flex cursor-pointer items-center justify-between gap-2 rounded-maa-control border px-3 py-2.5 font-mono text-[11px] transition-colors ${
                t.id === activeId
                  ? 'border-maa-accent bg-[rgba(232,176,75,0.10)] text-maa-accent-label'
                  : 'border-transparent text-maa-45 hover:border-maa hover:text-maa-72'
              }`}>
              <span className="flex-1 truncate">{t.title}</span>
              {(threads.length > 1 || t.messages.length > 0) && (
                <button onClick={e => { e.stopPropagation(); deleteThread(t.id); }}
                  aria-label={`Delete session: ${t.title}`}
                  className="shrink-0 text-maa-38 opacity-0 transition-opacity hover:text-maa-warning group-hover:opacity-100">
                  <Trash2 size={11} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Quick commands */}
        <div className="shrink-0 border-t border-maa p-4">
          <p className="mb-2.5 font-mono text-[9px] uppercase tracking-[0.18em] text-maa-38">Quick Commands</p>
          <div className="space-y-2">
            {SUGGESTED.slice(0, 2).map((s, i) => (
              <button key={i} onClick={() => sendMessage(s)}
                className="w-full rounded-maa-control border border-maa bg-maa-cell px-3 py-2 text-left text-[10px] leading-relaxed text-maa-45 transition-colors hover:text-maa-72">
                {s}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* ── Conversation column ───────────────────────────────────────────── */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-maa-card border border-maa bg-maa-panel maa-md:h-[78vh] maa-md:min-h-[460px] maa-md:flex-none">

        {/* Header */}
        <div className="shrink-0 border-b border-maa px-5 py-4">
          <ScreenHeader
            system="ADVISOR"
            route="/chat"
            title={active.title || 'New Session'}
            status={{ text: streaming ? 'STREAMING' : 'READY', tone: streaming ? 'warning' : 'success' }}
            showLanguageToggle={false}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {/* Badges reflect REAL local state only. The design's PARAKEET ASR /
                MAGPIE TTS model names are not verifiable from this app's
                /api/voice/* contract, so they are not claimed here. */}
            <button onClick={() => setVoiceInput(v => !v)} aria-pressed={voiceInput}
              aria-label={voiceInput ? 'Disable voice input' : 'Enable voice input'}
              className={`inline-flex items-center gap-1.5 rounded-maa-chip border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] transition-colors ${
                voiceInput ? 'maa-on border-maa-accent text-maa-accent-label' : 'border-maa text-maa-45'
              }`}>
              {voiceInput ? <Mic size={10} aria-hidden="true" /> : <MicOff size={10} aria-hidden="true" />} Voice In
            </button>
            <button onClick={() => setVoiceOutput(v => !v)} aria-pressed={voiceOutput}
              aria-label={voiceOutput ? 'Disable voice output' : 'Enable voice output'}
              className={`inline-flex items-center gap-1.5 rounded-maa-chip border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] transition-colors ${
                voiceOutput ? 'maa-on border-maa-accent text-maa-accent-label' : 'border-maa text-maa-45'
              }`}>
              {voiceOutput ? <Volume2 size={10} aria-hidden="true" /> : <VolumeX size={10} aria-hidden="true" />} Voice Out
            </button>
            <span className={`inline-flex items-center gap-1.5 rounded-maa-chip border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] ${
              hasBrandMemory ? 'border-maa-accent text-maa-accent-label' : 'border-maa text-maa-45'
            }`}>
              <Brain size={10} aria-hidden="true" /> Memory {hasBrandMemory ? 'On' : 'Off'}
            </span>
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">{modelLabel}</span>
          </div>
        </div>

        {/* Error banner — shown when backend fails */}
        {backendError && (
          <div className="mx-4 mt-3 flex shrink-0 items-start gap-3 rounded-maa-control border border-maa-accent bg-[rgba(232,176,75,0.08)] px-4 py-3">
            {backendError.includes('offline') || backendError.includes('Cannot reach')
              ? <WifiOff size={13} className="mt-0.5 shrink-0 text-maa-warning" aria-hidden="true" />
              : <AlertCircle size={13} className="mt-0.5 shrink-0 text-maa-warning" aria-hidden="true" />}
            <p className="flex-1 text-[11px] leading-relaxed text-maa-72">{backendError}</p>
            <button onClick={() => setBackendError(null)} aria-label="Dismiss error"
              className="shrink-0 text-maa-38 hover:text-maa-72">
              <span aria-hidden="true" className="text-[11px]">✕</span>
            </button>
          </div>
        )}

        {/* Messages — ONLY this div scrolls */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6" role="log" aria-live="polite" aria-label="Chat messages">

          {/* Empty state */}
          {active.messages.length === 0 && !streaming && (
            <div className="flex h-full flex-col items-center justify-center gap-6">
              <div className="flex h-14 w-14 items-center justify-center rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.08)]">
                <Sparkles size={24} className="text-maa-accent-label" aria-hidden="true" />
              </div>
              <div className="text-center">
                <p className="font-sora text-lg text-white">Brief the advisor.</p>
                <p className="mt-1 text-sm text-maa-45">It answers with its reasoning, not just an answer.</p>
              </div>
              <div className="grid w-full max-w-xl grid-cols-2 gap-3 maa-sm:grid-cols-1">
                {SUGGESTED.map((s, i) => (
                  <button key={i} onClick={() => sendMessage(s)}
                    className="rounded-maa-control border border-maa bg-maa-cell px-4 py-3 text-left text-xs leading-relaxed text-maa-55 transition-colors hover:border-maa-accent hover:text-maa-72">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Messages */}
          {active.messages.map((m, i) => (
            <div key={i} className={`flex max-w-3xl gap-3 ${m.role === 'user' ? 'ml-auto flex-row-reverse' : ''}`}>
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                m.role === 'user' ? 'border-maa bg-[rgba(255,255,255,0.06)]' : 'border-maa-accent bg-[rgba(232,176,75,0.08)]'
              }`}>
                {m.role === 'user'
                  ? <User size={13} className="text-maa-62" aria-hidden="true" />
                  : <Sparkles size={13} className="text-maa-accent-label" aria-hidden="true" />}
              </div>

              <div className={`flex min-w-0 flex-col gap-1.5 ${m.role === 'user' ? 'items-end' : ''}`}>
                {m.role === 'assistant' && (
                  <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-maa-accent-label">
                    Answer · With Reasoning
                  </p>
                )}
                <div
                  className={`rounded-maa-card border px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'border-maa bg-[rgba(255,255,255,0.06)] text-white'
                      : 'border-maa-accent bg-[rgba(232,176,75,0.06)] text-maa-72'
                  }`}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {m.role === 'user'
                    ? <span style={{ whiteSpace: 'pre-wrap' }}>{m.content}</span>
                    : <Markdown>{m.content}</Markdown>}
                </div>

                {m.role === 'assistant' && (
                  <>
                    {/* Evidence footnote — the design shows cited sources here.
                        No evidence/citation field exists on this app's chat
                        response, so the line is disclosed, not fabricated. */}
                    <p className="flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                      Evidence <FigureNote kind="not-connected" />
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <MaaButton href="/strategy-engine" variant="ghost" size="sm">
                        Turn into a decision
                      </MaaButton>
                      <MaaButton
                        variant="ghost"
                        size="sm"
                        aria-expanded={openTrace === i}
                        onClick={() => setOpenTrace(openTrace === i ? null : i)}
                      >
                        {openTrace === i ? 'Hide the traces' : 'Show the traces'}
                      </MaaButton>
                    </div>
                    {openTrace === i && (
                      <div className="rounded-maa-control border border-maa bg-maa-cell px-3 py-2 font-mono text-[10px] text-maa-55">
                        <p>Route · {m.model ? (ROUTE_LABELS[m.model] ?? m.model) : <NotComputed />}</p>
                        <p>Turn at · {m.ts || <NotComputed />}</p>
                      </div>
                    )}
                  </>
                )}

                <span className="font-mono text-[9px] text-maa-38">{m.ts}</span>
              </div>
            </div>
          ))}

          {/* Streaming bubble */}
          {streaming && (
            <div className="flex max-w-3xl gap-3" aria-label="AI is responding">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-maa-accent bg-[rgba(232,176,75,0.08)]">
                <Loader size={13} className="animate-spin text-maa-accent-label" aria-hidden="true" />
              </div>
              <div className="max-w-2xl rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.06)] px-4 py-3 text-sm leading-relaxed text-maa-72" style={{ overflowWrap: 'anywhere' }}>
                {currentAI ? <Markdown>{currentAI}</Markdown> : (
                  <span className="flex gap-1">
                    {[0, 1, 2].map(i => (
                      <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-maa-accent"
                        style={{ animationDelay: `${i * 0.15}s` }} />
                    ))}
                  </span>
                )}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input bar */}
        <div className="shrink-0 border-t border-maa p-4">
          <div className="flex items-center gap-3 rounded-maa-control border border-maa bg-maa-cell px-4 py-2 focus-within:border-maa-accent">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault(); // prevent form submit / page scroll
                  sendMessage();
                }
              }}
              placeholder="Brief by text, or hold to speak"
              disabled={streaming}
              aria-label="Message input"
              className="flex-1 bg-transparent font-mono text-sm text-white outline-none placeholder:text-maa-38 disabled:opacity-50"
            />
            {/* VOICE — real: MediaRecorder + POST /api/voice/transcribe.
                Only rendered once the user enables voice input, as before. */}
            {voiceInput && (
              <button onClick={toggleRecording} disabled={streaming}
                aria-label={isRecording ? 'Stop recording' : 'Start voice recording'} aria-pressed={isRecording}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors disabled:opacity-40 ${
                  isRecording ? 'maa-pulse border-maa-accent bg-[rgba(232,176,75,0.20)] text-maa-accent-label' : 'border-maa text-maa-55 hover:text-maa-72'
                }`}>
                <Mic size={14} aria-hidden="true" />
              </button>
            )}
            <button disabled={streaming || !input.trim()} onClick={() => sendMessage()} aria-label="Send message"
              className="maa-cta inline-flex h-9 w-9 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-40">
              <Send size={14} aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 text-center font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
            {modelOverride ? `${ROUTE_LABELS[modelOverride] ?? modelOverride} \u00b7 routed` : 'Auto-routing by task type'}
          </p>
        </div>
      </section>

      {/* ── Right rail ────────────────────────────────────────────────────── */}
      <aside className="flex w-72 min-h-0 shrink-0 flex-col gap-4 overflow-y-auto maa-lg:w-60 maa-md:w-full maa-md:shrink">

        {/* Context In This Answer — REAL brand memory from BrandContextProvider */}
        <div className="rounded-maa-card border border-maa bg-maa-panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-55">Context In This Answer</p>
          <div className="mt-3 space-y-2">
            {contextSources.length > 0 ? (
              contextSources.map(([k, v]) => (
                <div key={k} className="rounded-maa-control border border-maa bg-maa-cell px-3 py-2">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">{k.replace(/_/g, ' ')}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-maa-62">{v}</p>
                </div>
              ))
            ) : (
              <p className="text-[11px] text-maa-45">
                No brand memory loaded for this session. <NotComputed />
              </p>
            )}
          </div>
        </div>

        {/* Routing For This Turn — REAL model routing state */}
        <div className="rounded-maa-card border border-maa bg-maa-panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-55">Routing For This Turn</p>
          <div className="relative mt-3">
            <button onClick={() => setShowModelMenu(v => !v)} aria-expanded={showModelMenu}
              aria-haspopup="listbox" aria-label="Select AI model"
              className="flex w-full items-center justify-between gap-2 rounded-maa-control border border-maa bg-maa-cell px-3 py-2 font-mono text-[10px] text-maa-62">
              <span className="truncate">{modelOverride ? ROUTE_LABELS[modelOverride] ?? modelOverride : 'Auto-route'}</span>
              <ChevronDown size={10} aria-hidden="true" className={`ml-1 shrink-0 transition-transform ${showModelMenu ? 'rotate-180' : ''}`} />
            </button>
            {showModelMenu && (
              <div role="listbox" aria-label="Model options"
                className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-maa-control border border-maa bg-maa-bg">
                <button role="option" aria-selected={modelOverride === null}
                  onClick={() => { setModelOverride(null); setShowModelMenu(false); }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[10px] text-maa-62 hover:bg-maa-cell">
                  <Zap size={9} aria-hidden="true" className="text-maa-accent-label" /> Auto-route (recommended)
                </button>
                {Object.entries(ROUTE_LABELS).map(([m, label]) => (
                  <button key={m} role="option" aria-selected={modelOverride === m}
                    onClick={() => { setModelOverride(m); setShowModelMenu(false); }}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[10px] hover:bg-maa-cell ${
                      modelOverride === m ? 'text-maa-accent-label' : 'text-maa-55'
                    }`}>
                    <Brain size={9} aria-hidden="true" /> {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <ul className="mt-3 space-y-2">
            {Object.entries(ROUTE_LABELS).map(([m, label]) => {
              const [name, role] = label.split(' · ');
              const isActive = m === activeModel;
              return (
                <li key={m} className={`rounded-maa-control border px-3 py-2 ${
                  isActive ? 'border-maa-accent bg-[rgba(232,176,75,0.06)]' : 'border-maa bg-maa-cell'
                }`}>
                  <p className={`font-mono text-[10px] ${isActive ? 'text-maa-accent-label' : 'text-maa-62'}`}>{name}</p>
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                    {role ?? 'Model'}{isActive ? ' · Selected' : ''}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
            Routing is chosen client-side by task type.
          </p>
        </div>
      </aside>
    </div>
  );
}
