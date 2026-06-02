'use client';
import React, { useState, useCallback, useRef } from 'react';
import {
  Cpu, Zap, Target, BrainCircuit, BarChart3, ChevronRight, Menu,
  Sparkles, AlertCircle, CheckCircle, RefreshCw, Calendar, DollarSign,
  Users, TrendingUp, Database, ArrowRight, Shield, Star, FileDown,
  Globe, Clock, Award, MapPin, Languages, Lightbulb, Flag,
} from 'lucide-react';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// Logo & brand assets
const MAA_LOGO  = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo99.jpg';
const MAA_COLOR = '#F97316';

// ─── Types ────────────────────────────────────────────────────────────────────
type WeekAction = {
  week: number;
  focus: string;
  actions: string[];
  budget_this_week: string;
  expected_output: string;
};

type ChannelTactic = {
  channel: string;
  budget_percent: number;
  specific_content_types: string[];
  posting_frequency: string;
  target_metric: string;
  first_30_day_action: string;
  arabic_content_ratio?: string;
  best_posting_times?: string;
};

type ContentPillar = {
  pillar: string;
  percentage: number;
  example_content_ideas: string[];
  reason?: string;
  arabic_angle?: string;
};

type Milestone = {
  day: number;
  milestone: string;
  success_metric: string;
};

type MenaSpecific = {
  ramadan_strategy?: string;
  arabic_content_approach?: string;
  local_influencer_tier?: string;
  whatsapp_strategy?: string;
  cultural_considerations?: string;
};

type StrategyData = {
  strategy_title?: string;
  executive_summary?: string;
  week_by_week_actions?: WeekAction[];
  channel_tactics?: ChannelTactic[];
  content_pillars?: ContentPillar[];
  budget_breakdown?: Record<string, string>;
  kpi_targets?: {
    month_1?: Record<string, string>;
    month_3?: Record<string, string>;
    [key: string]: Record<string, string> | undefined;
  };
  quick_wins_first_week?: string[];
  risk_factors?: Array<{ risk: string; mitigation: string; probability: string; impact?: string }>;
  competitor_gaps_to_exploit?: string[];
  mena_specific_tactics?: MenaSpecific;
  '90_day_milestones'?: Milestone[];
  _model_used?: string;
  _language?: string;
};

type StrategyScore = {
  overall_score: number;
  grade: string;
  dimensions: Array<{ label: string; score: number; comment?: string }>;
  recommendations: string[];
  strengths?: string[];
  weaknesses?: string[];
  confidence: number;
};

type CompetitorInsight = {
  gap: string;
  tactic: string;
  priority: 'High' | 'Medium' | 'Low';
};

// ─── Colors ───────────────────────────────────────────────────────────────────
const CH_COLORS: Record<string, string> = {
  Instagram: '#E1306C', TikTok: '#69C9D0', LinkedIn: '#0A66C2',
  Facebook: '#1877F2', Google: '#4285F4', YouTube: '#FF0000',
  Twitter: '#1D9BF0', 'Twitter/X': '#1D9BF0', Snapchat: '#FFFC00',
  WhatsApp: '#25D366', Email: '#F97316', Other: '#8B5CF6',
};

// ─── Fetch helper ─────────────────────────────────────────────────────────────
async function apiFetch<T>(endpoint: string, payload: object, retries = 2): Promise<T> {
  let lastErr: Error = new Error('Unknown error');
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BACKEND}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as { detail?: string }).detail ?? `Error ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// ─── PDF EXPORT ───────────────────────────────────────────────────────────────
function exportStrategyPDF(
  strategy: StrategyData,
  brandName: string,
  score: StrategyScore | null,
  language: string = 'en',
) {
  const isArabic  = language === 'ar' || strategy._language === 'ar';
  const dir        = isArabic ? 'rtl' : 'ltr';
  const fontFamily = isArabic
    ? "'Cairo', 'Tajawal', 'Noto Sans Arabic', Arial, sans-serif"
    : "'Inter', Arial, sans-serif";

  const date = new Date().toLocaleDateString(isArabic ? 'ar-SA' : 'en-GB', {
    day: 'numeric', month: 'long', year: 'numeric',
  });

  const riskColor = (p: string) =>
    p === 'High' || p === 'مرتفع'   ? '#dc2626' :
    p === 'Medium' || p === 'متوسط' ? '#d97706' : '#16a34a';

  // ── Section builders ──────────────────────────────────────────────────────
  const weeksHTML = (strategy.week_by_week_actions ?? []).map(w => `
    <div class="week-block">
      <div class="week-header">
        <span class="week-num">${isArabic ? 'الأسبوع' : 'WEEK'} ${w.week}</span>
        <span class="week-focus">${w.focus}</span>
        <span class="week-budget">${w.budget_this_week}</span>
      </div>
      <ul class="action-list">
        ${(w.actions ?? []).map(a => `<li>${a}</li>`).join('')}
      </ul>
      <div class="expected-output">
        ${isArabic ? 'النتيجة المتوقعة' : 'Expected Output'}: <strong>${w.expected_output}</strong>
      </div>
    </div>
  `).join('');

  const channelsHTML = (strategy.channel_tactics ?? []).map(ch => `
    <div class="channel-block">
      <div class="channel-name" style="border-${isArabic ? 'right' : 'left'}:4px solid ${CH_COLORS[ch.channel] || MAA_COLOR}">
        ${ch.channel}
        <span class="channel-pct">${ch.budget_percent}%</span>
      </div>
      <div class="channel-grid">
        <div class="channel-detail">
          <span class="detail-label">${isArabic ? 'التردد' : 'Frequency'}</span>
          <span>${ch.posting_frequency}</span>
        </div>
        <div class="channel-detail">
          <span class="detail-label">KPI</span>
          <span style="color:${MAA_COLOR};font-weight:700">${ch.target_metric}</span>
        </div>
        <div class="channel-detail">
          <span class="detail-label">${isArabic ? 'الخطوة الأولى' : 'First Step'}</span>
          <span>${ch.first_30_day_action}</span>
        </div>
        ${ch.arabic_content_ratio ? `
        <div class="channel-detail">
          <span class="detail-label">${isArabic ? 'نسبة المحتوى العربي' : 'Arabic Ratio'}</span>
          <span>${ch.arabic_content_ratio}</span>
        </div>` : ''}
        ${ch.best_posting_times ? `
        <div class="channel-detail">
          <span class="detail-label">${isArabic ? 'أفضل أوقات النشر' : 'Best Times'}</span>
          <span>${ch.best_posting_times}</span>
        </div>` : ''}
      </div>
      ${ch.specific_content_types?.length ? `
      <div class="tags-row">
        ${ch.specific_content_types.map(t => `<span class="tag">${t}</span>`).join('')}
      </div>` : ''}
    </div>
  `).join('');

  const budgetHTML = Object.entries(strategy.budget_breakdown ?? {}).map(([k, v]) => `
    <tr>
      <td class="budget-key">${k.replace(/_/g, ' ')}</td>
      <td class="budget-val">${v}</td>
    </tr>
  `).join('');

  const kpisHTML = Object.entries(strategy.kpi_targets ?? {}).map(([period, targets]) => `
    <div class="kpi-period">
      <div class="kpi-period-label">${period.replace(/_/g, ' ').toUpperCase()}</div>
      <div class="kpi-grid">
        ${Object.entries(targets as Record<string,string>).map(([k,v]) => `
        <div class="kpi-cell">
          <div class="kpi-key">${k.replace(/_/g,' ')}</div>
          <div class="kpi-val">${v}</div>
        </div>`).join('')}
      </div>
    </div>
  `).join('');

  const risksHTML = (strategy.risk_factors ?? []).map(r => `
    <div class="risk-item">
      <div class="risk-top">
        <span class="risk-name">${r.risk}</span>
        <span class="risk-badge" style="background:${riskColor(r.probability)}22;color:${riskColor(r.probability)};border:1px solid ${riskColor(r.probability)}44">
          ${r.probability}
        </span>
      </div>
      <div class="risk-mitigation">
        <strong>${isArabic ? 'الحل' : 'Mitigation'}:</strong> ${r.mitigation}
      </div>
      ${r.impact ? `<div class="risk-impact"><strong>${isArabic ? 'التأثير' : 'Impact'}:</strong> ${r.impact}</div>` : ''}
    </div>
  `).join('');

  const milestoneHTML = (strategy['90_day_milestones'] ?? []).map(m => `
    <div class="milestone-item">
      <div class="milestone-day" style="background:${MAA_COLOR}">${isArabic ? 'يوم' : 'Day'} ${m.day}</div>
      <div class="milestone-body">
        <div class="milestone-title">${m.milestone}</div>
        <div class="milestone-metric">${isArabic ? 'مقياس النجاح' : 'Success metric'}: ${m.success_metric}</div>
      </div>
    </div>
  `).join('');

  const menaHTML = strategy.mena_specific_tactics ? `
    <div class="mena-section">
      ${[
        ['ramadan_strategy', isArabic ? 'استراتيجية رمضان' : 'Ramadan Strategy'],
        ['arabic_content_approach', isArabic ? 'نهج المحتوى العربي' : 'Arabic Content Approach'],
        ['local_influencer_tier', isArabic ? 'طبقة المؤثرين المحليين' : 'Influencer Tier'],
        ['whatsapp_strategy', isArabic ? 'استراتيجية واتساب' : 'WhatsApp Strategy'],
        ['cultural_considerations', isArabic ? 'الاعتبارات الثقافية' : 'Cultural Considerations'],
      ].filter(([k]) => strategy.mena_specific_tactics![k as keyof MenaSpecific]).map(([k, label]) => `
      <div class="mena-item">
        <div class="mena-label">${label}</div>
        <div class="mena-body">${strategy.mena_specific_tactics![k as keyof MenaSpecific]}</div>
      </div>`).join('')}
    </div>
  ` : '';

  const pillarsHTML = (strategy.content_pillars ?? []).map(p => `
    <div class="pillar-item">
      <div class="pillar-top">
        <span class="pillar-name">${p.pillar}</span>
        <span class="pillar-pct" style="background:${MAA_COLOR}22;color:${MAA_COLOR}">${p.percentage}%</span>
      </div>
      ${p.reason ? `<div class="pillar-reason">${p.reason}</div>` : ''}
      ${p.arabic_angle ? `<div class="pillar-arabic"><strong>${isArabic ? 'الزاوية العربية' : 'Arabic Angle'}:</strong> ${p.arabic_angle}</div>` : ''}
      <ul class="pillar-ideas">
        ${(p.example_content_ideas ?? []).map(i => `<li>${i}</li>`).join('')}
      </ul>
    </div>
  `).join('');

  const scoreHTML = score ? `
    <div class="section">
      <h2 class="section-title">
        ${isArabic ? 'تقييم نيموترون' : 'Nemotron Intelligence Score'} —
        <span style="color:${MAA_COLOR}">${score.grade} · ${score.overall_score.toFixed(1)}/10</span>
      </h2>
      <p class="score-conf">${score.confidence}% ${isArabic ? 'ثقة النموذج' : 'model confidence'}</p>
      <div class="score-dims">
        ${(score.dimensions ?? []).map(d => `
        <div class="score-dim">
          <div class="dim-top">
            <span class="dim-label">${d.label}</span>
            <span class="dim-val" style="color:${d.score >= 8 ? '#16a34a' : d.score >= 6 ? MAA_COLOR : '#dc2626'}">${d.score.toFixed(1)}</span>
          </div>
          <div class="dim-bar-bg"><div class="dim-bar" style="width:${d.score*10}%;background:${d.score>=8?'#16a34a':d.score>=6?MAA_COLOR:'#dc2626'}"></div></div>
          ${d.comment ? `<div class="dim-comment">${d.comment}</div>` : ''}
        </div>`).join('')}
      </div>
      ${score.strengths?.length ? `
      <div class="score-strengths">
        <strong>${isArabic ? 'نقاط القوة' : 'Strengths'}:</strong>
        ${score.strengths.map(s => `<span class="strength-tag">${s}</span>`).join('')}
      </div>` : ''}
      ${score.weaknesses?.length ? `
      <div class="score-weaknesses">
        <strong>${isArabic ? 'نقاط التحسين' : 'Improvements'}:</strong>
        ${score.weaknesses.map(w => `<span class="weakness-tag">${w}</span>`).join('')}
      </div>` : ''}
      <div class="recommendations">
        <strong>${isArabic ? 'التوصيات' : 'Recommendations'}:</strong>
        <ol>
          ${(score.recommendations ?? []).map(r => `<li>${r}</li>`).join('')}
        </ol>
      </div>
    </div>
  ` : '';

  // ── Full HTML document ────────────────────────────────────────────────────
  const html = `<!DOCTYPE html>
