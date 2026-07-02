'use client';

import React, { useState } from 'react';
import {
  TrendingUp, Brain, Lightbulb, Target, DollarSign, Users,
  BarChart3, Zap, Star, CheckCircle, AlertCircle, Globe,
  Wifi, Database, RefreshCw, ChevronRight, ArrowUpRight,
  PieChart, Activity, Award, Rocket, Package, ShoppingBag,
  Smartphone, MessageSquare, Mail, Heart, Layers,
  TrendingDown, Minus, Plus, Play, MoreHorizontal,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

type Section =
  | 'executive' | 'sources' | 'customer-voice' | 'competitor-voice'
  | 'gaps' | 'innovation' | 'kanban' | 'simulator' | 'actions';

type InnovationTab = 'products' | 'services' | 'marketing' | 'packaging' | 'pricing' | 'hidden-demand';

// ─── Demo Data ────────────────────────────────────────────────────────────────

const DEMO = {
  executive: {
    satisfaction_score: 87,
    sentiment_score: 79,
    ai_confidence: 94,
    reviews_analyzed: 14823,
    competitors_monitored: 8,
    data_sources: 12,
    satisfaction_trend: [74, 76, 78, 77, 80, 82, 83, 85, 84, 87, 87, 89],
    months: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],
    emerging_trends: [
      'Arabic-first AI demand growing 280% YoY',
      'Voice search for product discovery up 190%',
      'Sustainable packaging requests increasing',
      'Same-day delivery now table-stakes expectation',
      'WhatsApp customer service surpassing email',
    ],
    key_concerns: [
      'Pricing perceived as 15% above market average',
      'Customer support response time averaging 4.2 hours',
      'Mobile app UX rated 3.1/5 stars',
      'Checkout friction causing 38% cart abandonment',
    ],
    top_opportunities: [
      'Launch Arabic-first loyalty program — $2.4M potential',
      'WhatsApp commerce integration — captures 28% lost mobile revenue',
      'Subscription box model for repeat customers — 67% higher LTV',
      'Influencer micro-network in Saudi — 4x cheaper CAC',
    ],
    ai_recommendations: [
      'Reduce response time to <2hrs to improve NPS by est. +18 points',
      'A/B test pricing page with "Most Popular" badge to reduce churn',
      'Launch Arabic loyalty app — competitors lack this completely',
      'Partner with 3 Saudi food delivery apps for exclusive drops',
      'Invest in unboxing experience — top driver of organic social shares',
    ],
    summary: 'Your brand sits at an 87/100 satisfaction score with strong momentum across the GCC market. Customer sentiment is positive at 79%, driven primarily by product quality and brand personality. The largest opportunities lie in Arabic-first digital experiences, WhatsApp commerce, and loyalty mechanics — three areas where your direct competitors have zero coverage. AI analysis of 14,823 reviews across 12 data sources indicates a 94% confidence in a significant revenue upside within 6–9 months if you execute on the top 3 recommendations.',
  },
  sources: [
    { name: 'Google Reviews', icon: '⭐', connected: true, count: 3241 },
    { name: 'Instagram Comments', icon: '📸', connected: true, count: 5820 },
    { name: 'TikTok Comments', icon: '🎵', connected: true, count: 2190 },
    { name: 'Facebook Reviews', icon: '👍', connected: false, count: 0 },
    { name: 'X / Twitter', icon: '🐦', connected: true, count: 1102 },
    { name: 'LinkedIn', icon: '💼', connected: false, count: 0 },
    { name: 'YouTube Comments', icon: '▶️', connected: false, count: 0 },
    { name: 'Amazon Reviews', icon: '📦', connected: false, count: 0 },
    { name: 'Noon Reviews', icon: '🛒', connected: true, count: 841 },
    { name: 'Talabat', icon: '🍔', connected: false, count: 0 },
    { name: 'Deliveroo', icon: '🛵', connected: false, count: 0 },
    { name: 'App Store', icon: '🍎', connected: true, count: 619 },
    { name: 'Google Play', icon: '🤖', connected: true, count: 510 },
    { name: 'Customer Support Tickets', icon: '🎫', connected: false, count: 0 },
    { name: 'Live Chat Logs', icon: '💬', connected: false, count: 0 },
    { name: 'Emails', icon: '✉️', connected: false, count: 0 },
    { name: 'Surveys / NPS', icon: '📋', connected: true, count: 500 },
    { name: 'Competitor Reviews', icon: '🔍', connected: true, count: 1847 },
    { name: 'Industry Reports', icon: '📊', connected: false, count: 0 },
    { name: 'Search Trends', icon: '🔎', connected: false, count: 0 },
  ],
  customer_voice: {
    emotions: [
      { emotion: 'Delighted', pct: 34, color: '#10b981' },
      { emotion: 'Satisfied', pct: 28, color: '#06b6d4' },
      { emotion: 'Neutral', pct: 16, color: '#6b7280' },
      { emotion: 'Frustrated', pct: 14, color: '#f59e0b' },
      { emotion: 'Angry', pct: 8, color: '#ef4444' },
    ],
    pain_points: [
      { issue: 'Long customer support wait times', count: 1842, trend: 'up' },
      { issue: 'Pricing higher than competitors', count: 1203, trend: 'down' },
      { issue: 'Mobile app crashes / slow loading', count: 987, trend: 'down' },
      { issue: 'Limited payment options (no BNPL)', count: 834, trend: 'up' },
      { issue: 'Inconsistent delivery timeframes', count: 721, trend: 'stable' },
    ],
    purchase_motivations: [
      { factor: 'Product quality & authenticity', score: 91 },
      { factor: 'Brand reputation / trust', score: 86 },
      { factor: 'Social proof / influencer endorsement', score: 74 },
      { factor: 'Promotional offers / discounts', score: 68 },
      { factor: 'Fast delivery options', score: 61 },
    ],
    loyalty_drivers: [
      'Exclusive member-only offers mentioned 3x more by repeat customers',
      'Brand storytelling content drives 47% higher retention than product content',
      'Responsive Arabic customer service earns 4.7/5 vs 3.1 for English-only',
    ],
    churn_signals: [
      'Support ticket unresolved after 48 hours → 73% churn probability',
      'No purchase after loyalty signup → 61% churn probability',
      'Negative review posted but no brand response → 55% churn probability',
    ],
    themes: [
      { theme: 'Product Quality', sentiment: 'positive', mentions: 4821 },
      { theme: 'Customer Service', sentiment: 'negative', mentions: 2341 },
      { theme: 'Brand Experience', sentiment: 'positive', mentions: 1982 },
      { theme: 'Pricing & Value', sentiment: 'mixed', mentions: 1754 },
      { theme: 'Delivery & Logistics', sentiment: 'mixed', mentions: 1203 },
      { theme: 'Mobile App', sentiment: 'negative', mentions: 987 },
    ],
  },
  competitor_voice: {
    competitors: ['Competitor A', 'Competitor B', 'Competitor C'],
    selected: 'Competitor A',
    dimensions: [
      { dimension: 'Customer Satisfaction', yours: 87, comp_a: 79, comp_b: 82, comp_c: 71 },
      { dimension: 'Product Quality', yours: 92, comp_a: 84, comp_b: 88, comp_c: 76 },
      { dimension: 'Service Quality', yours: 71, comp_a: 83, comp_b: 78, comp_c: 80 },
      { dimension: 'Pricing Perception', yours: 63, comp_a: 79, comp_b: 72, comp_c: 85 },
      { dimension: 'Delivery Speed', yours: 74, comp_a: 69, comp_b: 88, comp_c: 71 },
      { dimension: 'Customer Support', yours: 68, comp_a: 85, comp_b: 74, comp_c: 77 },
      { dimension: 'Packaging', yours: 88, comp_a: 72, comp_b: 69, comp_c: 61 },
      { dimension: 'Innovation', yours: 91, comp_a: 64, comp_b: 71, comp_c: 58 },
      { dimension: 'Brand Trust', yours: 89, comp_a: 75, comp_b: 79, comp_c: 72 },
      { dimension: 'Value for Money', yours: 69, comp_a: 82, comp_b: 77, comp_c: 88 },
    ],
    outperformed_by: [
      { area: 'Customer Support Speed', competitor: 'Competitor A', gap: +17, fix: 'Hire 2 Arabic support agents, target <2hr response' },
      { area: 'Pricing Perception', competitor: 'Competitor C', gap: +22, fix: 'Add tiered pricing + "Starter" plan; test $49 entry point' },
      { area: 'Delivery Speed', competitor: 'Competitor B', gap: +14, fix: 'Partner with local same-day logistics in Riyadh & Dubai' },
      { area: 'Value for Money', competitor: 'Competitor C', gap: +19, fix: 'Bundle complementary products; add free shipping tier at $80+' },
    ],
  },
  gaps: [
    {
      title: 'Arabic Loyalty Rewards App',
      type: 'Product',
      demand_score: 94,
      competitor_adoption: 0,
      revenue_potential: '$2.4M annually',
      difficulty: 'MEDIUM',
      description: 'Customers mention loyalty programs 4x more than any other feature request. No competitor has an Arabic-first loyalty mobile app. Zero saturation window.',
    },
    {
      title: 'Buy Now Pay Later (BNPL) Integration',
      type: 'Feature',
      demand_score: 89,
      competitor_adoption: 35,
      revenue_potential: '$1.1M annually',
      difficulty: 'LOW',
      description: '834 customer reviews explicitly mention wanting BNPL. Tabby/Tamara integration would likely increase AOV by 40%+ based on MENA benchmarks.',
    },
    {
      title: 'Subscription Box Service',
      type: 'Service',
      demand_score: 82,
      competitor_adoption: 12,
      revenue_potential: '$1.8M annually',
      difficulty: 'MEDIUM',
      description: 'Repeat buyers request curated monthly bundles. Subscription model would increase LTV by 67% and reduce CAC through locked-in recurring revenue.',
    },
    {
      title: 'WhatsApp Commerce Catalog',
      type: 'Feature',
      demand_score: 87,
      competitor_adoption: 18,
      revenue_potential: '$780K annually',
      difficulty: 'LOW',
      description: 'WhatsApp is the #1 customer communication channel in GCC. A native product catalog and checkout flow would recover 28% of lost mobile-first shoppers.',
    },
    {
      title: 'Same-Day Delivery in KSA',
      type: 'Service',
      demand_score: 79,
      competitor_adoption: 42,
      revenue_potential: '$940K annually',
      difficulty: 'HIGH',
      description: 'Same-day delivery is now expected by 68% of Saudi online shoppers. Competitors without it lose 22% of potential conversions at checkout.',
    },
  ],
  innovation_ideas: {
    products: [
      {
        name: 'Arabic AI Stylist / Product Advisor',
        description: 'An Arabic-speaking AI chatbot that learns customer preferences and curates personalized product recommendations — available on WhatsApp and the app.',
        evidence: ['"I wish someone could just tell me which one to buy for my skin type"', '"Your website has too many options, I don\'t know where to start"'],
        conversations: 1284,
        demand_score: 91,
        competitor_available: false,
        revenue_potential: '$1.2–2.4M',
        complexity: 'MEDIUM',
        confidence: 88,
      },
      {
        name: 'Halal-Certified Product Line Extension',
        description: 'Customers in KSA and Qatar increasingly seek explicit halal certification badges. A verified halal product line with QR-scan verification would unlock B2B corporate gifting demand.',
        evidence: ['"Do you have halal certified options? I need it for our company orders"', '"Please add certification details on the packaging"'],
        conversations: 847,
        demand_score: 84,
        competitor_available: true,
        revenue_potential: '$600K–1.1M',
        complexity: 'LOW',
        confidence: 82,
      },
    ],
    services: [
      {
        name: 'Corporate Gifting B2B Service',
        description: 'Enterprise clients in MENA spend $2.4B annually on corporate gifts. A white-glove B2B gifting service with custom branding and bulk pricing captures an entirely new revenue stream.',
        evidence: ['"Can we get 200 units branded with our logo for Ramadan?"', '"Do you do bulk orders for companies? HR is asking"'],
        conversations: 612,
        demand_score: 88,
        competitor_available: false,
        revenue_potential: '$900K–2.1M',
        complexity: 'LOW',
        confidence: 91,
      },
    ],
    marketing: [
      {
        name: 'User-Generated Content (UGC) Creator Network',
        description: 'Launch a micro-creator program where 50–200 loyal customers become paid UGC creators. Lower CAC by 70%, generate 10x authentic content at 1/10th the cost of agency content.',
        evidence: ['"I love your products and share them on my stories every week"', '"I would love to be a brand ambassador"'],
        conversations: 2103,
        demand_score: 93,
        competitor_available: false,
        revenue_potential: '70% CAC reduction',
        complexity: 'LOW',
        confidence: 94,
      },
    ],
    packaging: [
      {
        name: 'Eco-Luxury Sustainable Packaging',
        description: 'Switch primary packaging to FSC-certified recycled materials with biodegradable inserts. Customer reviews mention sustainability 480x. Premium "eco luxury" positioning commands 12–18% price premium.',
        evidence: ['"Love the product but please reduce plastic"', '"Would pay more for eco-friendly packaging honestly"'],
        conversations: 480,
        demand_score: 76,
        competitor_available: true,
        revenue_potential: '+12% price premium',
        complexity: 'MEDIUM',
        confidence: 79,
      },
    ],
    pricing: [
      {
        name: 'Ramadan / Eid Dynamic Pricing Engine',
        description: 'Deploy AI-driven seasonal pricing with early-bird Ramadan bundles (Jan–Feb), peak-Eid bundles (Mar), and post-Eid clearance. MENA brands that implement seasonal pricing see 34% revenue uplift in Q1.',
        evidence: ['"Last Ramadan you had a bundle — why not this year?"', '"Best time to buy is Eid but I always miss the deals"'],
        conversations: 729,
        demand_score: 87,
        competitor_available: true,
        revenue_potential: '+34% Q1 revenue',
        complexity: 'LOW',
        confidence: 86,
      },
    ],
    'hidden-demand': [
      {
        name: 'B2G Government Tender Opportunity',
        description: 'Government entities in Saudi Arabia (Vision 2030 projects) are actively purchasing branded merchandise and gifting for national events. No competitor is registered as a vendor. Tender value: $500K+/year.',
        evidence: ['"Our ministry needs to purchase 500 units for National Day"', '"Are you registered on Etimad government portal?"'],
        conversations: 89,
        demand_score: 71,
        competitor_available: false,
        revenue_potential: '$500K–1.8M',
        complexity: 'HIGH',
        confidence: 73,
      },
    ],
  },
  kanban: {
    quick_wins: [
      { title: 'BNPL Integration (Tabby/Tamara)', score: 89, effort: 'LOW', impact: 'HIGH', revenue: '$1.1M' },
      { title: 'WhatsApp Commerce Catalog', score: 87, effort: 'LOW', impact: 'HIGH', revenue: '$780K' },
      { title: 'Ramadan Bundle Pricing Campaign', score: 87, effort: 'LOW', impact: 'HIGH', revenue: '+34% Q1' },
      { title: 'UGC Creator Micro-Network', score: 93, effort: 'LOW', impact: 'HIGH', revenue: '-70% CAC' },
      { title: 'Halal Certification Labeling', score: 84, effort: 'LOW', impact: 'MEDIUM', revenue: '$600K' },
    ],
    medium_term: [
      { title: 'Arabic Loyalty Rewards App', score: 94, effort: 'MEDIUM', impact: 'HIGH', revenue: '$2.4M' },
      { title: 'Subscription Box Service', score: 82, effort: 'MEDIUM', impact: 'HIGH', revenue: '$1.8M' },
      { title: 'Corporate Gifting B2B Portal', score: 88, effort: 'LOW', impact: 'HIGH', revenue: '$900K' },
      { title: 'Eco-Luxury Packaging Line', score: 76, effort: 'MEDIUM', impact: 'MEDIUM', revenue: '+12% ASP' },
    ],
    strategic: [
      { title: 'Arabic AI Product Advisor', score: 91, effort: 'MEDIUM', impact: 'HIGH', revenue: '$1.2M' },
      { title: 'Same-Day KSA Delivery Network', score: 79, effort: 'HIGH', impact: 'HIGH', revenue: '$940K' },
      { title: 'Expand to Egypt + Iraq Markets', score: 74, effort: 'HIGH', impact: 'HIGH', revenue: '$3.1M' },
    ],
    long_term: [
      { title: 'B2G Government Tender Registration', score: 71, effort: 'HIGH', impact: 'HIGH', revenue: '$1.8M' },
      { title: 'Own Logistics Network (Micro-Fulfilment)', score: 68, effort: 'HIGH', impact: 'HIGH', revenue: '+22% margin' },
    ],
  },
  simulator: {
    opportunities: [
      'Arabic Loyalty Rewards App — $2.4M',
      'BNPL Integration — $1.1M',
      'Subscription Box Service — $1.8M',
      'WhatsApp Commerce — $780K',
      'Corporate Gifting B2B — $900K',
    ],
    results: {
      'Arabic Loyalty Rewards App — $2.4M': {
        revenue_increase: '+31%', profit_increase: '+24%', satisfaction_improvement: '+12 pts',
        retention_improvement: '+18%', market_share_growth: '+4.2%', clv_increase: '+67%',
        roi: '340%', impl_cost: '$45K–90K', payback: '7 months',
      },
      'BNPL Integration — $1.1M': {
        revenue_increase: '+14%', profit_increase: '+9%', satisfaction_improvement: '+8 pts',
        retention_improvement: '+11%', market_share_growth: '+2.1%', clv_increase: '+22%',
        roi: '520%', impl_cost: '$5K–12K', payback: '2 months',
      },
      'Subscription Box Service — $1.8M': {
        revenue_increase: '+22%', profit_increase: '+28%', satisfaction_improvement: '+15 pts',
        retention_improvement: '+34%', market_share_growth: '+3.1%', clv_increase: '+67%',
        roi: '280%', impl_cost: '$30K–60K', payback: '5 months',
      },
      'WhatsApp Commerce — $780K': {
        revenue_increase: '+10%', profit_increase: '+7%', satisfaction_improvement: '+6 pts',
        retention_improvement: '+9%', market_share_growth: '+1.8%', clv_increase: '+15%',
        roi: '610%', impl_cost: '$3K–8K', payback: '1.5 months',
      },
      'Corporate Gifting B2B — $900K': {
        revenue_increase: '+12%', profit_increase: '+19%', satisfaction_improvement: '+4 pts',
        retention_improvement: '+6%', market_share_growth: '+2.8%', clv_increase: '+28%',
        roi: '420%', impl_cost: '$8K–18K', payback: '3 months',
      },
    },
  },
  actions: [
    {
      objective: 'Integrate BNPL (Tabby/Tamara) at checkout',
      why: '834 customers explicitly requested BNPL. AOV increases 40% with installment options in MENA.',
      evidence: '"I would buy more if I could pay in installments" — 834 reviews',
      outcome: '+14% revenue, +8pt NPS improvement',
      roi: '520% ROI',
      departments: ['Tech', 'Finance'],
      timeline: '3–4 weeks',
      priority: 'URGENT',
      kpis: ['BNPL checkout adoption >15%', 'AOV increase >$25', 'Cart abandonment down >10%'],
      status: 'pending',
    },
    {
      objective: 'Launch WhatsApp Commerce Product Catalog',
      why: 'WhatsApp is #1 customer channel in GCC. Competitors without it lose 28% mobile revenue.',
      evidence: '"I prefer to order through WhatsApp, can you add a catalog?" — 412 requests',
      outcome: '+10% revenue from mobile-first customers',
      roi: '610% ROI',
      departments: ['Tech', 'Marketing'],
      timeline: '2–3 weeks',
      priority: 'URGENT',
      kpis: ['WhatsApp order volume >50/week in month 1', 'Conversion rate >4%', 'Mobile revenue +10%'],
      status: 'pending',
    },
    {
      objective: 'Reduce customer support response time to <2 hours',
      why: 'Current 4.2hr average response is biggest NPS detractor. Competitor A averages 1.8hrs.',
      evidence: '1,842 reviews mention slow support as primary complaint',
      outcome: '+18 NPS points, -55% churn from support-triggered customers',
      roi: '$340K churn prevention annually',
      departments: ['Customer Support', 'HR'],
      timeline: '2–4 weeks',
      priority: 'HIGH',
      kpis: ['Avg response time <2hrs', 'Support CSAT >4.5/5', 'Churn from support tickets down 30%'],
      status: 'pending',
    },
    {
      objective: 'Build UGC Creator Micro-Network (50 creators)',
      why: '2,103 loyal customers expressed desire to create content. CAC from UGC is 70% lower than paid ads.',
      evidence: '"I already post about you every week, I would love to partner officially" — multiple DMs',
      outcome: '-70% CAC for acquisition via creator channel',
      roi: '94% confidence, highest ROI of all marketing initiatives',
      departments: ['Marketing', 'Social Media'],
      timeline: '4–6 weeks',
      priority: 'HIGH',
      kpis: ['50 active creators onboarded', '200 pieces of UGC/month', 'Creator-sourced revenue >$50K/month'],
      status: 'pending',
    },
    {
      objective: 'Launch Ramadan 2025 Early-Bird Bundle Campaign',
      why: 'MENA brands with seasonal pricing AI see 34% Q1 revenue uplift. 729 customers mentioned Ramadan bundles.',
      evidence: '"Last year\'s Ramadan bundle was amazing, when is it coming this year?" — recurring request',
      outcome: '+34% Q1 revenue vs prior year',
      roi: 'Highest seasonal ROI window of the year',
      departments: ['Marketing', 'Product', 'Finance'],
      timeline: '6–8 weeks to launch',
      priority: 'HIGH',
      kpis: ['Bundle sell-through rate >80%', 'Revenue vs prior Ramadan +30%', 'Email list growth +5K'],
      status: 'pending',
    },
  ],
};

