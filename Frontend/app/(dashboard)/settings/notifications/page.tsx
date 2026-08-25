'use client';

/**
 * Notifications & Alerts settings — Day 4.1.
 * Previously a static mockup (toggles didn't do anything). Now wired to
 * GET/PUT /api/user/notification-prefs, backed by the real notification_prefs
 * table. Toggle state is fetched on mount and every change is persisted
 * immediately (optimistic UI, reverts on failure).
 */
import React, { useEffect, useState } from 'react';
import { Menu, Loader2 } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;
const USER_ID = MAA_CONSTANTS.BRAND_ID;

interface Prefs {
  hot_lead_alerts: boolean;
  campaign_alerts: boolean;
  weekly_summary: boolean;
  channel_email: boolean;
  channel_whatsapp: boolean;
}

const DEFAULT_PREFS: Prefs = {
  hot_lead_alerts: true,
  campaign_alerts: true,
  weekly_summary: true,
  channel_email: true,
  channel_whatsapp: true,
};

function Toggle({ on, onClick, disabled }: { on: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`w-10 h-5 rounded-full flex items-center p-1 border transition-colors ${
        on ? 'bg-[#00D1FF]/30 border-[#00D1FF]/50' : 'bg-white/5 border-white/20'
      } ${disabled ? 'opacity-50 cursor-wait' : 'cursor-pointer'}`}
    >
      <div
        className={`w-4 h-4 rounded-full shadow-lg transition-transform ${
          on ? 'bg-[#00D1FF] translate-x-4' : 'bg-white/40 translate-x-0'
        }`}
      />
    </button>
  );
}

export default function NotificationsPage() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    authedFetch(`${BACKEND}/api/user/notification-prefs?user_id=${USER_ID}`)
      .then((r) => (r.ok ? r.json() : DEFAULT_PREFS))
      .then((data) => setPrefs({ ...DEFAULT_PREFS, ...data }))
      .catch(() => setPrefs(DEFAULT_PREFS))
      .finally(() => setLoading(false));
  }, []);

  const toggle = async (key: keyof Prefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next); // optimistic
    setSaving(key);
    try {
      const res = await authedFetch(`${BACKEND}/api/user/notification-prefs`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: USER_ID, [key]: next[key] }),
      });
      if (!res.ok) throw new Error('save failed');
    } catch {
      setPrefs(prefs); // revert on failure
    } finally {
      setSaving(null);
    }
  };

  const allOn = Object.values(prefs).every(Boolean);
  const toggleAll = async () => {
    const target = !allOn;
    const next: Prefs = {
      hot_lead_alerts: target, campaign_alerts: target, weekly_summary: target,
      channel_email: target, channel_whatsapp: target,
    };
    setPrefs(next);
    setSaving('__all__');
    try {
      await authedFetch(`${BACKEND}/api/user/notification-prefs`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: USER_ID, ...next }),
      });
    } finally {
      setSaving(null);
    }
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Electric-Blue', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)',
      }}
    >
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage:
            "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/15.jpg')",
          backgroundSize: 'cover',
        }}
      />

      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-6xl w-full mx-auto pt-24">
            <div className="bg-white/10 backdrop-blur-[2px] p-8 rounded-2xl border border-white/20">
              <div className="flex justify-between items-center mb-8 border-b border-white/20 pb-6">
                <h1 className="text-3xl font-bold tracking-widest uppercase text-[#00D1FF]">
                  Notifications & Alerts
                </h1>
                <div className="flex items-center space-x-3 bg-white/10 px-4 py-2 rounded-full border border-white/20">
                  <span className="text-sm text-[#E0F7FA]/60">Enable All / Disable All</span>
                  {saving === '__all__' ? (
                    <Loader2 size={16} className="animate-spin text-[#00D1FF]" />
                  ) : (
                    <Toggle on={allOn} onClick={toggleAll} />
                  )}
                </div>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-16 text-[#E0F7FA]/60">
                  <Loader2 size={20} className="animate-spin mr-2" /> Loading preferences...
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  {/* Delivery Channels */}
                  <div className="space-y-4">
                    <h3 className="text-[#E0F7FA]/60 text-sm uppercase tracking-wider mb-4 border-b border-white/20 pb-2">
                      Delivery Channels
                    </h3>
                    {[
                      { key: 'channel_email' as const, name: 'Email Notifications', desc: 'Receive alerts via email' },
                      { key: 'channel_whatsapp' as const, name: 'WhatsApp Alerts', desc: 'Receive alerts via WhatsApp' },
                    ].map((item) => (
                      <div key={item.key} className="flex justify-between items-center">
                        <div>
                          <h4 className="text-[#F8FAFC] text-sm font-medium">{item.name}</h4>
                          <p className="text-xs text-[#E0F7FA]/50">{item.desc}</p>
                        </div>
                        {saving === item.key ? (
                          <Loader2 size={16} className="animate-spin text-[#00D1FF]" />
                        ) : (
                          <Toggle on={prefs[item.key]} onClick={() => toggle(item.key)} />
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Lead & Campaign Alerts */}
                  <div className="space-y-4">
                    <h3 className="text-[#E0F7FA]/60 text-sm uppercase tracking-wider mb-4 border-b border-white/20 pb-2">
                      Lead & Campaign Alerts
                    </h3>
                    {[
                      { key: 'hot_lead_alerts' as const, name: 'Hot lead alerts', desc: 'Score >= 75 leads (WhatsApp)' },
                      { key: 'campaign_alerts' as const, name: 'Campaign alerts', desc: 'Performance drops & milestones' },
                    ].map((item) => (
                      <div key={item.key} className="flex justify-between items-center">
                        <div>
                          <h4 className="text-[#F8FAFC] text-sm font-medium">{item.name}</h4>
                          <p className="text-xs text-[#E0F7FA]/50">{item.desc}</p>
                        </div>
                        {saving === item.key ? (
                          <Loader2 size={16} className="animate-spin text-[#00D1FF]" />
                        ) : (
                          <Toggle on={prefs[item.key]} onClick={() => toggle(item.key)} />
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Summaries */}
                  <div className="space-y-4">
                    <h3 className="text-[#E0F7FA]/60 text-sm uppercase tracking-wider mb-4 border-b border-white/20 pb-2">
                      Summaries
                    </h3>
                    <div className="flex justify-between items-center">
                      <div>
                        <h4 className="text-[#F8FAFC] text-sm font-medium">Weekly summary</h4>
                        <p className="text-xs text-[#E0F7FA]/50">Digest of KPIs and top actions</p>
                      </div>
                      {saving === 'weekly_summary' ? (
                        <Loader2 size={16} className="animate-spin text-[#00D1FF]" />
                      ) : (
                        <Toggle on={prefs.weekly_summary} onClick={() => toggle('weekly_summary')} />
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
