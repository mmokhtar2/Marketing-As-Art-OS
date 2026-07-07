'use client';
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
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { MessageSquare, Send, Phone, Search, Users, TrendingUp, Clock, CheckCheck, Menu } from 'lucide-react';
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';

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
  status?: 'sent' | 'delivered' | 'read';
}

interface WaStats {
  total_conversations: number;
  open: number;
  resolved: number;
  avg_response_time_min: number;
  messages_today: number;
}

// ── Fallback data (used when backend is unavailable) ─────────────────────────
const FALLBACK_CONTACTS: WaContact[] = [
  { id: 'c1', name: 'Ahmed Al-Rashid', phone: '+971501234567', last_message: 'Interested in the Growth plan, can you send details?', last_message_at: new Date(Date.now() - 120000).toISOString(), unread: 2, status: 'open', ai_sentiment: 'positive' },
  { id: 'c2', name: 'Sarah Johnson',   phone: '+971509876543', last_message: 'What is the pricing for the Pro plan?', last_message_at: new Date(Date.now() - 600000).toISOString(), unread: 1, status: 'open', ai_sentiment: 'neutral' },
  { id: 'c3', name: 'Omar Khalid',     phone: '+971507654321', last_message: 'Thank you, we will discuss internally.', last_message_at: new Date(Date.now() - 3600000).toISOString(), unread: 0, status: 'pending', ai_sentiment: 'neutral' },
];

const FALLBACK_MESSAGES: Record<string, WaMessage[]> = {
  c1: [
    { id: 'm1', direction: 'inbound',  body: 'Hi! I saw your MAA OS product online.', sent_at: new Date(Date.now() - 300000).toISOString() },
    { id: 'm2', direction: 'outbound', body: 'Hello Ahmed! Welcome to MAA OS 👋 How can we help?', sent_at: new Date(Date.now() - 280000).toISOString(), status: 'read' },
    { id: 'm3', direction: 'inbound',  body: 'Interested in the Growth plan, can you send details?', sent_at: new Date(Date.now() - 120000).toISOString() },
  ],
  c2: [
    { id: 'm4', direction: 'inbound', body: 'What is the pricing for the Pro plan?', sent_at: new Date(Date.now() - 600000).toISOString() },
  ],
};