// ─── Helper Components ────────────────────────────────────────────────────────

const ScoreBadge = ({ score, size = 'sm' }: { score: number; size?: 'sm' | 'lg' }) => {
  const color = score >= 85 ? 'text-emerald-400' : score >= 70 ? 'text-amber-400' : 'text-red-400';
  return (
    <span className={`font-black ${color} ${size === 'lg' ? 'text-4xl' : 'text-xl'}`}>{score}</span>
  );
};

const PriorityBadge = ({ p }: { p: string }) => {
  const cls = p === 'URGENT'
    ? 'text-red-400 bg-red-500/10 border-red-500/30'
    : p === 'HIGH'
    ? 'text-amber-400 bg-amber-500/10 border-amber-500/30'
    : 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30';
  return <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${cls}`}>{p}</span>;
};

const StatCard = ({ label, value, sub, color = 'text-amber-400' }: { label: string; value: string; sub?: string; color?: string }) => (
  <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
    <div className={`text-3xl font-black ${color}`}>{value}</div>
    <div className="text-white/50 text-xs font-mono uppercase tracking-wider mt-1">{label}</div>
    {sub && <div className="text-white/30 text-xs mt-1">{sub}</div>}
  </div>
);

const SECTIONS: { id: Section; label: string; icon: React.ElementType }[] = [
  { id: 'executive', label: 'Executive Summary', icon: BarChart3 },
  { id: 'sources', label: 'Data Sources', icon: Database },
  { id: 'customer-voice', label: 'Customer Voice', icon: Users },
  { id: 'competitor-voice', label: 'Competitor Voice', icon: Target },
  { id: 'gaps', label: 'Gap Detection', icon: Package },
  { id: 'innovation', label: 'Innovation Lab', icon: Lightbulb },
  { id: 'kanban', label: 'Opportunity Board', icon: Layers },
  { id: 'simulator', label: 'Revenue Simulator', icon: DollarSign },
  { id: 'actions', label: 'AI Action Center', icon: Zap },
];

const INNOVATION_TABS: { id: InnovationTab; label: string }[] = [
  { id: 'products', label: 'New Products' },
  { id: 'services', label: 'New Services' },
  { id: 'marketing', label: 'Marketing Innovation' },
  { id: 'packaging', label: 'Packaging' },
  { id: 'pricing', label: 'Pricing Innovation' },
  { id: 'hidden-demand', label: 'Hidden Demand' },
];

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MarketOpportunityPage() {
  const [section, setSection] = useState<Section>('executive');
  const [innovationTab, setInnovationTab] = useState<InnovationTab>('products');
  const [selectedComp, setSelectedComp] = useState('Competitor A');
  const [selectedSimOpp, setSelectedSimOpp] = useState(DEMO.simulator.opportunities[0]);
  const [actionStatuses, setActionStatuses] = useState<Record<number, string>>({});
  const d = DEMO;

  const simResult = d.simulator.results[selectedSimOpp as keyof typeof d.simulator.results];

  const toggleAction = (i: number, status: string) => {
    setActionStatuses(prev => ({ ...prev, [i]: prev[i] === status ? 'pending' : status }));
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      {/* Page Header */}
      <div className="border-b border-white/10 px-6 py-6">
        <div className="max-w-8xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black flex items-center gap-3">
              <TrendingUp className="w-7 h-7 text-amber-400" />
              AI Market Opportunity & Innovation Engine
            </h1>
            <p className="text-white/40 text-sm mt-1">
              14,823 reviews analyzed · 8 competitors monitored · 94% AI confidence · Last updated 2 hours ago
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/60 text-sm hover:bg-white/10 transition-all">
              <Wifi className="w-4 h-4" />
              Connect Real Sources
            </button>
            <button className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-black text-sm font-bold hover:bg-amber-400 transition-all">
              <RefreshCw className="w-4 h-4" />
              Refresh Analysis
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-8xl mx-auto flex">
        {/* Sidebar Nav */}
        <div className="w-52 shrink-0 border-r border-white/10 min-h-screen py-6 px-3">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold mb-1 transition-all text-left ${
                section === id
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  : 'text-white/50 hover:text-white/80 hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>

        {/* Main Content */}
        <div className="flex-1 p-6 overflow-x-hidden">

          {/* ── 1. EXECUTIVE SUMMARY ── */}
          {section === 'executive' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                <StatCard label="Satisfaction Score" value={`${d.executive.satisfaction_score}/100`} color="text-emerald-400" />
                <StatCard label="Sentiment Score" value={`${d.executive.sentiment_score}%`} color="text-cyan-400" />
                <StatCard label="AI Confidence" value={`${d.executive.ai_confidence}%`} color="text-amber-400" />
                <StatCard label="Reviews Analyzed" value={d.executive.reviews_analyzed.toLocaleString()} color="text-purple-400" />
                <StatCard label="Competitors Monitored" value={d.executive.competitors_monitored.toString()} color="text-orange-400" />
                <StatCard label="Data Sources" value={`${d.executive.data_sources} Active`} color="text-blue-400" />
              </div>

              {/* Trend + Lists */}
              <div className="grid grid-cols-3 gap-6">
                {/* Trend Chart */}
                <div className="col-span-2 bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold text-white mb-4 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    Customer Satisfaction Trend (12 months)
                  </h3>
                  <div className="flex items-end gap-1 h-32">
                    {d.executive.satisfaction_trend.map((v, i) => (
                      <div key={i} className="flex-1 flex flex-col items-center gap-1">
                        <div
                          className="w-full rounded-t-lg bg-gradient-to-t from-amber-500/60 to-amber-500/20 hover:from-amber-500/80 hover:to-amber-500/40 transition-all"
                          style={{ height: `${(v / 100) * 128}px` }}
                        />
                        <span className="text-white/30 text-[9px] font-mono">{d.executive.months[i]}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Emerging Trends */}
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold text-white mb-4 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-cyan-400" />
                    Emerging Trends
                  </h3>
                  <ul className="space-y-3">
                    {d.executive.emerging_trends.map((t, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-white/70">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Three columns */}
              <div className="grid grid-cols-3 gap-6">
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold text-red-400 mb-4 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" /> Key Customer Concerns
                  </h3>
                  <ul className="space-y-3">
                    {d.executive.key_concerns.map((c, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-white/70">
                        <span className="w-5 h-5 rounded-full bg-red-500/20 text-red-400 text-xs flex items-center justify-center shrink-0 mt-0.5">{i+1}</span>
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold text-emerald-400 mb-4 flex items-center gap-2">
                    <Rocket className="w-4 h-4" /> Top Opportunities
                  </h3>
                  <ul className="space-y-3">
                    {d.executive.top_opportunities.map((o, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-white/70">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 text-xs flex items-center justify-center shrink-0 mt-0.5">{i+1}</span>
                        {o}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold text-amber-400 mb-4 flex items-center gap-2">
                    <Brain className="w-4 h-4" /> AI Recommendations
                  </h3>
                  <ul className="space-y-3">
                    {d.executive.ai_recommendations.map((r, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-white/70">
                        <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* AI Summary */}
              <div className="bg-gradient-to-br from-amber-500/10 to-orange-500/5 border border-amber-500/20 rounded-2xl p-6">
                <div className="flex items-center gap-2 mb-3">
                  <Brain className="w-5 h-5 text-amber-400" />
                  <span className="text-amber-400 font-bold text-sm">AI Executive Summary</span>
                  <span className="ml-auto text-white/30 text-xs font-mono">94% confidence</span>
                </div>
                <p className="text-white/80 leading-relaxed">{d.executive.summary}</p>
              </div>
            </div>
          )}

          {/* ── 2. DATA SOURCES ── */}
          {section === 'sources' && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-black">Data Sources Panel</h2>
                <div className="flex gap-4 text-sm">
                  <span className="text-emerald-400 font-bold">{d.sources.filter(s=>s.connected).length} Connected</span>
                  <span className="text-white/40">{d.sources.filter(s=>!s.connected).length} Available</span>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {d.sources.map((src, i) => (
                  <div key={i} className={`border rounded-2xl p-4 transition-all ${src.connected ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-white/3 border-white/10 opacity-60'}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-2xl">{src.icon}</span>
                      {src.connected
                        ? <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                        : <span className="w-2.5 h-2.5 rounded-full bg-white/20" />}
                    </div>
                    <div className="text-white/80 text-sm font-semibold">{src.name}</div>
                    {src.connected
                      ? <div className="text-emerald-400 text-xs mt-1">{src.count.toLocaleString()} reviews</div>
                      : <div className="text-white/30 text-xs mt-1">Not connected</div>}
                    {!src.connected && (
                      <button className="mt-2 text-xs text-amber-400 hover:underline">+ Connect</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── 3. CUSTOMER VOICE ── */}
          {section === 'customer-voice' && (
            <div className="space-y-6">
              <h2 className="text-xl font-black">Customer Voice Intelligence</h2>

              {/* Emotions */}
              <div className="grid grid-cols-2 gap-6">
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold mb-4">Emotion Analysis</h3>
                  <div className="space-y-3">
                    {d.customer_voice.emotions.map((e, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <span className="text-white/70 text-sm w-24">{e.emotion}</span>
                        <div className="flex-1 h-3 bg-white/10 rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-all" style={{ width: `${e.pct}%`, backgroundColor: e.color }} />
                        </div>
                        <span className="text-white/60 text-sm w-8 text-right font-bold">{e.pct}%</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Themes */}
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold mb-4">Business Theme Clusters</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {d.customer_voice.themes.map((t, i) => {
                      const s = t.sentiment === 'positive' ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-400'
                        : t.sentiment === 'negative' ? 'border-red-500/30 bg-red-500/5 text-red-400'
                        : 'border-amber-500/30 bg-amber-500/5 text-amber-400';
                      return (
                        <div key={i} className={`border rounded-xl p-3 ${s}`}>
                          <div className="font-bold text-sm">{t.theme}</div>
                          <div className="text-xs opacity-70 mt-0.5">{t.mentions.toLocaleString()} mentions</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Pain Points */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                <h3 className="font-bold mb-4 text-red-400">Top Pain Points (Ranked)</h3>
                <div className="space-y-3">
                  {d.customer_voice.pain_points.map((p, i) => (
                    <div key={i} className="flex items-center gap-4">
                      <span className="w-6 h-6 rounded-full bg-red-500/20 text-red-400 text-xs flex items-center justify-center font-black shrink-0">{i+1}</span>
                      <span className="flex-1 text-sm text-white/80">{p.issue}</span>
                      <span className="text-white/40 text-sm font-mono">{p.count.toLocaleString()} mentions</span>
                      {p.trend === 'up' && <TrendingUp className="w-4 h-4 text-red-400" />}
                      {p.trend === 'down' && <TrendingDown className="w-4 h-4 text-emerald-400" />}
                      {p.trend === 'stable' && <Minus className="w-4 h-4 text-white/30" />}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-6">
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold mb-3 text-cyan-400">Purchase Motivations</h3>
                  <div className="space-y-2">
                    {d.customer_voice.purchase_motivations.map((m, i) => (
                      <div key={i}>
                        <div className="flex justify-between text-xs text-white/60 mb-1">
                          <span>{m.factor}</span><span>{m.score}%</span>
                        </div>
                        <div className="h-1.5 bg-white/10 rounded-full">
                          <div className="h-full bg-cyan-500/70 rounded-full" style={{ width: `${m.score}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold mb-3 text-emerald-400">Loyalty Drivers</h3>
                  <ul className="space-y-3">
                    {d.customer_voice.loyalty_drivers.map((l, i) => (
                      <li key={i} className="text-sm text-white/70 flex items-start gap-2">
                        <Heart className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />{l}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                  <h3 className="font-bold mb-3 text-red-400">Churn Risk Signals</h3>
                  <ul className="space-y-3">
                    {d.customer_voice.churn_signals.map((c, i) => (
                      <li key={i} className="text-sm text-white/70 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />{c}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* ── 4. COMPETITOR VOICE ── */}
          {section === 'competitor-voice' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black">Competitor Voice Intelligence</h2>
                <select
                  value={selectedComp}
                  onChange={e => setSelectedComp(e.target.value)}
                  className="bg-white/10 border border-white/20 rounded-xl px-4 py-2 text-sm text-white outline-none"
                >
                  {d.competitor_voice.competitors.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* Comparison Table */}
              <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="text-left py-4 px-6 text-white/50 font-mono text-xs uppercase tracking-wider">Dimension</th>
                      <th className="py-4 px-4 text-amber-400 font-bold text-center">Your Brand</th>
                      <th className="py-4 px-4 text-white/60 font-bold text-center">Comp A</th>
                      <th className="py-4 px-4 text-white/60 font-bold text-center">Comp B</th>
                      <th className="py-4 px-4 text-white/60 font-bold text-center">Comp C</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.competitor_voice.dimensions.map((dim, i) => {
                      const max = Math.max(dim.yours, dim.comp_a, dim.comp_b, dim.comp_c);
                      const cell = (v: number) => (
                        <td className="py-3 px-4 text-center">
                          <span className={`font-black text-base ${v === max ? 'text-emerald-400' : 'text-white/60'} ${v === dim.yours && v !== max ? 'text-red-400' : ''}`}>
                            {v}
                          </span>
                        </td>
                      );
                      return (
                        <tr key={i} className={`border-b border-white/5 ${i % 2 === 0 ? '' : 'bg-white/2'}`}>
                          <td className="py-3 px-6 text-white/80">{dim.dimension}</td>
                          {cell(dim.yours)}
                          {cell(dim.comp_a)}
                          {cell(dim.comp_b)}
                          {cell(dim.comp_c)}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Where competitors outperform */}
              <div className="bg-red-500/5 border border-red-500/20 rounded-2xl p-6">
                <h3 className="font-bold text-red-400 mb-4 flex items-center gap-2">
                  <TrendingDown className="w-4 h-4" /> Where Competitors Outperform You
                </h3>
                <div className="grid grid-cols-2 gap-4">
                  {d.competitor_voice.outperformed_by.map((o, i) => (
                    <div key={i} className="bg-black/20 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-bold text-white">{o.area}</span>
                        <span className="text-red-400 text-sm font-bold">Gap: +{o.gap} pts ({o.competitor})</span>
                      </div>
                      <p className="text-white/50 text-xs">Fix: {o.fix}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── 5. GAP DETECTION ── */}
          {section === 'gaps' && (
            <div className="space-y-6">
              <h2 className="text-xl font-black">Feature & Product Gap Detection</h2>
              <div className="space-y-4">
                {d.gaps.map((gap, i) => (
                  <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-6 hover:border-amber-500/30 transition-all">
                    <div className="flex items-start gap-4">
                      <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                        <span className="text-amber-400 font-black text-xl">{gap.demand_score}</span>
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-1">
                          <h3 className="text-white font-black">{gap.title}</h3>
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">{gap.type}</span>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                            gap.difficulty === 'LOW' ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' :
                            gap.difficulty === 'HIGH' ? 'text-red-400 bg-red-500/10 border-red-500/20' :
                            'text-amber-400 bg-amber-500/10 border-amber-500/20'
                          }`}>{gap.difficulty} EFFORT</span>
                        </div>
                        <p className="text-white/60 text-sm leading-relaxed">{gap.description}</p>
                      </div>
                      <div className="grid grid-cols-3 gap-3 shrink-0">
                        <div className="text-center">
                          <div className="text-xs text-white/30 mb-1 font-mono">COMP. ADOPTION</div>
                          <div className={`font-black text-lg ${gap.competitor_adoption === 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                            {gap.competitor_adoption}%
                          </div>
                        </div>
                        <div className="text-center">
                          <div className="text-xs text-white/30 mb-1 font-mono">REVENUE</div>
                          <div className="font-black text-lg text-emerald-400 text-sm">{gap.revenue_potential}</div>
                        </div>
                        <div className="text-center">
                          <div className="text-xs text-white/30 mb-1 font-mono">DEMAND</div>
                          <ScoreBadge score={gap.demand_score} />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── 6. INNOVATION LAB ── */}
          {section === 'innovation' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black flex items-center gap-2">
                  <Lightbulb className="w-6 h-6 text-amber-400" /> AI Innovation Lab
                </h2>
                <span className="text-white/30 text-xs font-mono">FLAGSHIP FEATURE</span>
              </div>

              {/* Tabs */}
              <div className="flex gap-2 flex-wrap">
                {INNOVATION_TABS.map(t => (
                  <button key={t.id} onClick={() => setInnovationTab(t.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                      innovationTab === t.id ? 'bg-amber-500 text-black' : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10'
                    }`}>
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Ideas Grid */}
              <div className="grid grid-cols-1 gap-5">
                {(d.innovation_ideas[innovationTab] || []).map((idea: any, i: number) => (
                  <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-6 hover:border-amber-500/30 transition-all">
                    <div className="flex items-start gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <h3 className="text-white font-black text-lg">{idea.name}</h3>
                          {!idea.competitor_available && (
                            <span className="text-xs bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full font-bold">
                              🟢 NO COMPETITOR HAS THIS
                            </span>
                          )}
                        </div>
                        <p className="text-white/70 text-sm leading-relaxed mb-4">{idea.description}</p>

                        {/* Evidence */}
                        <div className="bg-black/20 rounded-xl p-4 mb-4">
                          <div className="text-xs text-white/30 font-mono mb-2">CUSTOMER EVIDENCE</div>
                          {idea.evidence.map((e: string, ei: number) => (
                            <p key={ei} className="text-white/60 text-sm italic">"{e}"</p>
                          ))}
                          <p className="text-white/30 text-xs mt-2">{idea.conversations.toLocaleString()} supporting conversations analyzed</p>
                        </div>
                      </div>

                      {/* Scores */}
                      <div className="shrink-0 w-48 space-y-3">
                        {[
                          { label: 'Demand Score', value: `${idea.demand_score}/100`, color: 'text-amber-400' },
                          { label: 'Revenue Potential', value: idea.revenue_potential, color: 'text-emerald-400' },
                          { label: 'Complexity', value: idea.complexity, color: idea.complexity === 'LOW' ? 'text-emerald-400' : idea.complexity === 'HIGH' ? 'text-red-400' : 'text-amber-400' },
                          { label: 'AI Confidence', value: `${idea.confidence}%`, color: 'text-cyan-400' },
                        ].map((s, si) => (
                          <div key={si} className="bg-black/20 rounded-lg px-3 py-2">
                            <div className="text-xs text-white/30 font-mono">{s.label}</div>
                            <div className={`font-black text-sm ${s.color}`}>{s.value}</div>
                          </div>
                        ))}
                        <button className="w-full py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold hover:bg-amber-500/20 transition-all flex items-center justify-center gap-2">
                          <Plus className="w-3.5 h-3.5" /> Add to Action Plan
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {(d.innovation_ideas[innovationTab] || []).length === 0 && (
                  <div className="text-center py-16 text-white/30">
                    <Lightbulb className="w-12 h-12 mx-auto mb-3 opacity-30" />
                    <p>Connect more data sources to unlock {innovationTab} innovation ideas</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── 7. KANBAN BOARD ── */}
          {section === 'kanban' && (
            <div className="space-y-4">
              <h2 className="text-xl font-black">Opportunity Prioritization Board</h2>
              <div className="grid grid-cols-4 gap-4">
                {[
                  { title: 'Quick Wins', subtitle: 'High impact, low effort', items: d.kanban.quick_wins, color: 'emerald' },
                  { title: 'Medium-Term', subtitle: '1–3 month projects', items: d.kanban.medium_term, color: 'cyan' },
                  { title: 'Strategic Investments', subtitle: '3–6 month projects', items: d.kanban.strategic, color: 'amber' },
                  { title: 'Long-Term Innovation', subtitle: '6–12+ month horizon', items: d.kanban.long_term, color: 'purple' },
                ].map((col, ci) => (
                  <div key={ci} className="bg-white/3 border border-white/10 rounded-2xl p-4">
                    <div className="mb-4">
                      <div className={`text-sm font-black text-${col.color}-400`}>{col.title}</div>
                      <div className="text-white/30 text-xs">{col.subtitle}</div>
                    </div>
                    <div className="space-y-3">
                      {col.items.map((item, ii) => (
                        <div key={ii} className={`bg-white/5 border border-${col.color}-500/20 rounded-xl p-3`}>
                          <div className="text-white/80 text-xs font-semibold leading-tight mb-2">{item.title}</div>
                          <div className="flex items-center justify-between">
                            <span className={`text-xs font-black text-${col.color}-400`}>{item.revenue}</span>
                            <span className="text-white/30 text-xs font-mono">{item.score}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── 8. REVENUE SIMULATOR ── */}
          {section === 'simulator' && (
            <div className="space-y-6">
              <h2 className="text-xl font-black">Revenue Impact Simulator</h2>
              <div className="grid grid-cols-3 gap-6">
                {/* Selector */}
                <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                  <h3 className="font-bold mb-4 text-white/70 text-sm">Select Opportunity</h3>
                  <div className="space-y-2">
                    {d.simulator.opportunities.map((o, i) => (
                      <button
                        key={i}
                        onClick={() => setSelectedSimOpp(o)}
                        className={`w-full text-left px-4 py-3 rounded-xl text-sm transition-all ${
                          selectedSimOpp === o
                            ? 'bg-amber-500/15 border border-amber-500/30 text-amber-400 font-bold'
                            : 'bg-white/5 border border-white/10 text-white/60 hover:bg-white/8'
                        }`}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Results */}
                <div className="col-span-2">
                  {simResult && (
                    <div>
                      <h3 className="font-bold text-amber-400 mb-4">{selectedSimOpp}</h3>
                      <div className="grid grid-cols-3 gap-4">
                        {[
                          { label: 'Revenue Increase', value: simResult.revenue_increase, color: 'text-emerald-400' },
                          { label: 'Profit Increase', value: simResult.profit_increase, color: 'text-emerald-400' },
                          { label: 'Satisfaction Improvement', value: simResult.satisfaction_improvement, color: 'text-cyan-400' },
                          { label: 'Retention Improvement', value: simResult.retention_improvement, color: 'text-cyan-400' },
                          { label: 'Market Share Growth', value: simResult.market_share_growth, color: 'text-amber-400' },
                          { label: 'CLV Increase', value: simResult.clv_increase, color: 'text-amber-400' },
                          { label: 'Expected ROI', value: simResult.roi, color: 'text-emerald-400' },
                          { label: 'Implementation Cost', value: simResult.impl_cost, color: 'text-white' },
                          { label: 'Payback Period', value: simResult.payback, color: 'text-purple-400' },
                        ].map((stat, i) => (
                          <div key={i} className="bg-white/5 border border-white/10 rounded-2xl p-4 text-center">
                            <div className={`text-xl font-black ${stat.color}`}>{stat.value}</div>
                            <div className="text-white/40 text-xs font-mono mt-1">{stat.label}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── 9. ACTION CENTER ── */}
          {section === 'actions' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black flex items-center gap-2">
                  <Zap className="w-6 h-6 text-amber-400" /> AI Action Center
                </h2>
                <div className="text-white/40 text-sm">{d.actions.length} prioritized actions</div>
              </div>

              <div className="space-y-4">
                {d.actions.map((action, i) => {
                  const status = actionStatuses[i] || 'pending';
                  return (
                    <div key={i} className={`border rounded-2xl p-6 transition-all ${
                      status === 'done' ? 'bg-emerald-500/5 border-emerald-500/20 opacity-70' :
                      status === 'in-progress' ? 'bg-amber-500/5 border-amber-500/20' :
                      'bg-white/5 border-white/10'
                    }`}>
                      <div className="flex items-start gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <PriorityBadge p={action.priority} />
                            {status === 'done' && <span className="text-xs text-emerald-400 font-bold">✓ DONE</span>}
                            {status === 'in-progress' && <span className="text-xs text-amber-400 font-bold">⚡ IN PROGRESS</span>}
                          </div>
                          <h3 className="text-white font-black mb-1">{action.objective}</h3>
                          <p className="text-white/60 text-sm mb-2">{action.why}</p>
                          <blockquote className="text-white/40 text-xs italic border-l-2 border-amber-500/30 pl-3 mb-3">
                            {action.evidence}
                          </blockquote>
                          <div className="grid grid-cols-3 gap-4 text-xs">
                            <div>
                              <span className="text-white/30 font-mono">EXPECTED OUTCOME</span>
                              <p className="text-white/70 mt-1">{action.outcome}</p>
                            </div>
                            <div>
                              <span className="text-white/30 font-mono">DEPARTMENTS</span>
                              <p className="text-white/70 mt-1">{action.departments.join(', ')}</p>
                            </div>
                            <div>
                              <span className="text-white/30 font-mono">TIMELINE</span>
                              <p className="text-white/70 mt-1">{action.timeline}</p>
                            </div>
                          </div>
                          <div className="mt-3">
                            <span className="text-white/30 text-xs font-mono">SUCCESS KPIs</span>
                            <div className="flex flex-wrap gap-2 mt-1">
                              {action.kpis.map((k, ki) => (
                                <span key={ki} className="text-xs bg-white/5 border border-white/10 rounded-full px-3 py-1 text-white/50">{k}</span>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 flex flex-col gap-2">
                          <div className="text-right mb-2">
                            <div className="text-xs text-white/30 font-mono">EST. ROI</div>
                            <div className="text-emerald-400 font-black">{action.roi}</div>
                          </div>
                          <button
                            onClick={() => toggleAction(i, 'in-progress')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                              status === 'in-progress'
                                ? 'bg-amber-500 text-black'
                                : 'bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
                            }`}
                          >
                            {status === 'in-progress' ? '⚡ In Progress' : 'Mark In Progress'}
                          </button>
                          <button
                            onClick={() => toggleAction(i, 'done')}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                              status === 'done'
                                ? 'bg-emerald-500 text-black'
                                : 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'
                            }`}
                          >
                            {status === 'done' ? '✓ Done' : 'Mark as Done'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
