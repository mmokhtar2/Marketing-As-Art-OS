'use client';

import React from 'react';
import { Zap, Rocket, Crown, Building2, Check, ArrowRight } from 'lucide-react';

const REDIRECT = encodeURIComponent('https://www.marketingasart.art/payment-confirm');
const DODO = {
  creator:       `https://checkout.dodopayments.com/buy/pdt_0NdrfuhUpC3o2OiXIE8gC?quantity=1&redirect_url=${REDIRECT}`,
  creator_trial: `https://checkout.dodopayments.com/buy/pdt_0NgqNkzPweP2kuDi25qEE?quantity=1&redirect_url=${REDIRECT}`,
  growth:        `https://checkout.dodopayments.com/buy/pdt_0NdrgOCxzXIjzhM0DIQcA?quantity=1&redirect_url=${REDIRECT}`,
  growth_trial:  `https://checkout.dodopayments.com/buy/pdt_0NgqO89tecGAWcPvn5jdE?quantity=1&redirect_url=${REDIRECT}`,
  pro:           `https://checkout.dodopayments.com/buy/pdt_0NdzV1wa8C08626kQ108Q?quantity=1&redirect_url=${REDIRECT}`,
  pro_trial:     `https://checkout.dodopayments.com/buy/pdt_0NgqO3L8FgfX5S8mHFJ7E?quantity=1&redirect_url=${REDIRECT}`,
};

const PLANS = [
  {
    id: 'creator', name: 'Creator', price: '399', accent: '#6366F1',
    icon: <Zap size={20} />, highlight: false,
    tagline: 'For freelancers, consultants & solo founders',
    features: [
      '1 Brand Workspace',
      '10 AI Campaigns / month',
      'Bilingual Arabic / English Generation',
      'Content Calendar (30 posts/mo)',
      '40 AI Image Generations / month',
      '3 Landing Pages / month',
      '100 Lead Captures / month',
      'Analytics Dashboard (5 KPIs)',
      'Meta & Twitter/X Integrations',
      'GA4 & Tracking Pixel Setup',
    ],
    cta: 'Start Creator',
    link: DODO.creator,
    trialLink: DODO.creator_trial,
  },
  {
    id: 'growth', name: 'Growth', price: '799', accent: '#00E5FF',
    icon: <Rocket size={20} />, highlight: true,
    tagline: 'For growing businesses ready to scale',
    features: [
      'Everything in Creator',
      'Full Strategy Engine (90-day plans)',
      'WhatsApp Business Inbox + 500 Messages',
      'CRM Pipeline & AI Lead Scoring',
      'Market Intelligence & SWOT Analysis',
      'A/B Testing & Campaign Scoring',
      'Funnel & Revenue Analytics',
      '5 Automation Rules',
      'Google Ads, TikTok, LinkedIn, YouTube',
      'Unlimited Content Generation',
      '3 Brand Workspaces',
    ],
    cta: 'Upgrade to Growth',
    link: DODO.growth,
    trialLink: DODO.growth_trial,
  },
  {
    id: 'pro', name: 'Pro', price: '1,899', accent: '#A855F7',
    icon: <Crown size={20} />, highlight: false,
    tagline: 'For agencies managing multiple brands',
    features: [
      'Everything in Growth',
      'Unlimited Brand Workspaces',
      'White-Label Agency Mode',
      'Priority NVIDIA GPU Allocation',
      'Dedicated Account Manager',
      'Advanced Competitor Intelligence',
      'Custom AI Model Fine-tuning',
      'Full API Access',
      'Custom Reporting & Exports',
      'SLA 99.9% Uptime Guarantee',
    ],
    cta: 'Upgrade to Pro',
    link: DODO.pro,
    trialLink: DODO.pro_trial,
  },
];

