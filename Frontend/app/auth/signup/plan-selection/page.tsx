'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Check, Zap, Rocket, Crown, ShieldCheck, Building2 } from 'lucide-react';
import Image from 'next/image';

// ─────────────────────────────────────────────
// DODO PAYMENT LINKS — live product IDs (updated July 2026)
// ─────────────────────────────────────────────
const REDIRECT = 'https://www.marketingasart.art%2Fauth%2Fsignup%2Fpayment-confirm';

const DODO_LINKS = {
  creator:        `https://checkout.dodopayments.com/buy/pdt_0NdrfuhUpC3o2OiXIE8gC?quantity=1&redirect_url=${REDIRECT}`,
  creator_trial:  `https://checkout.dodopayments.com/buy/pdt_0NgqNkzPweP2kuDi25qEE?quantity=1&redirect_url=${REDIRECT}`,
  growth:         `https://checkout.dodopayments.com/buy/pdt_0NdrgOCxzXIjzhM0DIQcA?quantity=1&redirect_url=${REDIRECT}`,
  growth_trial:   `https://checkout.dodopayments.com/buy/pdt_0NgqO89tecGAWcPvn5jdE?quantity=1&redirect_url=${REDIRECT}`,
  pro:            `https://checkout.dodopayments.com/buy/pdt_0NdzV1wa8C08626kQ108Q?quantity=1&redirect_url=${REDIRECT}`,
  pro_trial:      `https://checkout.dodopayments.com/buy/pdt_0NgqO3L8FgfX5S8mHFJ7E?quantity=1&redirect_url=${REDIRECT}`,
} as const;

type PlanId = 'creator' | 'growth' | 'pro';

const plans: {
  id: PlanId; name: string; price: string; currency: string;
  period: string; hasTrial: boolean; icon: React.ReactNode;
  features: string[]; highlight: boolean;
}[] = [
  {
    id: 'creator', name: 'Creator', price: '399', currency: 'USD',
    period: '/ month', hasTrial: true, icon: <Zap size={18} />,
    features: [
      '1 Brand Workspace',
      '10 AI Campaigns / month',
      'Bilingual Arabic / English Generation',
      'Content Calendar & Scheduling (30 posts)',
      '40 AI Image Generations / month',
      '3 Landing Pages / month',
      '100 Lead Captures / month',
      'Analytics Dashboard (5 KPIs)',
      'Meta & Twitter/X Integrations',
      'GA4 & Tracking Pixel Setup',
      'AI Safety Guard (all tiers)',
    ],
    highlight: false,
  },
  {
    id: 'growth', name: 'Growth', price: '799', currency: 'USD',
    period: '/ month', hasTrial: true, icon: <Rocket size={18} />,
    features: [
      'Everything in Creator',
      'Full Strategy Engine (90-day plans)',
      'WhatsApp Business Inbox & 500 Messages',
      'CRM Pipeline & AI Lead Scoring',
      'Market Intelligence & SWOT Analysis',
      'A/B Testing & Campaign Scoring',
      'Funnel & Revenue Analytics',
      '5 Automation Rules',
      'Google Ads, TikTok, LinkedIn, YouTube',
      'Unlimited Content Generation',
      'Cross-Session AI Memory',
    ],
    highlight: true,
  },
  {
    id: 'pro', name: 'Pro', price: '1,899', currency: 'USD',
    period: '/ month', hasTrial: true, icon: <Crown size={22} />,
    features: [
      'Everything in Growth',
      'Autonomous Campaign Execution',
      'Voice AI (Arabic + English)',
      'RLHF Self-Improving ML Infrastructure',
      'Neural OS API Access',
      'Performance Forecasting & Scenario Simulation',
      'Revenue Impact Simulator',
      'Win Probability & CRM Sync (HubSpot/Zoho/Salesforce)',
      '5,000 WhatsApp Messages / month',
      '25 Automation Workflows',
      'Multi-Brand Workspaces',
    ],
    highlight: false,
  },
];

