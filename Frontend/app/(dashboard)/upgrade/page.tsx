'use client';

import React from 'react';
import { Sparkles, Zap, Rocket, Crown, Building2, Check, ArrowRight } from 'lucide-react';

// ── DodoPay product links (live, July 2026) ──────────────────────────────────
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
      {/* Background image */}
      <div
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-20"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/19.jpg')" }}
      />

      <div className="relative z-10 px-6 py-12 max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-black tracking-tighter uppercase italic text-white mb-3">
            Scale Your Neural Reach
          </h1>
          <p className="text-sm font-mono text-white/50 tracking-[0.3em] uppercase">
            Choose the compute tier that matches your growth
          </p>
        </div>

        {/* Plans grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`relative rounded-3xl p-8 flex flex-col transition-all duration-300 hover:scale-[1.02] ${
                plan.highlight
                  ? 'bg-gradient-to-br from-[#00E5FF]/10 to-[#0082FF]/10 border-2 border-[#00E5FF]/40 shadow-[0_0_40px_rgba(0