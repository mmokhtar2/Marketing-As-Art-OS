'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle, XCircle, AlertCircle, RefreshCw, ExternalLink, Lock, Unlock, Settings2 } from 'lucide-react';
import { fetchConnectedTiles, type TileState } from '@/lib/connections';
import { PLATFORMS } from '@/lib/platforms';

const INTEGRATIONS = PLATFORMS;

type StatusMap = Record<string, TileState>;

export default function IntegrationsPage() {
  const [statusMap, setStatusMap] = useState<StatusMap>({});
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'CONNECTED' | 'AVAILABLE' | 'ERRORS'>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const allItems = INTEGRATIONS.flatMap(c => c.items);

  const checkStatuses = useCallback(async () => {
    setRefreshing(true);
    setStatusMap({});
    // Each tile shows as soon as its provider answers; none waits for the slowest.
    await fetchConnectedTiles(undefined, (tiles, state) =>
      setStatusMap(prev => ({ ...prev, ...Object.fromEntries(tiles.map(t => [t, state])) })));
    // Tiles with no status endpoint have nothing to wait for.
    setStatusMap(prev => ({
      ...Object.fromEntries(PLATFORMS.flatMap(c => c.items).map(i => [i.id, 'disconnected' as TileState])),
      ...prev,
    }));
    setRefreshing(false);
  }, []);

  useEffect(() => { checkStatuses(); }, [checkStatuses]);

  const getStatus = (id: string, authType: string): TileState | 'coming_soon' | 'loading' => {
    if (authType === 'coming_soon' || authType === 'managed') return 'coming_soon';
    return statusMap[id] ?? 'loading';
  };

  // Filter & search
  const filtered = INTEGRATIONS.map(cat => ({
    ...cat,
    items: cat.items.filter(item => {
      const name = item.name.toLowerCase();
      const q = search.toLowerCase();
      if (q && !name.includes(q) && !item.sub.toLowerCase().includes(q)) return false;
      const st = getStatus(item.id, item.authType);
      if (activeFilter === 'CONNECTED' && st !== 'connected') return false;
      if (activeFilter === 'AVAILABLE' && st !== 'disconnected') return false;
      return true;
    }),
  })).filter(cat => cat.items.length > 0);

  const connectedCount = allItems.filter(i => getStatus(i.id, i.authType) === 'connected').length;
  const disconnectedCount = allItems.filter(i => {
    const st = getStatus(i.id, i.authType);
    return st === 'disconnected';
  }).length;

  function StatusBadge({ id, authType }: { id: string; authType: string }) {
    const st = getStatus(id, authType);
    if (st === 'loading')     return <span className="text-[10px] text-white/30 font-mono animate-pulse">checking…</span>;
    if (st === 'unavailable') return <button type="button" onClick={(e) => { e.stopPropagation(); checkStatuses(); }} className="text-[9px] font-bold uppercase tracking-widest text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2 py-0.5 rounded-full">Unavailable · Retry</button>;
    if (st === 'coming_soon') return <span className="text-[9px] font-bold uppercase tracking-widest text-white/20 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">{authType === 'managed' ? 'Managed setup' : 'Soon'}</span>;
    if (st === 'connected')   return <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-green-400 bg-green-400/10 border border-green-400/30 px-2 py-0.5 rounded-full"><CheckCircle size={8}/> Connected</span>;
    return <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-white/40 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full"><XCircle size={8}/> Connect</span>;
  }

  function AuthTypeBadge({ authType }: { authType: string }) {
    if (authType === 'oauth') return <span className="text-[8px] text-[#8B5CF6]/70 flex items-center gap-0.5"><Unlock size={7}/> OAuth</span>;
    if (authType === 'api_key') return <span className="text-[8px] text-amber-400/70 flex items-center gap-0.5"><Lock size={7}/> API Key</span>;
    return null;
  }

  const goToEcosystem = () => { window.location.href = '/auth/signup/ecosystem-connect'; };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Oceanic', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)',
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/14.jpg')" }}
      />
      <div className="absolute inset-0 z-0 bg-black/55" />

      {/* Main Content */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-5xl w-full mx-auto pt-10">

            {/* Header */}
            <div className="flex justify-between items-center mb-6">
              <div>
                <h1 className="text-3xl font-bold tracking-widest uppercase italic text-white">Integrations</h1>
                <p className="text-[10px] font-mono text-white/30 mt-1 tracking-wider uppercase">
                  {connectedCount} connected · {disconnectedCount} available to connect
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={checkStatuses}
                  disabled={refreshing}
                  className="flex items-center gap-2 px-3 py-2 bg-white/10 border border-white/20 text-white/60 rounded-lg text-[10px] hover:bg-white/20 transition disabled:opacity-40"
                >
                  <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                  Refresh
                </button>
                <button
                  onClick={goToEcosystem}
                  className="flex items-center gap-2 px-4 py-2 bg-[#8B5CF6] border border-[#8B5CF6] text-white rounded-lg text-[10px] font-bold hover:bg-[#7C3AED] transition"
                >
                  <Settings2 size={12} /> Manage Connections
                  <ExternalLink size={10} />
                </button>
                <input
                  type="text"
                  placeholder="Search integrations..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="bg-white/10 border border-white/20 rounded-lg px-4 py-2 text-sm text-white/80 focus:outline-none focus:border-[#8B5CF6]/50 placeholder:text-white/30"
                />
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex space-x-6 border-b border-white/20 pb-0 mb-6 text-sm font-medium tracking-wider">
              {(['ALL', 'CONNECTED', 'AVAILABLE'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveFilter(tab)}
                  className={`pb-3 transition-colors text-[11px] font-bold border-b-2 ${
                    activeFilter === tab
                      ? 'text-[#38BDF8] border-[#38BDF8]'
                      : 'text-white/30 border-transparent hover:text-white/60'
                  }`}
                >
                  {tab}
                  {tab === 'CONNECTED' && ` (${connectedCount})`}
                  {tab === 'AVAILABLE' && ` (${disconnectedCount})`}
                </button>
              ))}
            </div>

            {/* Integration List */}
            <div className="space-y-8">
              {filtered.map(cat => (
                <div key={cat.category}>
                  <h3 className="text-[#E0F2FE]/50 text-xs uppercase tracking-wider mb-3 flex justify-between items-center">
                    {cat.category}
                    <span className="text-[10px] font-mono text-white/20">{cat.items.length} integration{cat.items.length !== 1 ? 's' : ''}</span>
                  </h3>

                  <div className="space-y-2">
                    {cat.items.map(item => {
                      const st = getStatus(item.id, item.authType);
                      const isConnected = st === 'connected';
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between p-4 rounded-xl border transition-colors ${
                            isConnected
                              ? 'bg-green-400/5 border-green-400/20 hover:border-green-400/40'
                              : st === 'coming_soon'
                                ? 'bg-white/3 border-white/8 opacity-50'
                                : 'bg-white/5 border-white/15 hover:border-white/30'
                          }`}
                        >
                          {/* Left: icon + name */}
                          <div className="flex items-center gap-3 w-1/3">
                            <span className="text-xl">{item.icon}</span>
                            <div>
                              <p className="font-semibold text-white text-sm">{item.name}</p>
                              <p className="text-[9px] text-white/30 mt-0.5">{item.sub}</p>
                            </div>
                          </div>

                          {/* Auth type */}
                          <div className="w-1/6">
                            <AuthTypeBadge authType={item.authType} />
                          </div>

                          {/* Status */}
                          <div className="w-1/4 flex items-center">
                            <StatusBadge id={item.id} authType={item.authType} />
                          </div>

                          {/* Action */}
                          <div className="w-1/4 flex justify-end">
                            {st === 'coming_soon' ? (
                              <span className="text-[9px] text-white/20 font-mono uppercase">{item.authType === 'managed' ? 'With our team' : 'Coming Soon'}</span>
                            ) : st === 'connected' ? (
                              <button
                                onClick={goToEcosystem}
                                className="px-3 py-1.5 bg-white/8 border border-white/15 text-white/60 rounded-lg text-[10px] hover:bg-white/15 transition flex items-center gap-1"
                              >
                                Manage <ExternalLink size={9} />
                              </button>
                            ) : (
                              <button
                                onClick={goToEcosystem}
                                className="px-3 py-1.5 bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 text-[#C4B5FD] rounded-lg text-[10px] font-bold hover:bg-[#8B5CF6]/40 transition flex items-center gap-1"
                              >
                                Connect <ExternalLink size={9} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* WhatsApp Inbox CTA */}
            <div className="mt-8 p-5 bg-[#25D366]/10 border border-[#25D366]/30 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-2xl">💬</span>
                <div>
                  <p className="text-sm font-bold text-white">WhatsApp Inbox</p>
                  <p className="text-[10px] text-[#25D366]/80 font-mono mt-0.5">
                    View & reply to customer WhatsApp conversations in real time
                  </p>
                </div>
              </div>
              <a
                href="/whatsapp-inbox"
                className="px-4 py-2 bg-[#25D366] text-black text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-[#22c55e] transition"
              >
                Open Inbox →
              </a>
            </div>

            {/* Meta Business Suite link */}
            <div className="mt-4 p-4 bg-white/5 border border-white/10 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle size={14} className="text-amber-400" />
                <p className="text-[10px] text-white/50 font-mono">
                  Need to reply to WhatsApp from Meta Business Suite?
                </p>
              </div>
              <a
                href="https://business.facebook.com/latest/inbox/all/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-white/10 border border-white/20 text-white/60 text-[9px] font-mono rounded-lg hover:bg-white/20 transition flex items-center gap-1"
              >
                Open Meta Inbox <ExternalLink size={9} />
              </a>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
