'use client';
import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
/**
 * WhatsApp Inbox — Meta WhatsApp Business API
 * Phone Number ID : 1130281840172135
 * WABA ID        : 1883731068950523
 *
 * Backend endpoints (all require x-maa-access-key header):
 *   GET  /api/whatsapp/conversations          — list threads
 *   GET  /api/whatsapp/conversations/{id}     — messages in thread
 *   POST /api/whatsapp/send                   — send message
 *   GET  /api/whatsapp/stats                  — aggregate stats
 *
 * Realtime: Supabase channel 'whatsapp-inbox' for incoming messages.
 *
 * UI MIGRATION NOTE (visual only — no functional change):
 *  - Restyled to the MAA design system (`PIPELINE SYSTEM · /whatsapp`) as a
 *    three-column screen: thread list · active thread · Extracted panel.
 *  - The page's own decorative fixed sidebar column and the `fixed inset-0`
 *    scale(0.78) wrapper were removed; the real sidebar comes from the
 *    (dashboard) group layout and this page now owns its scroll.
 *  - TRUTHFULNESS: there is no commitment/product/geo/value extraction
 *    endpoint in this codebase (the WhatsApp API surface above is the whole
 *    contract), so the Extracted panel and Recommended Next Move render
 *    NotComputed + a NOT COMPUTED disclosure rather than inventing values.
 *  - Every fetch (URL, method, headers incl. x-maa-access-key, body keys),
 *    the optimistic-send + failure-marking logic, the Supabase realtime
 *    channel, search filtering and all state are carried over verbatim.
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { MessageSquare, Send, Phone, Search, CheckCheck } from 'lucide-react';
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';
import { ScreenHeader, MaaCard, FigureNote, NotComputed } from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;
const ACCESS_KEY = MAA_CONSTANTS.MAA_ACCESS_KEY;

// ── Types ─────────────────────────────────────────────────────────────────────
interface WaContact {
  id: string;
  name: string;
  phone: string;
  last_message: string;
  last_message_at: string;
  unread: number;
  status: 'open' | 'resolved' | 'pending';
  ai_sentiment?: 'positive' | 'neutral' | 'negative';
}

interface WaMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  body: string;
  sent_at: string;
  status?: 'sent' | 'delivered' | 'read' | 'failed';
}

interface WaStats {
  total_conversations: number;
  open: number;
  resolved: number;
  avg_response_time_min: number | null;
  messages_today: number;
}

function formatTime(iso: string) {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
  if (diff < 86400000) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** Presentation-only: Arabic message bodies render RTL in the Arabic face. */