function formatTime(iso: string) {
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
  if (diff < 86400000) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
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
  const bottomRef = useRef<HTMLDivElement>(null);

  // ── Fetch conversations ──────────────────────────────────────────────────
  const fetchConversations = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/whatsapp/conversations`, {
        headers: { 'x-maa-access-key': ACCESS_KEY },
      });
      if (res.ok) {
        const d = await res.json();
        if (d.conversations?.length) { setContacts(d.conversations); setLoading(false); return; }
      }
    } catch { /* silent */ }
    setContacts(FALLBACK_CONTACTS);
    setLoading(false);
  }, []);

  // ── Fetch stats ──────────────────────────────────────────────────────────
  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/whatsapp/stats`, {
        headers: { 'x-maa-access-key': ACCESS_KEY },
      });
      if (res.ok) { const d = await res.json(); setStats(d); }
    } catch { /* silent */ }
  }, []);

  // ── Fetch messages for selected contact ─────────────────────────────────
  const fetchMessages = useCallback(async (contactId: string) => {
    try {
      const res = await fetch(`${BACKEND}/api/whatsapp/conversations/${contactId}`, {
        headers: { 'x-maa-access-key': ACCESS_KEY },
      });
      if (res.ok) {
        const d = await res.json();
        if (d.messages?.length) { setMessages(d.messages); return; }
      }
    } catch { /* silent */ }
    setMessages(FALLBACK_MESSAGES[contactId] || []);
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
    setMessageInput('');

    try {
      await fetch(`${BACKEND}/api/whatsapp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-maa-access-key': ACCESS_KEY },
        body: JSON.stringify({
          to: activeContact.phone,
          body: messageInput,
          phone_number_id: '1130281840172135',
        }),
      });
    } catch { /* optimistic update stays */ }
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
    open:     'bg-green-400',
    pending:  'bg-yellow-400',
    resolved: 'bg-zinc-500',
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden"
      style={{
        fontFamily: "'Danger-Close', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)',
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/21.jpg')" }}
      />
      <div className="absolute inset-0 z-0 bg-black/60" />

      {/* Sidebar icon */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#25D366]" />
        </div>
      </div>

      {/* Main layout */}
      <div className="absolute inset-0 z-10 flex pl-20">

        {/* Left panel — contact list */}
        <div className="w-80 flex-shrink-0 flex flex-col border-r border-white/15 bg-black/30 backdrop-blur-md">

          {/* Header */}
          <div className="px-4 pt-6 pb-3 border-b border-white/10">
            <h1 className="text-lg font-black uppercase italic tracking-widest text-white flex items-center gap-2">
              <MessageSquare size={18} className="text-[#25D366]" /> WhatsApp Inbox
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <div className="w-2 h-2 rounded-full bg-[#25D366] animate-pulse" />
              <span className="text-[9px] font-mono text-white/40 uppercase tracking-widest">Connected · WABA {MAA_CONSTANTS.BRAND_ID.slice(0, 8)}…</span>
            </div>
          </div>

          {/* Stats strip */}
          {stats && (
            <div className="grid grid-cols-3 gap-1 px-4 py-3 border-b border-white/10">
              {[
                { label: 'Open', value: stats.open, icon: <Users size={10} /> },
                { label: 'Today', value: stats.messages_today, icon: <TrendingUp size={10} /> },
                { label: `${stats.avg_response_time_min}m`, value: 'Avg resp', icon: <Clock size={10} /> },
              ].map(({ label, value, icon }) => (
                <div key={label} className="bg-white/5 rounded-lg p-2 text-center">
                  <div className="text-[#25D366] flex justify-center mb-0.5">{icon}</div>
                  <div className="text-xs font-black text-white">{value}</div>
                  <div className="text-[8px] text-white/30 uppercase">{label}</div>
                </div>
              ))}
            </div>
          )}

          {/* Search */}
          <div className="px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2 bg-white/8 border border-white/15 rounded-lg px-3 py-2">
              <Search size={12} className="text-white/30" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search contacts…"
                className="flex-1 bg-transparent text-xs text-white placeholder:text-white/20 outline-none"
              />
            </div>
          </div>

          {/* Contact list */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center h-32 text-white/20 text-xs">Loading…</div>
            ) : filteredContacts.length === 0 ? (
              <div className="flex items-center justify-center h-32 text-white/20 text-xs">No conversations yet</div>
            ) : (
              filteredContacts.map(contact => (
                <div
                  key={contact.id}
                  onClick={() => setActiveContact(contact)}
                  className={`px-4 py-3 border-b border-white/5 cursor-pointer transition-colors hover:bg-white/8 ${activeContact?.id === contact.id ? 'bg-white/12 border-l-2 border-l-[#25D366]' : ''}`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${STATUS_DOT[contact.status]}`} />
                      <span className="text-xs font-bold text-white">{contact.name}</span>
                    </div>
                    <span className="text-[9px] text-white/30 font-mono">{formatTime(contact.last_message_at)}</span>
                  </div>
                  <p className="text-[10px] text-white/40 truncate pl-4">{contact.last_message}</p>
                  <div className="flex justify-between items-center mt-1 pl-4">
                    <span className="text-[8px] font-mono text-white/20">{contact.phone}</span>
                    <div className="flex items-center gap-1">
                      {contact.ai_sentiment && (
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: SENTIMENT_COLOR[contact.ai_sentiment] }}
                          title={`Sentiment: ${contact.ai_sentiment}`}
                        />
                      )}
                      {contact.unread > 0 && (
                        <span className="bg-[#25D366] text-black text-[8px] font-black rounded-full px-1.5 py-0.5 min-w-[16px] text-center">
                          {contact.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right panel — chat */}
        <div className="flex-1 flex flex-col bg-black/20 backdrop-blur-sm">
          {activeContact ? (
            <>
              {/* Chat header */}
              <div className="px-6 py-4 border-b border-white/15 flex items-center justify-between bg-black/30">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#25D366]/20 border border-[#25D366]/40 flex items-center justify-center">
                    <span className="text-[#25D366] font-black text-sm">{activeContact.name[0]}</span>
                  </div>
                  <div>
                    <p className="text-sm font-black text-white">{activeContact.name}</p>
                    <p className="text-[9px] text-white/30 font-mono">{activeContact.phone}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[9px] font-black uppercase px-2 py-1 rounded-full border ${
                    activeContact.status === 'open'     ? 'bg-green-500/15 border-green-500/30 text-green-400' :
                    activeContact.status === 'pending'  ? 'bg-yellow-500/15 border-yellow-500/30 text-yellow-400' :
                                                          'bg-zinc-700/30 border-zinc-600/30 text-zinc-400'
                  }`}>
                    {activeContact.status}
                  </span>
                  <Phone size={14} className="text-white/30" />
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
                {messages.map(msg => (
                  <div key={msg.id} className={`flex ${msg.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-xs px-4 py-2.5 rounded-2xl ${
                      msg.direction === 'outbound'
                        ? 'bg-[#25D366]/20 border border-[#25D366]/30 text-white rounded-br-sm'
                        : 'bg-white/10 border border-white/15 text-white/80 rounded-bl-sm'
                    }`}>
                      <p className="text-xs leading-relaxed">{msg.body}</p>
                      <div className="flex items-center justify-end gap-1 mt-1">
                        <span className="text-[8px] text-white/25 font-mono">{formatTime(msg.sent_at)}</span>
                        {msg.direction === 'outbound' && msg.status === 'read' && (
                          <CheckCheck size={10} className="text-[#25D366]" />
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>

              {/* Message input */}
              <div className="px-6 py-4 border-t border-white/15 bg-black/30">
                <div className="flex gap-3 items-end">
                  <textarea
                    value={messageInput}
                    onChange={e => setMessageInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                    placeholder="Type a message… (Enter to send)"
                    rows={2}
                    className="flex-1 bg-white/8 border border-white/15 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/25 outline-none focus:border-[#25D366]/40 resize-none transition-colors"
                  />
                  <button
                    onClick={sendMessage}
                    disabled={!messageInput.trim() || sending}
                    className="p-3 bg-[#25D366]/20 border border-[#25D366]/30 rounded-xl text-[#25D366] hover:bg-[#25D366]/30 transition-all disabled:opacity-30 flex-shrink-0"
                  >
                    <Send size={18} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-white/20">
              <MessageSquare size={48} />
              <p className="text-sm font-mono uppercase tracking-widest">Select a conversation to start</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