<html lang="${isArabic ? 'ar' : 'en'}" dir="${dir}">
<head>
<meta charset="utf-8">
<title>${brandName} — MAA OS Strategy Report</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;600;700;900&family=Tajawal:wght@300;400;500;700&family=Inter:wght@300;400;500;600;700;900&display=swap" rel="stylesheet">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }

  body {
    font-family: ${fontFamily};
    direction: ${dir};
    color: #1a1a1a;
    background: #fff;
    font-size: 12px;
    line-height: 1.65;
  }

  /* ── LETTERHEAD ─────────────────────────────────────────────────────── */
  .letterhead {
    background: #0D1117;
    padding: 28px 48px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    page-break-after: avoid;
  }
  .lh-left {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .lh-logo {
    width: 54px;
    height: 54px;
    border-radius: 10px;
    object-fit: contain;
    background: #fff;
  }
  .lh-brand {
    display: flex;
    flex-direction: column;
  }
  .lh-name {
    font-size: 20px;
    font-weight: 900;
    color: #fff;
    letter-spacing: 0.5px;
    text-transform: uppercase;
  }
  .lh-tagline {
    font-size: 9px;
    color: #6B7280;
    letter-spacing: 2px;
    text-transform: uppercase;
    margin-top: 2px;
  }
  .lh-right {
    text-align: ${isArabic ? 'left' : 'right'};
  }
  .lh-doc-type {
    font-size: 11px;
    color: ${MAA_COLOR};
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 1.5px;
  }
  .lh-date {
    font-size: 10px;
    color: #6B7280;
    margin-top: 4px;
  }
  .lh-confidential {
    font-size: 9px;
    color: #374151;
    margin-top: 2px;
    letter-spacing: 1px;
    text-transform: uppercase;
  }

  /* ── ORANGE STRIPE ─────────────────────────────────────────────────── */
  .orange-stripe {
    height: 4px;
    background: linear-gradient(90deg, ${MAA_COLOR}, #FB923C, ${MAA_COLOR});
  }

  /* ── META STRIP ────────────────────────────────────────────────────── */
  .meta-strip {
    background: #F4F6F9;
    border-bottom: 1px solid #E2E8F0;
    padding: 14px 48px;
    display: flex;
    gap: 0;
  }
  .meta-cell {
    flex: 1;
    border-${isArabic ? 'left' : 'right'}: 1px solid #E2E8F0;
    padding: 0 24px 0 0;
    margin-${isArabic ? 'left' : 'right'}: 24px;
  }
  .meta-cell:last-child { border: none; margin: 0; padding: 0; }
  .meta-key {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 1.5px;
    color: #9CA3AF;
    margin-bottom: 3px;
  }
  .meta-val {
    font-size: 13px;
    font-weight: 700;
    color: #111827;
  }

  /* ── COVER BLOCK ────────────────────────────────────────────────────── */
  .cover-block {
    background: #0D1117;
    padding: 40px 48px 36px;
    border-bottom: 1px solid #1F2937;
  }
  .cover-report-type {
    font-size: 10px;
    letter-spacing: 3px;
    color: ${MAA_COLOR};
    text-transform: uppercase;
    font-weight: 700;
    margin-bottom: 10px;
  }
  .cover-title {
    font-size: 28px;
    font-weight: 900;
    color: #fff;
    line-height: 1.2;
    margin-bottom: 8px;
    letter-spacing: -0.3px;
  }
  .cover-brand {
    font-size: 16px;
    color: #6B7280;
    font-weight: 400;
  }
  .cover-exec {
    margin-top: 20px;
    background: rgba(249,115,22,0.1);
    border-${isArabic ? 'right' : 'left'}: 4px solid ${MAA_COLOR};
    padding: 14px 18px;
    color: #D1D5DB;
    font-size: 12.5px;
    line-height: 1.75;
    font-style: italic;
  }

  /* ── BODY ───────────────────────────────────────────────────────────── */
  .body-wrap { padding: 0 48px 48px; }

  /* ── SECTION ────────────────────────────────────────────────────────── */
  .section { margin-top: 36px; page-break-inside: avoid; }
  .section-title {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 2.5px;
    color: #6B7280;
    border-bottom: 2px solid ${MAA_COLOR};
    padding-bottom: 8px;
    margin-bottom: 18px;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .section-title::before {
    content: '';
    display: inline-block;
    width: 6px;
    height: 6px;
    background: ${MAA_COLOR};
    border-radius: 50%;
  }

  /* ── QUICK WINS ─────────────────────────────────────────────────────── */
  .quick-wins-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }
  .qw-item {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    background: #F9FAFB;
    border: 1px solid #E5E7EB;
    border-${isArabic ? 'right' : 'left'}: 3px solid ${MAA_COLOR};
    padding: 10px 12px;
    border-radius: 4px;
    font-size: 11.5px;
  }
  .qw-num {
    background: ${MAA_COLOR};
    color: #fff;
    font-size: 9px;
    font-weight: 900;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-top: 1px;
  }

  /* ── WEEK BLOCKS ────────────────────────────────────────────────────── */
  .week-block {
    border: 1px solid #E5E7EB;
    border-radius: 6px;
    padding: 14px 16px;
    margin-bottom: 10px;
    page-break-inside: avoid;
  }
  .week-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 10px;
    flex-wrap: wrap;
  }
  .week-num {
    background: #0D1117;
    color: ${MAA_COLOR};
    font-size: 9px;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding: 3px 10px;
    border-radius: 4px;
    white-space: nowrap;
  }
  .week-focus { font-weight: 700; font-size: 13px; flex: 1; color: #111827; }
  .week-budget {
    font-size: 11px;
    color: ${MAA_COLOR};
    font-weight: 700;
    background: rgba(249,115,22,0.1);
    padding: 3px 8px;
    border-radius: 4px;
    white-space: nowrap;
  }
  .action-list { padding-${isArabic ? 'right' : 'left'}: 20px; margin-bottom: 8px; }
  .action-list li { margin-bottom: 4px; font-size: 11.5px; color: #374151; }
  .expected-output {
    font-size: 10.5px;
    color: #16a34a;
    background: #F0FDF4;
    border: 1px solid #BBF7D0;
    padding: 6px 10px;
    border-radius: 4px;
    margin-top: 6px;
  }

  /* ── CHANNELS ───────────────────────────────────────────────────────── */
  .channel-block {
    border: 1px solid #E5E7EB;
    border-radius: 6px;
    padding: 14px 16px;
    margin-bottom: 10px;
    page-break-inside: avoid;
  }
  .channel-name {
    font-size: 15px;
    font-weight: 900;
    color: #111827;
    padding-${isArabic ? 'right' : 'left'}: 12px;
    margin-bottom: 10px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .channel-pct {
    font-size: 18px;
    font-weight: 900;
    color: ${MAA_COLOR};
  }
  .channel-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 6px;
    margin-bottom: 8px;
  }
  .channel-detail { font-size: 11px; }
  .detail-label {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #9CA3AF;
    display: block;
    margin-bottom: 2px;
  }
  .tags-row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
  .tag {
    font-size: 9px;
    background: #F3F4F6;
    border: 1px solid #E5E7EB;
    color: #374151;
    padding: 3px 8px;
    border-radius: 20px;
    font-weight: 600;
  }

  /* ── BUDGET TABLE ───────────────────────────────────────────────────── */
  .budget-table { width: 100%; border-collapse: collapse; }
  .budget-table tr { border-bottom: 1px solid #F3F4F6; }
  .budget-table tr:last-child { border-bottom: none; }
  .budget-key {
    padding: 9px 12px;
    font-size: 11.5px;
    color: #6B7280;
    text-transform: capitalize;
    width: 55%;
  }
  .budget-val {
    padding: 9px 12px;
    font-size: 12px;
    font-weight: 700;
    color: ${MAA_COLOR};
    text-align: ${isArabic ? 'left' : 'right'};
  }

  /* ── KPIs ───────────────────────────────────────────────────────────── */
  .kpi-period { margin-bottom: 20px; }
  .kpi-period-label {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 2px;
    color: #6B7280;
    font-weight: 700;
    margin-bottom: 10px;
    padding-bottom: 4px;
    border-bottom: 1px solid #F3F4F6;
  }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .kpi-cell {
    background: #F9FAFB;
    border: 1px solid #E5E7EB;
    border-radius: 6px;
    padding: 10px 12px;
  }
  .kpi-key {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 1px;
    color: #9CA3AF;
    margin-bottom: 4px;
  }
  .kpi-val {
    font-size: 14px;
    font-weight: 900;
    color: #111827;
  }

  /* ── RISK ───────────────────────────────────────────────────────────── */
  .risk-item {
    border: 1px solid #E5E7EB;
    border-radius: 6px;
    padding: 12px 14px;
    margin-bottom: 8px;
    page-break-inside: avoid;
  }
  .risk-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 6px;
  }
  .risk-name { font-size: 12px; font-weight: 700; color: #111827; }
  .risk-badge {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    padding: 2px 8px;
    border-radius: 20px;
    letter-spacing: 0.5px;
    white-space: nowrap;
  }
  .risk-mitigation { font-size: 11px; color: #374151; margin-bottom: 4px; }
  .risk-impact { font-size: 10.5px; color: #6B7280; font-style: italic; }

  /* ── MILESTONES ─────────────────────────────────────────────────────── */
  .milestones-row {
    display: flex;
    gap: 12px;
  }
  .milestone-item {
    flex: 1;
    border: 1px solid #E5E7EB;
    border-radius: 8px;
    overflow: hidden;
  }
  .milestone-day {
    padding: 8px 14px;
    font-size: 11px;
    font-weight: 900;
    color: #fff;
    text-transform: uppercase;
    letter-spacing: 1px;
  }
  .milestone-body { padding: 12px 14px; }
  .milestone-title { font-size: 12px; font-weight: 700; color: #111827; margin-bottom: 5px; }
  .milestone-metric { font-size: 10.5px; color: #6B7280; }

  /* ── MENA TACTICS ───────────────────────────────────────────────────── */
  .mena-item {
    border: 1px solid #FED7AA;
    background: #FFF7ED;
    border-radius: 6px;
    padding: 12px 14px;
    margin-bottom: 8px;
  }
  .mena-label {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 1.5px;
    color: ${MAA_COLOR};
    font-weight: 700;
    margin-bottom: 5px;
  }
  .mena-body { font-size: 11.5px; color: #374151; line-height: 1.6; }

  /* ── CONTENT PILLARS ────────────────────────────────────────────────── */
  .pillar-item {
    border: 1px solid #E5E7EB;
    border-radius: 6px;
    padding: 12px 14px;
    margin-bottom: 8px;
  }
  .pillar-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 6px;
  }
  .pillar-name { font-size: 13px; font-weight: 700; color: #111827; }
  .pillar-pct { font-size: 12px; font-weight: 900; padding: 3px 10px; border-radius: 20px; }
  .pillar-reason { font-size: 11px; color: #6B7280; margin-bottom: 6px; font-style: italic; }
  .pillar-arabic { font-size: 11px; color: #374151; margin-bottom: 6px; }
  .pillar-ideas { padding-${isArabic ? 'right' : 'left'}: 18px; }
  .pillar-ideas li { font-size: 11px; color: #374151; margin-bottom: 3px; }

  /* ── SCORE ──────────────────────────────────────────────────────────── */
  .score-conf { font-size: 11px; color: #6B7280; margin-bottom: 14px; }
  .score-dims { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; }
  .score-dim { }
  .dim-top { display: flex; justify-content: space-between; margin-bottom: 4px; }
  .dim-label { font-size: 11px; color: #374151; }
  .dim-val { font-size: 11px; font-weight: 900; }
  .dim-bar-bg { height: 5px; background: #F3F4F6; border-radius: 3px; margin-bottom: 3px; }
  .dim-bar { height: 100%; border-radius: 3px; }
  .dim-comment { font-size: 10px; color: #9CA3AF; font-style: italic; }
  .score-strengths, .score-weaknesses { margin-bottom: 10px; font-size: 11px; }
  .strength-tag {
    display: inline-block;
    background: #F0FDF4;
    color: #16a34a;
    border: 1px solid #BBF7D0;
    border-radius: 20px;
    padding: 2px 8px;
    font-size: 10px;
    font-weight: 700;
    margin: 2px;
  }
  .weakness-tag {
    display: inline-block;
    background: #FFF7ED;
    color: ${MAA_COLOR};
    border: 1px solid #FED7AA;
    border-radius: 20px;
    padding: 2px 8px;
    font-size: 10px;
    font-weight: 700;
    margin: 2px;
  }
  .recommendations { font-size: 11.5px; }
  .recommendations ol { padding-${isArabic ? 'right' : 'left'}: 18px; margin-top: 6px; }
  .recommendations li { margin-bottom: 5px; color: #374151; }

  /* ── FOOTER ─────────────────────────────────────────────────────────── */
  .pdf-footer {
    margin-top: 48px;
    border-top: 1px solid #E5E7EB;
    padding: 18px 48px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #F9FAFB;
    font-size: 9px;
    color: #9CA3AF;
    text-transform: uppercase;
    letter-spacing: 1px;
  }
  .footer-logo-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .footer-logo {
    width: 22px;
    height: 22px;
    border-radius: 4px;
    object-fit: contain;
  }

  /* ── PRINT ──────────────────────────────────────────────────────────── */
  @media print {
    body { font-size: 11px; }
    .section { page-break-inside: avoid; }
    .week-block, .channel-block, .risk-item, .milestone-item, .pillar-item {
      page-break-inside: avoid;
    }
    .letterhead { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .orange-stripe { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .cover-block { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>

<!-- ══ LETTERHEAD ══════════════════════════════════════════════════════ -->
<div class="letterhead">
  <div class="lh-left">
    <img class="lh-logo" src="${MAA_LOGO}" alt="MAA OS Logo" crossorigin="anonymous" />
    <div class="lh-brand">
      <div class="lh-name">Marketing As Art OS</div>
      <div class="lh-tagline">Arabic-Native Autonomous AI Marketing · 17 NVIDIA Models</div>
    </div>
  </div>
  <div class="lh-right">
    <div class="lh-doc-type">Strategy Intelligence Report</div>
    <div class="lh-date">${date}</div>
    <div class="lh-confidential">Confidential · Generated by MAA Neural OS</div>
  </div>
</div>
<div class="orange-stripe"></div>

<!-- ══ META STRIP ══════════════════════════════════════════════════════ -->
<div class="meta-strip">
  <div class="meta-cell">
    <div class="meta-key">${isArabic ? 'العلامة التجارية' : 'Brand'}</div>
    <div class="meta-val">${brandName}</div>
  </div>
  <div class="meta-cell">
    <div class="meta-key">${isArabic ? 'النموذج' : 'Engine'}</div>
    <div class="meta-val">${strategy._model_used?.split('/').pop() || 'nemotron-70b'}</div>
  </div>
  <div class="meta-cell">
    <div class="meta-key">${isArabic ? 'اللغة' : 'Language'}</div>
    <div class="meta-val">${isArabic ? 'عربي أصلي' : 'English'}</div>
  </div>
  ${score ? `
  <div class="meta-cell">
    <div class="meta-key">${isArabic ? 'التقييم' : 'Score'}</div>
    <div class="meta-val" style="color:${MAA_COLOR}">${score.grade} · ${score.overall_score.toFixed(1)}/10</div>
  </div>` : ''}
  <div class="meta-cell">
    <div class="meta-key">${isArabic ? 'التاريخ' : 'Generated'}</div>
    <div class="meta-val">${date}</div>
  </div>
</div>

<!-- ══ COVER / TITLE ═══════════════════════════════════════════════════ -->
<div class="cover-block">
  <div class="cover-report-type">
    ${isArabic ? 'استراتيجية تسويق تفصيلية' : 'Detailed Marketing Strategy'} · MAA OS
  </div>
  <div class="cover-title">${strategy.strategy_title || (isArabic ? 'خطة تسويق مفصلة' : 'Full Marketing Strategy Plan')}</div>
  <div class="cover-brand">${isArabic ? 'لصالح' : 'Prepared for'} ${brandName}</div>
  ${strategy.executive_summary ? `
  <div class="cover-exec">${strategy.executive_summary}</div>` : ''}
</div>

<!-- ══ BODY ═════════════════════════════════════════════════════════════ -->
<div class="body-wrap">

  <!-- Quick Wins -->
  ${(strategy.quick_wins_first_week?.length ?? 0) > 0 ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'انتصارات الأسبوع الأول' : 'Quick Wins — Do These This Week'}</h2>
    <div class="quick-wins-grid">
      ${(strategy.quick_wins_first_week ?? []).map((w, i) => `
      <div class="qw-item">
        <span class="qw-num">${i + 1}</span>
        <span>${w}</span>
      </div>`).join('')}
    </div>
  </div>` : ''}

  <!-- 90-Day Milestones -->
  ${milestoneHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'معالم 90 يوم' : '90-Day Milestones'}</h2>
    <div class="milestones-row">${milestoneHTML}</div>
  </div>` : ''}

  <!-- Week by Week -->
  ${weeksHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'خطة أسبوع بأسبوع' : 'Week-by-Week Action Plan'}</h2>
    ${weeksHTML}
  </div>` : ''}

  <!-- Channels -->
  ${channelsHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'استراتيجية القنوات' : 'Channel Tactics'}</h2>
    ${channelsHTML}
  </div>` : ''}

  <!-- MENA Specific Tactics -->
  ${menaHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'تكتيكات السوق الخليجي' : 'MENA-Specific Tactics'}</h2>
    ${menaHTML}
  </div>` : ''}

  <!-- Content Pillars -->
  ${pillarsHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'محاور المحتوى' : 'Content Pillars'}</h2>
    ${pillarsHTML}
  </div>` : ''}

  <!-- Budget -->
  ${budgetHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'توزيع الميزانية' : 'Budget Breakdown'}</h2>
    <table class="budget-table">${budgetHTML}</table>
  </div>` : ''}

  <!-- KPIs -->
  ${kpisHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'مستهدفات الأداء' : 'KPI Targets'}</h2>
    ${kpisHTML}
  </div>` : ''}

  <!-- Risks -->
  ${risksHTML ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'عوامل المخاطرة' : 'Risk Factors'}</h2>
    ${risksHTML}
  </div>` : ''}

  <!-- Competitor Gaps -->
  ${(strategy.competitor_gaps_to_exploit?.length ?? 0) > 0 ? `
  <div class="section">
    <h2 class="section-title">${isArabic ? 'فجوات المنافسين للاستغلال' : 'Competitor Gaps to Exploit'}</h2>
    <ul class="action-list">
      ${(strategy.competitor_gaps_to_exploit ?? []).map(g => `<li>${g}</li>`).join('')}
    </ul>
  </div>` : ''}

  <!-- Score -->
  ${scoreHTML}

</div><!-- /body-wrap -->

<!-- ══ FOOTER ═══════════════════════════════════════════════════════════ -->
<div class="pdf-footer">
  <div class="footer-logo-row">
    <img class="footer-logo" src="${MAA_LOGO}" alt="MAA" crossorigin="anonymous" />
    <span>Marketing As Art OS — Intelligence Report</span>
  </div>
  <span>contact@marketingasart.online · marketingasart.art</span>
  <span>${date} · Confidential</span>
</div>

</body>
</html>`;

  const w = window.open('', '_blank', 'width=1100,height=900,scrollbars=yes');
  if (!w) { alert('Pop-up blocked. Please allow pop-ups for this site.'); return; }
  w.document.write(html);
  w.document.close();
  // Wait for fonts + logo to load
  w.onload = () => setTimeout(() => w.print(), 1200);
  setTimeout(() => { try { w.print(); } catch (_) {} }, 2000);
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function StrategyEngine() {
  const [form, setForm] = useState({
    brand_name: '', industry: '', budget: '', goals: '',
    channels: 'Instagram, TikTok, LinkedIn',
    timeframe: '90 days', target_market: '', current_challenges: '',
    language: 'en',
  });
  const set = (k: string, v: string) => setForm(prev => ({ ...prev, [k]: v }));

  const [loading, setLoading]                       = useState(false);
  const [strategy, setStrategy]                     = useState<StrategyData | null>(null);
  const [error, setError]                           = useState<string | null>(null);
  const [activeWeek, setActiveWeek]                 = useState(0);
  const [activeSection, setActiveSection]           = useState<'weeks'|'channels'|'budget'|'kpis'|'risks'|'mena'|'pillars'>('weeks');
  const [loadingScore, setLoadingScore]             = useState(false);
  const [strategyScore, setStrategyScore]           = useState<StrategyScore | null>(null);
  const [errorScore, setErrorScore]                 = useState<string | null>(null);
  const [loadingCompetitor, setLoadingCompetitor]   = useState(false);
  const [competitorInsights, setCompetitorInsights] = useState<CompetitorInsight[] | null>(null);
  const [loadingCampaigns, setLoadingCampaigns]     = useState(false);
  const [campaignSuccess, setCampaignSuccess]       = useState<string | null>(null);
  const [loadingIntel, setLoadingIntel]             = useState(false);
  const [intelLoaded, setIntelLoaded]               = useState(false);

  const TIMEFRAMES = ['30 days', '60 days', '90 days', '6 months', '12 months'];
  const SECTIONS = [
    { id: 'weeks' as const,    label: 'Week Plan',    icon: Calendar },
    { id: 'channels' as const, label: 'Channels',     icon: TrendingUp },
    { id: 'pillars' as const,  label: 'Content',      icon: Lightbulb },
    { id: 'mena' as const,     label: 'MENA Tactics', icon: MapPin },
    { id: 'budget' as const,   label: 'Budget',       icon: DollarSign },
    { id: 'kpis' as const,     label: 'KPIs',         icon: Target },
    { id: 'risks' as const,    label: 'Risks',        icon: AlertCircle },
  ];

  const isArabic = form.language === 'ar';

  const handleGenerate = async () => {
    if (!form.brand_name || !form.goals) {
      setError(isArabic ? 'يرجى ملء اسم العلامة التجارية والأهداف على الأقل.' : 'Fill in Brand Name and Goals at minimum.');
      return;
    }
    setLoading(true); setError(null); setStrategy(null);
    setStrategyScore(null); setCompetitorInsights(null); setCampaignSuccess(null);
    try {
      let intel = null;
      try { intel = await apiFetch<{ summary?: string; personas?: string }>('/api/intelligence/latest', { brand_name: form.brand_name }); }
      catch (_) { /* silent */ }

      const res = await apiFetch<{ strategy: StrategyData } | StrategyData>('/api/strategy/generate', {
        ...form,
        intelligence_context: (intel as { summary?: string })?.summary || '',
        persona_context:      (intel as { personas?: string })?.personas || '',
      });

      const base: StrategyData = (res as { strategy: StrategyData }).strategy || (res as StrategyData);
      setStrategy(base);

      // Auto-score after generation
      try {
        const scored = await apiFetch<StrategyScore>('/api/strategy/score', {
          brand_name: form.brand_name,
          strategy:   base,
          model:      'nvidia/nemotron-3-super-120b-a12b',
        });
        setStrategyScore(scored);
      } catch (_) { /* scoring is non-critical */ }

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Neural connection failed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadIntel = useCallback(async () => {
    if (!form.brand_name) { setError('Enter brand name first.'); return; }
    setLoadingIntel(true);
    try {
      const data = await apiFetch<{ summary?: string }>('/api/intelligence/latest', { brand_name: form.brand_name });
      if ((data as { summary?: string }).summary) {
        set('current_challenges', `[Intelligence: ${(data as { summary?: string }).summary}]`);
        setIntelLoaded(true);
        setTimeout(() => setIntelLoaded(false), 3000);
      }
    } catch (_) {} finally { setLoadingIntel(false); }
  }, [form.brand_name]);

  const handleScore = useCallback(async () => {
    if (!strategy) return;
    setLoadingScore(true); setErrorScore(null);
    try {
      const s = await apiFetch<StrategyScore>('/api/strategy/score', {
        brand_name: form.brand_name, strategy, model: 'nvidia/nemotron-3-super-120b-a12b',
      });
      setStrategyScore(s);
    } catch (err) { setErrorScore(err instanceof Error ? err.message : 'Scoring failed'); }
    finally { setLoadingScore(false); }
  }, [strategy, form.brand_name]);

  const handleCompetitor = useCallback(async () => {
    if (!strategy) return;
    setLoadingCompetitor(true);
    try {
      const d = await apiFetch<{ competitor_insights: CompetitorInsight[] }>('/api/intelligence/analyze', {
        brand_name: form.brand_name, industry: form.industry,
        strategy_context: strategy.competitor_gaps_to_exploit ?? [],
        analysis_type: 'competitor_counter_strategy',
        model: 'deepseek-ai/deepseek-v3.2',
      });
      setCompetitorInsights(d.competitor_insights ?? []);
    } catch (_) {} finally { setLoadingCompetitor(false); }
  }, [strategy, form]);

  const handleForwardToCampaigns = useCallback(async () => {
    if (!strategy) return;
    setLoadingCampaigns(true);
    try {
      const d = await apiFetch<{ campaign_id?: string }>('/api/campaigns/create', {
        brand_name: form.brand_name, industry: form.industry, budget: form.budget,
        goals: form.goals, channels: form.channels, timeframe: form.timeframe,
        strategy, strategy_score: strategyScore ?? null, source: 'strategy-engine',
        title: strategy.strategy_title || form.brand_name,
        platform: form.channels.split(',')[0].trim(), goal: form.goals,
      });
      setCampaignSuccess(d.campaign_id ? `Campaign created — ID: ${d.campaign_id}` : 'Strategy forwarded to Campaigns!');
    } catch (_) {} finally { setLoadingCampaigns(false); }
  }, [strategy, form, strategyScore]);

  const scoreColor = (s: number) => s >= 8 ? '#10B981' : s >= 6.5 ? '#F97316' : '#EF4444';

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: isArabic ? "'Cairo', sans-serif" : 'sans-serif' }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/34.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/45" />

      {/* Sidebar */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#2DD4BF]" />
        </div>
      </div>

      <div className="relative z-10 flex justify-center min-h-screen"
        dir={isArabic ? 'rtl' : 'ltr'}
        style={{ transform:'scale(0.78)', transformOrigin:'top left', width:'calc(100%/0.78)', minHeight:'calc(100vh/0.78)' }}>
        <div className="flex flex-col w-full max-w-[1800px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

          {/* Header */}
          <div className="flex flex-col items-center border-b border-white/20 pb-5">
            <div className="flex items-center gap-2 mb-2">
              <BrainCircuit className="text-[#2DD4BF] w-4 h-4 animate-pulse" />
              <span className="text-[10px] uppercase tracking-[0.5em] text-[#2DD4BF]/70 font-bold">Neural OS · MENA Strategy Engine</span>
            </div>
            <h1 className="text-5xl font-black tracking-tighter uppercase italic text-white">Strategy Engine</h1>
            <div className="flex items-center gap-4 mt-2">
              <span className="text-[#2DD4BF]/60 font-mono text-[10px] tracking-widest">nemotron-70b · gpt-oss-120b · deepseek-v3.2</span>
              <span className="text-[10px] text-white/30">|</span>
              <span className="text-[10px] text-[#2DD4BF]/50">12 languages · MENA-calibrated</span>
            </div>
          </div>

          {/* Intelligence import banner */}
          <div className="bg-white/5 border border-white/10 rounded-xl px-5 py-3 flex items-center gap-4">
            <Database size={13} className="text-[#2DD4BF]/60 shrink-0" />
            <p className="text-[9px] text-white/30 uppercase tracking-widest flex-1">
              Import intelligence from the Intelligence Hub to enrich strategy accuracy
            </p>
            <button onClick={handleLoadIntel} disabled={loadingIntel}
              className="flex items-center gap-2 px-4 py-1.5 bg-[#2DD4BF]/10 border border-[#2DD4BF]/25 text-[#2DD4BF] text-[10px] font-black uppercase tracking-widest rounded-lg hover:bg-[#2DD4BF]/20 transition-all disabled:opacity-50">
              {loadingIntel ? <><Sparkles size={11} className="animate-spin" />Loading...</>
               : intelLoaded ? <><CheckCircle size={11} />Loaded!</>
               : <><Database size={11} />Import Intelligence</>}
            </button>
          </div>

          {/* Input panel */}
          <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-7">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-[11px] font-black text-[#2DD4BF] uppercase tracking-widest">
                Strategy Parameters
              </h3>
              {/* Language toggle */}
              <div className="flex items-center gap-1 bg-white/5 border border-white/15 rounded-xl p-1">
                {[['en', '🇺🇸 EN'], ['ar', '🇦🇪 AR']].map(([lang, label]) => (
                  <button key={lang} onClick={() => set('language', lang)}
                    className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${
                      form.language === lang ? 'bg-[#2DD4BF]/20 border border-[#2DD4BF]/50 text-[#2DD4BF]' : 'text-white/40 hover:text-white'
                    }`}>{label}</button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 mb-4">
              {[
                { k: 'brand_name',     label: isArabic ? 'اسم العلامة التجارية *' : 'Brand Name *',     placeholder: isArabic ? 'اسم علامتك التجارية' : 'Your brand name' },
                { k: 'industry',       label: isArabic ? 'الصناعة / المجال'        : 'Industry / Niche',  placeholder: isArabic ? 'مثال: فاشون فاخر، تقنية' : 'e.g. Luxury Fashion, SaaS...' },
                { k: 'budget',         label: isArabic ? 'الميزانية الشهرية'       : 'Monthly Budget',   placeholder: isArabic ? 'مثال: 50,000 درهم' : 'e.g. 50,000 AED' },
                { k: 'target_market',  label: isArabic ? 'السوق المستهدف'          : 'Target Market',    placeholder: isArabic ? 'نساء الإمارات 25-40' : 'UAE women 25-40...', wide: true },
                { k: 'goals',          label: isArabic ? 'الأهداف المحددة *'       : 'Specific Goals *', placeholder: isArabic ? 'مثال: 200 عميل جديد' : '200 new clients, 40% revenue growth...', wide: true },
                { k: 'channels',       label: isArabic ? 'قنوات التسويق'           : 'Marketing Channels', placeholder: 'Instagram, TikTok, LinkedIn, Snapchat...' },
              ].map(({ k, label, placeholder, wide }) => (
                <div key={k} className={wide ? 'col-span-2' : ''}>
                  <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">{label}</p>
                  <input value={(form as Record<string,string>)[k]} onChange={e => set(k, e.target.value)}
                    placeholder={placeholder} dir={isArabic && k !== 'channels' && k !== 'budget' ? 'rtl' : 'ltr'}
                    className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50 transition-colors" />
                </div>
              ))}
            </div>

            <div className="mb-4">
              <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">
                {isArabic ? 'التحديات الحالية (اختياري — يزيد من دقة الخطة)' : 'Current Challenges (increases plan specificity)'}
              </p>
              <input value={form.current_challenges} onChange={e => set('current_challenges', e.target.value)}
                dir={isArabic ? 'rtl' : 'ltr'}
                placeholder={isArabic ? 'مثال: تفاعل منخفض على انستغرام...' : 'e.g. Low Instagram engagement, losing to Competitor X...'}
                className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#2DD4BF]/50 transition-colors" />
            </div>

            <div className="flex items-center gap-4">
              <div className="flex gap-2 flex-wrap">
                {TIMEFRAMES.map(t => (
                  <button key={t} onClick={() => set('timeframe', t)}
                    className={`px-4 py-2 rounded-lg text-[10px] font-bold uppercase border transition-all ${
                      form.timeframe === t ? 'bg-[#2DD4BF]/20 border-[#2DD4BF]/50 text-[#2DD4BF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                    }`}>{t}</button>
                ))}
              </div>
              <button onClick={handleGenerate} disabled={loading}
                className="ml-auto px-8 py-3 bg-[#2DD4BF] text-black font-black uppercase tracking-widest text-sm rounded-xl hover:bg-[#14B8A6] active:scale-95 transition-all disabled:opacity-60 flex items-center gap-3 shadow-[0_0_30px_rgba(45,212,191,0.3)]">
                {loading ? <><Sparkles size={16} className="animate-spin" />{isArabic ? 'جاري التوليد...' : 'Generating...'}</>
                         : <><Zap size={16} />{isArabic ? 'توليد الاستراتيجية' : 'Generate Strategy'}</>}
              </button>
              {strategy && (
                <button onClick={() => { setStrategy(null); setStrategyScore(null); setCompetitorInsights(null); setCampaignSuccess(null); }}
                  className="p-3 bg-white/8 border border-white/15 text-white/60 rounded-xl hover:text-white transition-colors">
                  <RefreshCw size={16} />
                </button>
              )}
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
              <AlertCircle size={14} className="text-red-400 shrink-0" />
              <p className="text-red-300 text-sm">{error}</p>
            </div>
          )}

          {/* Loading state */}
          {loading && (
            <div className="bg-[#2DD4BF]/10 border border-[#2DD4BF]/20 rounded-xl px-5 py-4 flex items-center gap-4">
              <Sparkles size={18} className="text-[#2DD4BF] animate-spin shrink-0" />
              <div>
                <p className="text-[#2DD4BF] text-sm font-black">
                  {isArabic ? 'نيموترون يبني خطتك المفصلة...' : 'Neural OS building your detailed week-by-week strategy...'}
                </p>
                <p className="text-[#2DD4BF]/50 text-xs mt-1">
                  {isArabic ? 'نموذج nemotron-70b · تحليل السوق الخليجي · (~45 ثانية)' : 'nemotron-70b · MENA market calibration · (~45 seconds)'}
                </p>
              </div>
            </div>
          )}

          {/* Results */}
          {strategy && (
            <div className="space-y-5" dir={isArabic ? 'rtl' : 'ltr'}>

              {/* Summary card + PDF export */}
              <div className="bg-[#2DD4BF]/10 border border-[#2DD4BF]/30 rounded-2xl p-6">
                <div className="flex items-center gap-3 mb-3">
                  <CheckCircle size={16} className="text-[#2DD4BF]" />
                  <h3 className="font-black text-[#2DD4BF] uppercase tracking-widest text-sm flex-1">{strategy.strategy_title}</h3>
                  {strategy._model_used && (
                    <span className="text-[9px] text-white/20 font-mono hidden lg:block">{strategy._model_used.split('/').pop()}</span>
                  )}
                  {/* PDF Export Button */}
                  <button
                    onClick={() => exportStrategyPDF(strategy, form.brand_name, strategyScore, form.language)}
                    className="flex items-center gap-2 px-5 py-2 bg-[#F97316]/15 border border-[#F97316]/40 text-[#F97316] text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-[#F97316]/25 transition-all shadow-[0_0_15px_rgba(249,115,22,0.15)]"
                  >
                    <FileDown size={13} />
                    {isArabic ? 'تصدير PDF بالترويسة' : 'Export PDF with Letterhead'}
                  </button>
                </div>
                <p className="text-white/75 text-sm leading-relaxed">{strategy.executive_summary}</p>

                {/* Quick wins preview */}
                {(strategy.quick_wins_first_week?.length ?? 0) > 0 && (
                  <div className="mt-4 pt-4 border-t border-white/10">
                    <p className="text-[#2DD4BF] text-[10px] uppercase tracking-widest font-black mb-2">
                      🚀 {isArabic ? 'افعل هذا هذا الأسبوع' : 'Do These This Week'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(strategy.quick_wins_first_week ?? []).slice(0, 4).map((w, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs text-white/80 bg-white/5 rounded-xl p-3">
                          <span className="text-[#2DD4BF] font-black shrink-0">{i + 1}.</span>{w}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 90-day milestones */}
                {(strategy['90_day_milestones']?.length ?? 0) > 0 && (
                  <div className="mt-4 pt-4 border-t border-white/10">
                    <p className="text-[#2DD4BF] text-[10px] uppercase tracking-widest font-black mb-2">
                      📅 {isArabic ? 'معالم 90 يوم' : '90-Day Milestones'}
                    </p>
                    <div className="flex gap-3">
                      {(strategy['90_day_milestones'] ?? []).map((m, i) => (
                        <div key={i} className="flex-1 bg-white/5 border border-white/10 rounded-xl overflow-hidden">
                          <div className="px-3 py-1.5 text-[10px] font-black" style={{ background: MAA_COLOR, color: '#000' }}>
                            {isArabic ? 'يوم' : 'Day'} {m.day}
                          </div>
                          <div className="p-3">
                            <p className="text-xs text-white/80 font-bold">{m.milestone}</p>
                            <p className="text-[10px] text-white/40 mt-1">{m.success_metric}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* AI action bar */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex items-center gap-3 flex-wrap">
                <span className="text-[9px] text-white/30 uppercase tracking-widest font-black">AI Actions:</span>

                <button onClick={handleScore} disabled={loadingScore}
                  className="flex items-center gap-2 px-5 py-2 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-amber-500/20 transition-all disabled:opacity-50">
                  {loadingScore ? <><Sparkles size={12} className="animate-spin" />Scoring...</>
                   : strategyScore ? <><Star size={12} />{strategyScore.grade} — {strategyScore.overall_score.toFixed(1)}/10</>
                   : <><Target size={12} />Score (Nemotron)</>}
                </button>

                <button onClick={handleCompetitor} disabled={loadingCompetitor}
                  className="flex items-center gap-2 px-5 py-2 bg-blue-500/10 border border-blue-500/30 text-blue-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-blue-500/20 transition-all disabled:opacity-50">
                  {loadingCompetitor ? <><Sparkles size={12} className="animate-spin" />Analyzing...</>
                   : <><Shield size={12} />Competitor Intel (DeepSeek)</>}
                </button>

                <button onClick={handleForwardToCampaigns} disabled={loadingCampaigns}
                  className="ml-auto flex items-center gap-2 px-6 py-2 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-emerald-500/30 transition-all disabled:opacity-50 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
                  {loadingCampaigns ? <><Sparkles size={12} className="animate-spin" />Forwarding...</>
                   : campaignSuccess ? <><CheckCircle size={12} />Sent!</>
                   : <><ArrowRight size={12} />Forward to Campaigns</>}
                </button>
              </div>

              {/* Score card */}
              {strategyScore && (
                <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-5">
                  <div className="flex items-center gap-3 mb-4">
                    <Award size={16} className="text-amber-400" />
                    <h4 className="text-[11px] font-black text-amber-400 uppercase tracking-widest flex-1">
                      Nemotron Strategy Score — {strategyScore.grade} · {strategyScore.overall_score.toFixed(1)}/10
                    </h4>
                    <span className="text-[9px] text-white/30 font-mono">{strategyScore.confidence}% confidence</span>
                  </div>
                  <div className="grid grid-cols-2 gap-5">
                    <div className="space-y-2">
                      {(strategyScore.dimensions ?? []).map((dim, i) => (
                        <div key={i}>
                          <div className="flex justify-between mb-1">
                            <p className="text-[10px] text-white/50 uppercase tracking-widest">{dim.label}</p>
                            <p className="text-[10px] font-mono font-black" style={{ color: scoreColor(dim.score) }}>{dim.score.toFixed(1)}</p>
                          </div>
                          <div className="h-1.5 bg-white/10 rounded-full">
                            <div className="h-full rounded-full transition-all" style={{ width:`${dim.score*10}%`, background: scoreColor(dim.score) }} />
                          </div>
                          {dim.comment && <p className="text-[9px] text-white/25 mt-0.5 italic">{dim.comment}</p>}
                        </div>
                      ))}
                    </div>
                    <div className="space-y-2">
                      {(strategyScore.recommendations ?? []).map((rec, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs text-white/60 bg-white/3 rounded-xl p-2.5">
                          <span className="text-amber-400 font-black text-[9px] shrink-0">{i + 1}.</span>{rec}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Competitor insights */}
              {competitorInsights && competitorInsights.length > 0 && (
                <div className="bg-blue-500/5 border border-blue-500/20 rounded-2xl p-5">
                  <div className="flex items-center gap-3 mb-4">
                    <Shield size={14} className="text-blue-400" />
                    <h4 className="text-[11px] font-black text-blue-400 uppercase tracking-widest">DeepSeek Competitor Counter-Tactics</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {competitorInsights.map((ci, i) => (
                      <div key={i} className="bg-white/5 border border-white/8 rounded-xl p-4">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-black text-white/80">{ci.gap}</p>
                          <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            ci.priority === 'High' ? 'bg-red-400/20 text-red-400' :
                            ci.priority === 'Medium' ? 'bg-amber-400/20 text-amber-400' : 'bg-green-400/20 text-green-400'
                          }`}>{ci.priority}</span>
                        </div>
                        <p className="text-xs text-white/50 leading-relaxed">{ci.tactic}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section tabs */}
              <div className="flex gap-2 flex-wrap">
                {SECTIONS.map(s => {
                  // Hide MENA tab if no mena_specific_tactics
                  if (s.id === 'mena' && !strategy.mena_specific_tactics) return null;
                  if (s.id === 'pillars' && !strategy.content_pillars?.length) return null;
                  return (
                    <button key={s.id} onClick={() => setActiveSection(s.id)}
                      className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                        activeSection === s.id ? 'bg-[#2DD4BF]/20 border-[#2DD4BF]/50 text-[#2DD4BF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                      }`}>
                      <s.icon size={12} />{s.label}
                    </button>
                  );
                })}
              </div>

              {/* Week-by-week */}
              {activeSection === 'weeks' && (strategy.week_by_week_actions?.length ?? 0) > 0 && (
                <div className="grid grid-cols-12 gap-5">
                  <div className="col-span-3 space-y-2">
                    {strategy.week_by_week_actions!.map((w, i) => (
                      <button key={i} onClick={() => setActiveWeek(i)}
                        className={`w-full text-${isArabic ? 'right' : 'left'} p-4 rounded-xl border transition-all ${
                          activeWeek === i ? 'bg-[#2DD4BF]/15 border-[#2DD4BF]/50' : 'bg-white/5 border-white/10 hover:bg-white/8'
                        }`}>
                        <p className={`text-[10px] font-black uppercase tracking-widest mb-1 ${activeWeek === i ? 'text-[#2DD4BF]' : 'text-white/50'}`}>
                          {isArabic ? 'الأسبوع' : 'Week'} {w.week}
                        </p>
                        <p className="text-xs text-white/70 font-medium">{w.focus}</p>
                        <p className="text-[9px] text-[#F97316] font-mono mt-1">{w.budget_this_week}</p>
                      </button>
                    ))}
                  </div>
                  <div className="col-span-9 bg-white/8 border border-white/15 rounded-2xl p-6">
                    {strategy.week_by_week_actions![activeWeek] && (
                      <div>
                        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
                          <h4 className="font-black text-white text-lg">{strategy.week_by_week_actions![activeWeek].focus}</h4>
                          <div className="flex gap-3">
                            <span className="text-[10px] text-[#F97316] font-mono bg-[#F97316]/10 border border-[#F97316]/30 px-3 py-1 rounded-full">
                              {strategy.week_by_week_actions![activeWeek].budget_this_week}
                            </span>
                            <span className="text-[10px] text-emerald-400 font-mono bg-emerald-400/10 border border-emerald-400/20 px-3 py-1 rounded-full">
                              {strategy.week_by_week_actions![activeWeek].expected_output}
                            </span>
                          </div>
                        </div>
                        <div className="space-y-3">
                          {strategy.week_by_week_actions![activeWeek].actions?.map((a, i) => (
                            <div key={i} className="flex items-start gap-3 p-3.5 bg-white/5 border border-white/8 rounded-xl">
                              <span className="w-6 h-6 rounded-lg bg-[#2DD4BF]/20 text-[#2DD4BF] text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                              <p className="text-sm text-white/80 leading-relaxed">{a}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Channels */}
              {activeSection === 'channels' && (
                <div className="grid grid-cols-2 gap-4">
                  {(strategy.channel_tactics ?? []).map((ch, i) => (
                    <div key={i} className="bg-white/8 border border-white/15 rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-3 h-3 rounded-full" style={{ background: CH_COLORS[ch.channel] || '#2DD4BF' }} />
                          <h4 className="font-black text-white uppercase">{ch.channel}</h4>
                          {ch.arabic_content_ratio && (
                            <span className="text-[9px] text-[#2DD4BF] bg-[#2DD4BF]/10 px-2 py-0.5 rounded-full">{ch.arabic_content_ratio}</span>
                          )}
                        </div>
                        <span className="text-[#F97316] font-black text-lg">{ch.budget_percent}%</span>
                      </div>
                      <div className="h-1.5 bg-white/10 rounded-full mb-4">
                        <div className="h-full rounded-full" style={{ width:`${ch.budget_percent}%`, background: CH_COLORS[ch.channel] || '#2DD4BF' }} />
                      </div>
                      <div className="space-y-2 text-xs">
                        <div className="flex gap-2"><span className="text-white/30 uppercase tracking-widest text-[9px] w-24 shrink-0">{isArabic ? 'التردد' : 'Posting'}</span><span className="text-white/70">{ch.posting_frequency}</span></div>
                        <div className="flex gap-2"><span className="text-white/30 uppercase tracking-widest text-[9px] w-24 shrink-0">KPI</span><span className="text-[#2DD4BF]">{ch.target_metric}</span></div>
                        <div className="flex gap-2"><span className="text-white/30 uppercase tracking-widest text-[9px] w-24 shrink-0">{isArabic ? 'الأولوية' : 'First Step'}</span><span className="text-white/70">{ch.first_30_day_action}</span></div>
                        {ch.best_posting_times && <div className="flex gap-2"><span className="text-white/30 uppercase tracking-widest text-[9px] w-24 shrink-0">{isArabic ? 'أفضل وقت' : 'Best Time'}</span><span className="text-amber-400">{ch.best_posting_times}</span></div>}
                      </div>
                      {ch.specific_content_types?.length && (
                        <div className="flex flex-wrap gap-1 mt-3">
                          {ch.specific_content_types.map((t, j) => (
                            <span key={j} className="bg-white/5 border border-white/10 rounded-lg px-2 py-0.5 text-[9px] text-white/50">{t}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Content pillars */}
              {activeSection === 'pillars' && (
                <div className="grid grid-cols-2 gap-4">
                  {(strategy.content_pillars ?? []).map((p, i) => (
                    <div key={i} className="bg-white/8 border border-white/15 rounded-2xl p-5">
                      <div className="flex justify-between items-center mb-3">
                        <h4 className="font-black text-white text-sm">{p.pillar}</h4>
                        <span className="px-3 py-1 rounded-full text-sm font-black" style={{ background: `${MAA_COLOR}22`, color: MAA_COLOR }}>{p.percentage}%</span>
                      </div>
                      {p.reason && <p className="text-xs text-white/40 italic mb-3">{p.reason}</p>}
                      {p.arabic_angle && <p className="text-xs text-[#2DD4BF]/70 mb-3">🕌 {p.arabic_angle}</p>}
                      <div className="space-y-2">
                        {p.example_content_ideas.map((idea, j) => (
                          <div key={j} className="flex items-start gap-2 text-xs text-white/70 bg-white/5 rounded-lg p-2">
                            <span className="text-[#F97316] shrink-0">→</span>{idea}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* MENA Tactics */}
              {activeSection === 'mena' && strategy.mena_specific_tactics && (
                <div className="grid grid-cols-2 gap-4">
                  {Object.entries(strategy.mena_specific_tactics).filter(([,v]) => v).map(([key, val]) => (
                    <div key={key} className="bg-white/8 border border-[#F97316]/20 rounded-2xl p-5">
                      <p className="text-[9px] uppercase tracking-widest font-black mb-2" style={{ color: MAA_COLOR }}>
                        {key.replace(/_/g, ' ')}
                      </p>
                      <p className="text-sm text-white/75 leading-relaxed">{val}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Budget */}
              {activeSection === 'budget' && strategy.budget_breakdown && (
                <div className="bg-white/8 border border-white/15 rounded-2xl p-7">
                  <h3 className="text-[11px] font-black text-[#2DD4BF] uppercase tracking-widest mb-5">
                    {isArabic ? 'توزيع الميزانية' : 'Budget Breakdown'}
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    {Object.entries(strategy.budget_breakdown).map(([k, v]) => (
                      <div key={k} className="bg-white/5 border border-white/10 rounded-xl p-4">
                        <p className="text-[9px] text-white/30 uppercase tracking-widest mb-1">{k.replace(/_/g, ' ')}</p>
                        <p className="text-lg font-black" style={{ color: MAA_COLOR }}>{v}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* KPIs */}
              {activeSection === 'kpis' && strategy.kpi_targets && (
                <div className="grid grid-cols-2 gap-5">
                  {Object.entries(strategy.kpi_targets).map(([period, targets]) => (
                    <div key={period} className="bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h4 className="font-black text-[#2DD4BF] uppercase tracking-widest text-sm mb-4">{period.replace(/_/g, ' ')}</h4>
                      <div className="grid grid-cols-2 gap-3">
                        {Object.entries(targets as Record<string,string>).map(([k, v]) => (
                          <div key={k} className="bg-white/5 border border-white/10 rounded-xl p-3">
                            <p className="text-[9px] text-white/30 uppercase tracking-widest">{k.replace(/_/g, ' ')}</p>
                            <p className="font-black text-white text-sm mt-0.5">{v}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Risks */}
              {activeSection === 'risks' && (
                <div className="grid grid-cols-2 gap-5">
                  {(strategy.risk_factors?.length ?? 0) > 0 && (
                    <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h4 className="font-black text-red-400 uppercase tracking-widest text-sm mb-4">
                        {isArabic ? 'عوامل المخاطرة' : 'Risk Factors'}
                      </h4>
                      <div className="space-y-3">
                        {strategy.risk_factors!.map((r, i) => (
                          <div key={i} className="bg-red-500/5 border border-red-500/20 rounded-xl p-4">
                            <div className="flex items-center justify-between mb-1">
                              <p className="text-sm font-black text-white/80">{r.risk}</p>
                              <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                r.probability === 'High' || r.probability === 'مرتفع' ? 'bg-red-400/20 text-red-400' :
                                r.probability === 'Medium' || r.probability === 'متوسط' ? 'bg-amber-400/20 text-amber-400' : 'bg-green-400/20 text-green-400'
                              }`}>{r.probability}</span>
                            </div>
                            <p className="text-xs text-white/50 mb-1">{isArabic ? 'الحل: ' : 'Mitigation: '}{r.mitigation}</p>
                            {r.impact && <p className="text-[10px] text-white/30 italic">{r.impact}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {(strategy.competitor_gaps_to_exploit?.length ?? 0) > 0 && (
                    <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
                      <h4 className="font-black text-emerald-400 uppercase tracking-widest text-sm mb-4">
                        {isArabic ? 'فجوات المنافسين' : 'Competitor Gaps'}
                      </h4>
                      <div className="space-y-3">
                        {strategy.competitor_gaps_to_exploit!.map((g, i) => (
                          <div key={i} className="flex items-start gap-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-4">
                            <span className="text-emerald-400 font-black text-sm shrink-0">{i + 1}.</span>
                            <p className="text-sm text-white/80">{g}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

            </div>
          )}

          {/* Placeholder */}
          {!strategy && !loading && (
            <div className="bg-white/8 border border-white/15 rounded-2xl p-10 text-center">
              <BrainCircuit size={48} className="text-[#2DD4BF]/20 mx-auto mb-4" />
              <p className="text-white/40 text-sm font-mono">
                {isArabic ? 'أدخل بيانات علامتك التجارية وانقر على توليد الاستراتيجية' : 'Fill in your brand details above and click Generate Strategy'}
              </p>
              <div className="flex items-center justify-center gap-6 mt-6">
                {[
                  ['17', 'NVIDIA Models'],
                  ['MENA', 'Calibrated'],
                  ['Arabic', 'Native'],
                  ['PDF', 'Letterhead Export'],
                ].map(([val, label]) => (
                  <div key={val} className="text-center">
                    <div className="text-lg font-black text-[#2DD4BF]">{val}</div>
                    <div className="text-[9px] text-white/25 uppercase tracking-widest">{label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}