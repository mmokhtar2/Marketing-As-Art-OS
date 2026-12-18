'use client';

import { EmptyState } from '@/components/maa/FigureNote';
import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
import React, { useEffect, useState } from 'react';
import { DollarSign, PieChart, TrendingUp, Layers, MousePointer2, Menu } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';
import { useOwnedBrand } from '@/hooks/useOwnedBrand';

const BACKEND_URL = MAA_CONSTANTS.BACKEND_URL;

interface ChannelAttribution {
  spend: number;
  revenue: number;
  roas: number;
}

type FetchState = 'loading' | 'ok' | 'no_data' | 'error';

interface StoreSummary {
  provider: string;
  store?: string | null;
  status: 'ok' | 'needs_reconnect' | 'error';
  message?: string;
  orders?: number;
  revenue?: number;
  currency?: string | null;
  average_order_value?: number | null;
  truncated?: boolean;
}

export default function RevenueAttribution() {
  const [state, setState] = useState<FetchState>('loading');
  const [attribution, setAttribution] = useState<Record<string, ChannelAttribution>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [stores, setStores] = useState<StoreSummary[] | 'loading' | 'error'>('loading');

  // MISSING PARAMETER FIX (2026-09-21). This called
  // /api/zone/revenue/attribution with NO brand_id and got HTTP 422 on every
  // load — the page always rendered "Revenue attribution unavailable".
  // Confirmed live in the browser.
  //
  // brand_id is REQUIRED on the live handler. main.py has a copy where it is
  // optional, but that copy is unreachable: the zone router is included before
  // main.py's route definitions, so for this path THE ROUTER WINS (see the
  // ROUTE SHADOWING note in main.py). Reading the optional signature and
  // assuming it applied is exactly the trap that note exists to prevent.
  //
  // useOwnedBrand resolves the caller's real brand from GET /api/brands. It
  // deliberately has no fallback id, so a user who owns no brand gets a stated
  // reason rather than a 404 from a placeholder.
  const { brandId, loading: brandLoading, error: brandError } = useOwnedBrand();

  useEffect(() => {
    if (brandLoading) return;
    if (brandError || !brandId) {
      setErrorMessage(brandError ?? 'No brand is associated with this account yet.');
      setState('error');
      return;
    }
    let cancelled = false;
    authedFetch(`${BACKEND_URL}/api/zone/revenue/attribution?brand_id=${encodeURIComponent(brandId)}`, { signal: AbortSignal.timeout(20000) })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.status === 'ok') {
          setAttribution(data.attribution || {});
          setState('ok');
        } else if (data.status === 'no_data') {
          setAttribution({});
          setState('no_data');
        } else {
          setErrorMessage(friendlyMessage(null));
          setState('error');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(friendlyMessage(err));
        setState('error');
      });
    return () => { cancelled = true; };
  }, [brandId, brandLoading, brandError]);

  useEffect(() => {
    let cancelled = false;
    authedFetch(`${BACKEND_URL}/api/integrations/commerce/summary?days=30`, { signal: AbortSignal.timeout(20000) })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) { setStores('error'); return; }
        const body = (await res.json()) as { stores?: StoreSummary[] };
        setStores(body.stores ?? []);
      })
      .catch(() => { if (!cancelled) setStores('error'); });
    return () => { cancelled = true; };
  }, []);

  const entries: [string, ChannelAttribution][] = Object.entries(attribution);
  const channels = entries.map(([channel, v]) => ({
    channel,
    rev: `$${(v.revenue / 1000).toFixed(0)}K`,
    spend: v.spend,
    roas: v.roas,
  }));
  const totalRevenue: number = entries.reduce((sum, [, v]) => sum + (v.revenue || 0), 0);
  const totalSpend: number = entries.reduce((sum, [, v]) => sum + (v.spend || 0), 0);
  const blendedRoas: number = totalSpend > 0 ? (totalRevenue / totalSpend) : 0;
  const maxRevenue: number = Math.max(1, ...entries.map(([, v]) => v.revenue || 0));

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Violet-Void', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      {/* Background - Full frame cover */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/24.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#8B5CF6]" />
        </div>
      </div>

      {/* Content Layer - Centered with padding for sidebar */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="flex flex-col w-full max-w-[1600px] mx-auto gap-8 px-8 pt-20 pb-8">

            {/* HEADER SECTION - Centered Title */}
            <div className="flex flex-col items-center border-b border-white/20 pb-6">
              <h1 className="text-4xl font-black tracking-widest uppercase italic flex items-center gap-4 text-[#F8FAFC]">
                <DollarSign className="text-[#8B5CF6]" size={36}/> Revenue Attribution
              </h1>
              <div className="text-center mt-3">
                {state === 'loading' && (
                  <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-2 animate-pulse"><div className="h-3 w-2/3 rounded bg-white/10" /><div className="h-3 w-1/2 rounded bg-white/10" /><div className="h-3 w-3/4 rounded bg-white/10" /></div>
                )}
                {state === 'ok' && (
                  <>
                    <div className="text-3xl font-black italic text-[#F8FAFC]">
                      ${totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] font-mono text-[#8B5CF6] uppercase tracking-widest">Total Attributed · Live</div>
                  </>
                )}
                {state === 'no_data' && (
                  <div className="text-sm font-mono text-[#F5F3FF]/50 uppercase tracking-widest">No campaign revenue recorded yet <EmptyState href="/campaigns" action="Start a campaign" /></div>
                )}
                {state === 'error' && (
                  <div className="text-sm font-mono text-red-400 uppercase tracking-widest">Revenue could not be loaded. {errorMessage}</div>
                )}
                {state === 'error' && (
                  <RetryButton onRetry={() => window.location.reload()} />
                )}
              </div>
            </div>

            <div className="grid grid-cols-12 gap-8">
              {/* Channel Efficiency Matrix */}
              <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-3xl p-8">
                <h3 className="text-xs font-black uppercase tracking-widest text-[#F5F3FF]/70 mb-8">Channel Efficiency Matrix</h3>
                {state === 'loading' && (
                  <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-2 animate-pulse"><div className="h-3 w-2/3 rounded bg-white/10" /><div className="h-3 w-1/2 rounded bg-white/10" /><div className="h-3 w-3/4 rounded bg-white/10" /></div>
                )}
                {state === 'no_data' && (
                  <div className="text-xs font-mono text-[#F5F3FF]/40">No channel revenue has been recorded for this brand yet. Data will appear here once campaigns start reporting spend and revenue.</div>
                )}
                {state === 'error' && (
                  <div className="text-xs font-mono text-red-400/80">Could not load channel attribution: {errorMessage}</div>
                )}
                {state === 'ok' && channels.length === 0 && (
                  <div className="text-xs font-mono text-[#F5F3FF]/40">Nothing here yet</div>
                )}
                {state === 'ok' && channels.length > 0 && (
                  <div className="space-y-6">
                    {channels.map((c, i) => (
                      <div key={i} className="space-y-2">
                        <div className="flex justify-between text-xs font-black uppercase">
                          <span className="text-[#F8FAFC]">{c.channel}</span>
                          <span className="text-[#F5F3FF]/60">{c.rev} · ROAS {c.roas}x</span>
                        </div>
                        <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#8B5CF6] transition-all duration-1000 rounded-full"
                            style={{ width: `${Math.round(((attribution[c.channel]?.revenue || 0) / maxRevenue) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Side Cards */}
              <div className="col-span-12 lg:col-span-4 flex flex-col gap-6">
                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8 flex-1">
                  <h3 className="text-[10px] font-black text-[#8B5CF6] uppercase tracking-widest mb-5">ROAS Optimization</h3>
                  {state === 'ok' && totalSpend > 0 ? (
                    <>
                      <div className="text-5xl font-black italic text-[#F8FAFC] mb-2">{blendedRoas.toFixed(1)}<span className="text-xl text-[#F5F3FF]/40">x</span></div>
                      <p className="text-xs text-[#F5F3FF]/60 leading-relaxed font-mono italic">Blended return on advertising spend across all reporting channels.</p>
                    </>
                  ) : (
                    <div className="text-sm font-mono text-[#F5F3FF]/40 uppercase">Nothing here yet</div>
                  )}
                </div>

{/* Store sales: read live from the connected Shopify / WooCommerce
                    store. Replaced a "Generate Detailed Attribution Report"
                    card that had no action behind it. */}
                <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-8">
                  <h3 className="text-[10px] font-black text-[#8B5CF6] uppercase tracking-widest mb-5">Store sales · last 30 days</h3>
                  {stores === 'loading' && <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-2 animate-pulse"><div className="h-3 w-2/3 rounded bg-white/10" /><div className="h-3 w-1/2 rounded bg-white/10" /><div className="h-3 w-3/4 rounded bg-white/10" /></div>}
                  {stores === 'error' && <div className="text-xs font-mono text-red-400/80">Store sales could not be loaded.</div>}
                  {Array.isArray(stores) && stores.length === 0 && (
                    <div className="text-xs font-mono text-[#F5F3FF]/40 leading-relaxed">
                      Connect Shopify or WooCommerce in{' '}
                      <a href="/ecosystem-connect" className="underline">Ecosystem Connect</a> to see orders and revenue here.
                    </div>
                  )}
                  {Array.isArray(stores) && stores.map((s) => (
                    <div key={s.provider} className="mb-4 last:mb-0">
                      <div className="text-[10px] font-mono uppercase tracking-widest text-[#F5F3FF]/50">{s.store || s.provider}</div>
                      {s.status === 'ok' ? (
                        <>
                          <div className="text-3xl font-black italic text-[#F8FAFC]">
                            {(s.revenue ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} <span className="text-sm text-[#F5F3FF]/40">{s.currency ?? ''}</span>
                          </div>
                          <div className="text-xs font-mono text-[#F5F3FF]/60">
                            {s.orders} orders{s.average_order_value !== null && s.average_order_value !== undefined ? ` · avg ${s.average_order_value}` : ''}
                            {s.truncated ? ' · partial: store has more orders than were read' : ''}
                          </div>
                        </>
                      ) : (
                        <div className="text-xs font-mono text-red-400/80">{s.message}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