const ARABIC_RE = /[؀-ۿ]/;
function isArabic(text: string) {
  return ARABIC_RE.test(text || '');
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function WhatsAppInbox() {
  const [contacts, setContacts]         = useState<WaContact[]>([]);
  const [activeContact, setActiveContact] = useState<WaContact | null>(null);
  const [messages, setMessages]         = useState<WaMessage[]>([]);
  const [stats, setStats]               = useState<WaStats | null>(null);
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending]           = useState(false);
  const [search, setSearch]             = useState('');
  const [loading, setLoading]           = useState(true);
  const [connected, setConnected]       = useState(false);
  const [loadError, setLoadError]       = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // ── Fetch conversations ──────────────────────────────────────────────────
  const fetchConversations = useCallback(async () => {
    try {
      const res = await authedFetch(`${BACKEND}/api/whatsapp/conversations`, {
        headers: { 'x-maa-access-key': ACCESS_KEY },
      });
      if (res.ok) {
        const d = await res.json();
        setContacts(d.conversations || []);
        setConnected(true);
        setLoadError(null);
        setLoading(false);
        return;
      }
      setLoadError(friendlyMessage(null));
    } catch {
      setLoadError('Unable to reach WhatsApp backend');
    }
    setContacts([]);
    setConnected(false);
    setLoading(false);
  }, []);

  // ── Fetch stats ──────────────────────────────────────────────────────────
  const fetchStats = useCallback(async () => {
    try {
      const res = await authedFetch(`${BACKEND}/api/whatsapp/stats`, {
        headers: { 'x-maa-access-key': ACCESS_KEY },
      });
      if (res.ok) { const d = await res.json(); setStats(d); }
    } catch { /* silent */ }
  }, []);

  // ── Fetch messages for selected contact ─────────────────────────────────
  const fetchMessages = useCallback(async (contactId: string) => {
    try {
      const res = await authedFetch(`${BACKEND}/api/whatsapp/conversations/${contactId}`, {
        headers: { 'x-maa-access-key': ACCESS_KEY },
      });
      if (res.ok) {
        const d = await res.json();
        setMessages(d.messages || []);
        return;
      }
    } catch { /* silent */ }
    setMessages([]);
  }, []);

  useEffect(() => {
    fetchConversations();
    fetchStats();
  }, [fetchConversations, fetchStats]);

  useEffect(() => {
    if (activeContact) fetchMessages(activeContact.id);
  }, [activeContact, fetchMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── Supabase Realtime for new incoming messages ──────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel('whatsapp-inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'whatsapp_messages' }, payload => {
        const msg = payload.new as WaMessage & { conversation_id: string };
        if (activeContact && msg.conversation_id === activeContact.id) {
          setMessages(prev => [...prev, msg]);
        }
        setContacts(prev =>
          prev.map(c => c.id === msg.conversation_id
            ? { ...c, last_message: msg.body, last_message_at: msg.sent_at, unread: c.unread + (msg.direction === 'inbound' ? 1 : 0) }
            : c
          )
        );
      })
      .subscribe();
    return () => { channel.unsubscribe(); };
  }, [activeContact]);

  // ── Send message ─────────────────────────────────────────────────────────
  const sendMessage = async () => {
    if (!messageInput.trim() || !activeContact || sending) return;
    setSending(true);
    const optimistic: WaMessage = {
      id: `opt_${Date.now()}`,
      direction: 'outbound',
      body: messageInput,
      sent_at: new Date().toISOString(),
      status: 'sent',
    };
    setMessages(prev => [...prev, optimistic]);
    const outgoingBody = messageInput;
    setMessageInput('');

    // Audit fix (2026-08-17): previously the optimistic message stayed
    // marked "sent" even when the backend call failed outright (network
    // error) or returned a non-2xx status (fetch doesn't throw on
    // 4xx/5xx, and this code never checked res.ok) — the user would see
    // their message as sent when WhatsApp never received it. Now checks
    // res.ok and marks the optimistic message 'failed' on any failure so
    // the UI can show a visible send-failed indicator instead of a false
    // "sent" status.
    try {
      const res = await authedFetch(`${BACKEND}/api/whatsapp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-maa-access-key': ACCESS_KEY },
        body: JSON.stringify({
          to: activeContact.phone,
          body: outgoingBody,
          phone_number_id: '1130281840172135',
        }),
      });
      if (!res.ok) {
        setMessages(prev => prev.map(m => m.id === optimistic.id ? { ...m, status: 'failed' } : m));
      }
    } catch {
      setMessages(prev => prev.map(m => m.id === optimistic.id ? { ...m, status: 'failed' } : m));
    }
    setSending(false);
  };

  const filteredContacts = contacts.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.phone.includes(search)
  );

  const SENTIMENT_COLOR: Record<string, string> = {
    positive: '#10B981',
    neutral:  '#6B7280',
    negative: '#EF4444',
  };

  const STATUS_DOT: Record<string, string> = {
    open:     'bg-[var(--maa-success)]',
    pending:  'bg-[var(--maa-warning)]',
    resolved: 'bg-white/25',
  };

  /**
   * Extracted panel rows. Every value is null because no extraction endpoint
   * exists — do not fill these in with example values from the design.
   */
  const EXTRACTED_ROWS: { label: string; value: string | null }[] = [
    { label: 'Commitment', value: null },
    { label: 'Products', value: null },
    { label: 'Geography', value: null },
    { label: 'Est. value', value: null },
  ];

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg text-white">
      <div className="flex min-h-0 flex-col gap-5 p-6 maa-md:p-4">
        <ScreenHeader
          system="PIPELINE SYSTEM"
          route="/whatsapp"
          title="WhatsApp Inbox"
          status={{
            text: connected
              ? `CONNECTED · ${contacts.length} THREADS`
              : loadError
                ? 'No data yet'
                : 'CONNECTING',
            tone: connected ? 'success' : 'warning',
          }}
        />

        {/* Aggregate stats — live from GET /api/whatsapp/stats */}
        {stats && (
          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-maa-card border border-maa bg-[var(--maa-border)] maa-md:grid-cols-1">
            {[
              { label: 'Awaiting reply', value: String(stats.open) },
              { label: 'Messages today', value: String(stats.messages_today) },
              { label: 'Avg response', value: stats.avg_response_time_min === null ? '—' : `${stats.avg_response_time_min}m` },
            ].map(({ label, value }) => (
              <div key={label} className="bg-maa-cell p-4">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">{label}</p>
                <p className="mt-2 font-sora text-[22px] font-light leading-none text-white">{value}</p>
              </div>
            ))}
          </div>
        )}

        <div className="grid min-h-[560px] grid-cols-[300px_minmax(0,1fr)_300px] gap-4 maa-lg:grid-cols-1">

          {/* Column 1 — thread list */}
          <section className="flex min-h-0 flex-col overflow-hidden rounded-maa-card border border-maa bg-[rgba(255,255,255,0.02)]">
            <div className="border-b border-maa p-4">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Threads
              </h2>
              <label
                htmlFor="wa-search"
                className="mt-3 block font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
              >
                Search contacts
              </label>
              <div className="mt-1.5 flex items-center gap-2 rounded-maa-control border border-maa bg-maa-cell px-3 py-2">
                <Search size={12} className="text-maa-45" aria-hidden="true" />
                <input
                  id="wa-search"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Name or phone…"
                  className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-maa-38"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {loading ? (
                <div className="flex h-32 items-center justify-center text-xs text-maa-38">Loading…</div>
              ) : filteredContacts.length === 0 ? (
                <div className="flex h-32 items-center justify-center px-4 text-center text-xs text-maa-38">
                  {loadError ? <span className="flex flex-col items-center">{`Conversations could not be loaded. ${loadError}`}<RetryButton onRetry={() => void fetchConversations()} /></span> : 'No conversations yet'}
                </div>
              ) : (
                <ul>
                  {filteredContacts.map(contact => (
                    <li key={contact.id}>
                      <button
                        type="button"
                        onClick={() => setActiveContact(contact)}
                        aria-pressed={activeContact?.id === contact.id}
                        className={`maa-focus w-full border-b border-maa px-4 py-3 text-left transition-colors hover:bg-[rgba(255,255,255,0.04)] ${
                          activeContact?.id === contact.id
                            ? 'border-l-2 border-l-[var(--maa-accent)] bg-[rgba(232,176,75,0.08)]'
                            : ''
                        }`}
                      >
                        <span className="mb-1 flex items-start justify-between gap-2">
                          <span className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[contact.status]}`}
                            />
                            <span className="text-[13px] text-white">{contact.name}</span>
                          </span>
                          <span className="font-mono text-[9px] text-maa-38">
                            {formatTime(contact.last_message_at)}
                          </span>
                        </span>
                        <span
                          dir={isArabic(contact.last_message) ? 'rtl' : undefined}
                          className={`block truncate pl-3.5 text-[11px] text-maa-45 ${
                            isArabic(contact.last_message) ? 'font-arabic text-right' : ''
                          }`}
                        >
                          {contact.last_message}
                        </span>
                        <span className="mt-1 flex items-center justify-between pl-3.5">
                          <span className="font-mono text-[9px] text-maa-38">{contact.phone}</span>
                          <span className="flex items-center gap-1">
                            {contact.ai_sentiment && (
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: SENTIMENT_COLOR[contact.ai_sentiment] }}
                                title={`Sentiment: ${contact.ai_sentiment}`}
                              />
                            )}
                            {contact.unread > 0 && (
                              <span className="min-w-[16px] rounded-full bg-[var(--maa-accent)] px-1.5 py-0.5 text-center font-mono text-[9px] text-black">
                                {contact.unread}
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Column 2 — active thread */}
          <section className="flex min-h-0 flex-col overflow-hidden rounded-maa-card border border-maa bg-[rgba(255,255,255,0.02)]">
            {activeContact ? (
              <>
                <div className="flex items-center justify-between border-b border-maa px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-maa-accent bg-[rgba(232,176,75,0.12)] font-sora text-sm text-maa-accent-label"
                    >
                      {activeContact.name[0]}
                    </span>
                    <div>
                      <p className="font-sora text-[15px] text-white">{activeContact.name}</p>
                      <p className="font-mono text-[10px] text-maa-45">{activeContact.phone}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-maa-chip border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] ${
                      activeContact.status === 'open'    ? 'border-maa-accent text-maa-success' :
                      activeContact.status === 'pending' ? 'border-maa text-maa-warning' :
                                                           'border-maa text-maa-45'
                    }`}>
                      {activeContact.status}
                    </span>
                    <Phone size={14} className="text-maa-38" aria-hidden="true" />
                  </div>
                </div>

                {/* Messages */}
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
                  {messages.map(msg => {
                    const ar = isArabic(msg.body);
                    return (
                      <div key={msg.id} className={`flex ${msg.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                        <div
                          dir={ar ? 'rtl' : undefined}
                          className={`max-w-[26rem] rounded-maa-card border px-4 py-2.5 ${
                            msg.direction === 'outbound'
                              ? 'border-maa-accent bg-[rgba(232,176,75,0.10)] text-white'
                              : 'border-maa bg-maa-cell text-maa-72'
                          }`}
                        >
                          <p className={`text-[13px] leading-relaxed ${ar ? 'font-arabic text-right' : ''}`}>
                            {msg.body}
                          </p>
                          <div className="mt-1 flex items-center justify-end gap-1" dir="ltr">
                            <span className="font-mono text-[9px] text-maa-38">{formatTime(msg.sent_at)}</span>
                            {msg.direction === 'outbound' && msg.status === 'read' && (
                              <CheckCheck size={10} className="text-maa-success" aria-label="Read" />
                            )}
                            {msg.direction === 'outbound' && msg.status === 'failed' && (
                              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-warning">
                                Failed
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                {/* Suggested reply / message composer */}
                <div className="border-t border-maa px-5 py-4">
                  <label
                    htmlFor="wa-reply"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55"
                  >
                    Suggested reply
                  </label>
                  <div className="mt-1.5 flex items-end gap-3">
                    <textarea
                      id="wa-reply"
                      value={messageInput}
                      onChange={e => setMessageInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                      placeholder="Type a message… (Enter to send)"
                      rows={2}
                      aria-describedby="wa-reply-hint"
                      className="maa-field flex-1 resize-none px-4 py-3 text-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={sendMessage}
                      disabled={!messageInput.trim() || sending}
                      aria-label="Send message"
                      className="maa-cta maa-focus flex-shrink-0 rounded-maa-control p-3 disabled:opacity-30"
                    >
                      <Send size={18} aria-hidden="true" />
                    </button>
                  </div>
                  <p id="wa-reply-hint" className="mt-2 text-[11px] text-maa-45">
                    Enter sends; Shift+Enter adds a line. Nothing is pre-drafted — there is no
                    reply-suggestion model wired to this inbox.
                  </p>
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 text-maa-38">
                <MessageSquare size={48} aria-hidden="true" />
                <p className="font-mono text-xs uppercase tracking-[0.16em]">
                  Select a conversation to start
                </p>
              </div>
            )}
          </section>

          {/* Column 3 — Extracted + Recommended next move */}
          <aside className="flex flex-col gap-3.5">
            <MaaCard as="section">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Extracted
              </h2>
              <dl className="mt-3 flex flex-col gap-3">
                {EXTRACTED_ROWS.map(row => (
                  <div key={row.label}>
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      {row.label}
                    </dt>
                    <dd className="mt-1 font-sora text-[16px] font-light text-white">
                      {row.value === null ? <NotComputed /> : row.value}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[12px] leading-relaxed text-maa-45">
                No commitment-extraction service is connected to this inbox, so nothing is
                inferred from the thread above.
              </p>
              <div className="mt-2.5">
                <FigureNote kind="not-computed" prefix="EXTRACTION" />
              </div>
            </MaaCard>

            <MaaCard as="section">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recommended next move
              </h2>
              <p className="mt-2.5 text-[13px] leading-relaxed text-maa-55">
                No recommendation model runs against WhatsApp threads yet. Read the thread and
                reply using the composer.
              </p>
              <div className="mt-2.5">
                <FigureNote kind="not-computed" />
              </div>
            </MaaCard>
          </aside>
        </div>
      </div>
    </div>
  );
}