export default function Upgrade() {
  return (
    <div
      className="relative min-h-screen w-full overflow-auto"
      style={{
        fontFamily: "'Stealth', sans-serif",
        background: 'linear-gradient(135deg, #0a0a0f 0%, #0d0d1a 50%, #0a0a0f 100%)',
      }}
    >
      <div
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-20"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/19.jpg')" }}
      />

      <div className="relative z-10 px-6 py-12 max-w-6xl mx-auto">
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-black tracking-tighter uppercase italic text-white mb-3">
            Scale Your Neural Reach
          </h1>
          <p className="text-sm font-mono text-white/50 tracking-[0.3em] uppercase">
            Choose the compute tier that matches your growth
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className="relative rounded-3xl p-8 flex flex-col transition-all duration-300 hover:scale-[1.02]"
              style={plan.highlight ? {
                background: 'linear-gradient(135deg, rgba(0,229,255,0.1), rgba(0,130,255,0.1))',
                border: '2px solid rgba(0,229,255,0.4)',
                boxShadow: '0 0 40px rgba(0,229,255,0.15)',
              } : {
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              {plan.highlight && (
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-[#00E5FF] text-black font-black text-[9px] px-5 py-1.5 rounded-full uppercase tracking-widest shadow-lg whitespace-nowrap">
                  ⚡ Most Popular
                </div>
              )}

              <div className="mb-6">
                <div className="flex items-center gap-2 mb-2" style={{ color: plan.accent }}>
                  {plan.icon}
                  <span className="font-black text-lg tracking-wide uppercase">{plan.name}</span>
                </div>
                <p className="text-white/40 text-xs">{plan.tagline}</p>
                <div className="mt-4">
                  <span className="text-4xl font-black text-white">${plan.price}</span>
                  <span className="text-white/30 text-sm ml-1">/ month</span>
                </div>
              </div>

              <ul className="space-y-2.5 mb-8 flex-1">
                {plan.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-xs text-white/70">
                    <Check size={13} className="mt-0.5 shrink-0" style={{ color: plan.accent }} />
                    {f}
                  </li>
                ))}
              </ul>

              <div className="space-y-2">
                <a
                  href={plan.link}
                  className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-black text-xs uppercase tracking-widest transition-all hover:opacity-90"
                  style={{ background: plan.accent, color: plan.highlight ? '#000' : '#fff' }}
                >
                  {plan.cta} <ArrowRight size={14} />
                </a>
                <a
                  href={plan.trialLink}
                  className="flex items-center justify-center w-full py-2.5 rounded-xl font-bold text-[10px] uppercase tracking-widest border transition-all hover:bg-white/5"
                  style={{ borderColor: plan.accent + '40', color: plan.accent }}
                >
                  Start 7-Day Free Trial
                </a>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-3xl p-8 flex flex-col md:flex-row items-center justify-between gap-6"
          style={{ background: 'linear-gradient(135deg, rgba(168,85,247,0.1), rgba(99,102,241,0.1))', border: '1px solid rgba(168,85,247,0.3)' }}>
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{ background: 'rgba(168,85,247,0.2)', border: '1px solid rgba(168,85,247,0.3)' }}>
              <Building2 size={22} className="text-purple-400" />
            </div>
            <div>
              <div className="text-white font-black text-xl tracking-wide">Enterprise</div>
              <div className="text-white/40 text-xs mt-0.5">500+ employees · Multi-brand · Custom SLAs</div>
              <div className="text-purple-400 font-black text-lg mt-1">From $5,000 / month</div>
            </div>
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <div className="flex flex-wrap gap-3 text-xs text-white/50 mb-2">
              {['Dedicated GPU Infrastructure', 'Private AI Environment', 'Custom SLA', 'White-Glove Onboarding'].map((f) => (
                <span key={f} className="flex items-center gap-1"><Check size={11} className="text-purple-400" />{f}</span>
              ))}
            </div>
            <a
              href="mailto:enterprise@marketingasart.art?subject=Enterprise%20Plan%20Inquiry"
              className="flex items-center justify-center gap-2 px-8 py-3 rounded-xl bg-purple-500 text-white font-black text-xs uppercase tracking-widest hover:bg-purple-600 transition-all"
            >
              Contact Sales <ArrowRight size={14} />
            </a>
          </div>
        </div>

        <p className="text-center text-white/20 text-[10px] mt-8 tracking-wider">
          All plans include AI Safety Guard · Payments processed securely via DodoPay · Cancel anytime
        </p>
      </div>
    </div>
  );
}