export default function PlanSelectionPage() {
  const router = useRouter();

  // ── PAID FLOW — direct subscribe → Dodo checkout ────────────────────
  const handleSubscribe = (planId: PlanId, planName: string) => {
    try {
      sessionStorage.setItem('maa_selected_plan', planName);
      sessionStorage.setItem('maa_plan_id', planId);
      sessionStorage.setItem('maa_trial', 'false');
    } catch { /* storage unavailable */ }
    window.location.href = DODO_LINKS[planId];
  };

  // ── FREE TRIAL FLOW — 7-day trial → Dodo checkout (trial product) ───
  const handleFreeTrial = (planId: PlanId, planName: string) => {
    try {
      sessionStorage.setItem('maa_selected_plan', planName);
      sessionStorage.setItem('maa_plan_id', planId);
      sessionStorage.setItem('maa_trial', 'true');
    } catch { /* storage unavailable */ }
    window.location.href = DODO_LINKS[`${planId}_trial` as keyof typeof DODO_LINKS];
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Prism-Web', sans-serif" }}>

      {/* Background */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/20.jpg')" }}
      />

      {/* Scale wrapper */}
      <div
        className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}
      >
        <div className="relative z-10 flex items-center justify-center min-h-screen px-8">
          <div className="w-full max-w-7xl flex flex-col items-center justify-center">

            {/* Header */}
            <div className="flex items-center gap-6 mb-12 border-l-[3px] border-[#A855F7] pl-10">
              <div className="relative w-16 h-16 shrink-0">
                <Image
                  src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
                  alt="MAA Icon" fill
                  className="rounded-lg object-cover border border-white/20"
                />
              </div>
              <div className="flex flex-col">
                <h1 className="text-5xl font-black text-[#F8FAFC] italic tracking-tighter uppercase leading-none">
                  Marketing As Art
                </h1>
                <p className="text-[#A855F7] font-mono text-[12px] tracking-[0.9em] uppercase mt-2">
                  Right Move. Right Time. Every Time.
                </p>
              </div>
            </div>

            {/* Plan cards */}
            <div className="grid grid-cols-4 gap-5 w-full items-stretch">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className={`relative flex flex-col p-8 bg-white/10 border border-white/20 transition-all duration-300 hover:bg-white/15 ${
                    plan.highlight ? 'ring-2 ring-[#A855F7] shadow-xl shadow-[#A855F7]/20' : ''
                  }`}
                  style={{ borderTop: '3px solid #A855F7' }}
                >
                  {plan.highlight && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#A855F7] text-white text-[8px] font-black uppercase tracking-wider px-3 py-1">
                      RECOMMENDED
                    </div>
                  )}

                  <div className="flex justify-between items-center mb-6">
                    <span className="text-[9px] font-black uppercase tracking-[5px] text-[#DDD6FE]/60">{plan.name}</span>
                    <div className="text-[#A855F7]">{plan.icon}</div>
                  </div>

                  <div className="mb-2">
                    <div className="flex items-baseline gap-2">
                      <h2 className="text-5xl font-black text-[#F8FAFC] italic tracking-tighter">${plan.price}</h2>
                      <span className="text-[11px] font-bold text-[#DDD6FE] uppercase tracking-[2px]">{plan.currency}</span>
                    </div>
                    <p className="text-[10px] text-[#DDD6FE]/60 font-mono mt-1">{plan.period}</p>
                    {plan.hasTrial && (
                      <p className="text-[9px] text-[#A855F7] font-bold uppercase tracking-wider mt-1">7 Days Free Trial Available</p>
                    )}
                  </div>

                  <ul className="space-y-2 mb-8 flex-1 mt-6">
                    {plan.features.map((f, i) => (
                      <li key={i} className="flex items-start gap-3 text-[9px] font-bold text-[#DDD6FE]/70 uppercase tracking-tighter">
                        <Check size={12} className="text-[#A855F7] shrink-0 mt-0.5" />{f}
                      </li>
                    ))}
                  </ul>

                  <div className="space-y-3">
                    {/* FREE TRIAL — 7-day trial via Dodo */}
                    {plan.hasTrial && (
                      <button
                        onClick={() => handleFreeTrial(plan.id, plan.name)}
                        className={`w-full py-4 font-black uppercase tracking-[0.3em] text-[10px] transition-all ${
                          plan.highlight
                            ? 'bg-[#A855F7] text-white hover:bg-[#9333EA]'
                            : 'bg-white/20 text-[#F8FAFC] hover:bg-white/30'
                        }`}
                      >
                        Start Free Trial →
                      </button>
                    )}

                    {/* SUBSCRIBE NOW — direct payment via Dodo */}
                    <button
                      onClick={() => handleSubscribe(plan.id, plan.name)}
                      className="w-full py-3 border border-white/20 text-[#DDD6FE]/60 font-black uppercase tracking-[0.2em] text-[8px] hover:text-[#F8FAFC] hover:border-white/50 transition-all"
                    >
                      Subscribe Now (No Trial)
                    </button>
                  </div>
                </div>
              ))}

              {/* ── ENTERPRISE CARD ── */}
              <div
                className="relative flex flex-col p-8 bg-white/10 border border-white/20 transition-all duration-300 hover:bg-white/15"
                style={{ borderTop: '3px solid #C9A84C' }}
              >
                <div className="flex justify-between items-center mb-6">
                  <span className="text-[9px] font-black uppercase tracking-[5px] text-[#C9A84C]/70">Enterprise</span>
                  <div className="text-[#C9A84C]"><Building2 size={22} /></div>
                </div>

                <div className="mb-2">
                  <h2 className="text-3xl font-black text-[#F8FAFC] italic tracking-tighter leading-tight">Custom<br />Pricing</h2>
                  <p className="text-[10px] text-[#DDD6FE]/60 font-mono mt-1">From ~$5,000 / month</p>
                  <p className="text-[9px] text-[#C9A84C] font-bold uppercase tracking-wider mt-1">Dedicated Infrastructure</p>
                </div>

                <ul className="space-y-2 mb-8 flex-1 mt-6">
                  {[
                    'Everything in Pro',
                    'Dedicated GPU Infrastructure',
                    'Private AI Environment',
                    'Custom Brand Model Fine-Tuning',
                    'SSO / Azure AD Enforcement',
                    'Unlimited Brand Workspaces',
                    'White-Labeling',
                    'Named Technical Account Manager',
                    'Custom SLAs & Compliance Modules',
                    'Audit Logging (12+ months)',
                    'Unlimited Everything',
                  ].map((f, i) => (
                    <li key={i} className="flex items-start gap-3 text-[9px] font-bold text-[#DDD6FE]/70 uppercase tracking-tighter">
                      <Check size={12} className="text-[#C9A84C] shrink-0 mt-0.5" />{f}
                    </li>
                  ))}
                </ul>

                <div className="space-y-3">
                  <a
                    href="mailto:contact@marketingasart.art?subject=Enterprise%20Quote%20Request"
                    className="block w-full py-4 text-center font-black uppercase tracking-[0.3em] text-[10px] transition-all bg-[#C9A84C] text-black hover:bg-[#f0cc70]"
                  >
                    Request a Quote →
                  </a>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="mt-12 flex items-center gap-8 opacity-40">
              <ShieldCheck size={16} className="text-[#A855F7]" />
              <span className="text-[8px] font-black uppercase tracking-[12px] text-[#F8FAFC]">NEURAL_ENCRYPTION_V4.2</span>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}