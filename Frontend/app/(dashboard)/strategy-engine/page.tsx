'use client';
import React, { useState, useCallback, useEffect } from 'react';
import {
  Cpu, Zap, Target, BrainCircuit, BarChart3, ChevronRight,
  Sparkles, AlertCircle, CheckCircle, RefreshCw, Calendar, DollarSign,
  Users, TrendingUp, Database, ArrowRight, Shield, Star, FileDown,
  Globe, Clock, Award, MapPin, Languages, Lightbulb, Flag,
} from 'lucide-react';
import {
  ScreenHeader, PipelineStrip, MaaCard, MaaButton, MetricWall,
  SteppedTimeline, FigureNote, NotComputed,
} from '@/components/maa';
import type { TimelineStep } from '@/components/maa';
import { MAA_CONSTANTS, supabase } from '@/lib/supabase';
import { useUserProfile } from '@/hooks/useUserProfile';
import DominanceRadar from '@/components/day2/DominanceRadar';
import QualityScoreBadge from '@/components/day2/QualityScoreBadge';

const BACKEND   = MAA_CONSTANTS.BACKEND_URL;
const MAA_LOGO  = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg';
const SYSTEM_NAME = 'BIAA AI OS';
const SYSTEM_SLOGAN = 'Science Leads. Intelligence Decides. Technology Executes.';
const MAA_COLOR = '#F97316';

// ─── Types ────────────────────────────────────────────────────────────────────
type WeekAction = {
  week: number; focus: string; actions: string[];
  budget_this_week: string; expected_output: string;
  kpi_checkpoints?: string[]; content_examples?: string[];
};
type ChannelTactic = {
  channel: string; budget_percent: number; specific_content_types: string[];
  posting_frequency: string; target_metric: string; first_30_day_action: string;
  arabic_content_ratio?: string; best_posting_times?: string;
  monthly_content_plan?: string; growth_tactics?: string[];
};
type ContentPillar = {
  pillar: string; percentage: number; example_content_ideas: string[];
  reason?: string; arabic_angle?: string; content_formats?: string[];
  engagement_tactics?: string;
};
type MenaSpecific = {
  ramadan_strategy?: string; arabic_content_approach?: string;
  local_influencer_tier?: string; whatsapp_strategy?: string;
  cultural_considerations?: string; local_events_calendar?: string;
  dialect_strategy?: string;
};
type StrategyData = {
  strategy_title?: string; executive_summary?: string;
  week_by_week_actions?: WeekAction[]; channel_tactics?: ChannelTactic[];
  content_pillars?: ContentPillar[];
  budget_breakdown?: Record<string, string>;
  kpi_targets?: { month_1?: Record<string,string>; month_3?: Record<string,string>; [k:string]: Record<string,string> | undefined };
  quick_wins_first_week?: string[];
  risk_factors?: Array<{ risk:string; mitigation:string; probability:string; impact?:string; timeline?:string }>;
  competitor_gaps_to_exploit?: string[];
  mena_specific_tactics?: MenaSpecific;
  '90_day_milestones'?: Array<{ day:number; milestone:string; success_metric:string; owner?:string }>;
  competitive_positioning?: string;
  content_calendar_week1?: Array<{ day:string; platform:string; content_type:string; topic:string; caption_direction:string }>;
  success_framework?: { measurement_cadence:string; reporting_tools:string[]; pivot_triggers:string[] };
  // Day 2 (Sprint 2.5): 8-dim dominance radar from Backend/app/engines/strategy.py + main.py inline fallback
  dominance_radar?: Record<string, number>;
  _model_used?: string; _language?: string;
  _quality_score?: number; _complexity?: string;
};
type StrategyScore = {
  overall_score: number; grade: string;
  dimensions: Array<{ label:string; score:number; comment?:string }>;
  recommendations: string[]; strengths?: string[]; weaknesses?: string[];
  confidence: number;
};
type CompetitorInsight = { gap:string; tactic:string; priority:'High'|'Medium'|'Low' };

const CH_COLORS: Record<string,string> = {
  Instagram:'#E1306C', TikTok:'#69C9D0', LinkedIn:'#0A66C2',
  Facebook:'#1877F2', Google:'#4285F4', YouTube:'#FF0000',
  Twitter:'#1D9BF0', 'Twitter/X':'#1D9BF0', Snapchat:'#FFFC00',
  WhatsApp:'#25D366', Email:'#F97316', Other:'#8B5CF6',
};

// /api/campaigns/create requires a valid Supabase bearer token
// (Backend/app/core/auth.py get_current_user). Pull the real session token,
// same pattern as campaigns/page.tsx, so this page's "save as campaign"
// action actually reaches the protected route instead of 401-ing.
async function getAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiFetch<T>(endpoint: string, payload: object, retries = 2): Promise<T> {
  let lastErr: Error = new Error('Unknown error');
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BACKEND}${endpoint}`, {
        method:'POST',
        headers:{
          'Content-Type':'application/json',
          'x-maa-access-key': MAA_CONSTANTS.MAA_ACCESS_KEY,
          ...(await getAuthHeaders()),
        },
        body:JSON.stringify(payload),
      });
      if (!res.ok) { const e = await res.json().catch(()=>({})); throw new Error((e as {detail?:string}).detail ?? `Error ${res.status}`); }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) await new Promise(r => setTimeout(r, 1200*(attempt+1)));
    }
  }
  throw lastErr;
}

// ─── PDF EXPORT ───────────────────────────────────────────────────────────────
function exportStrategyPDF(strategy: StrategyData, brandName: string, score: StrategyScore | null, language = 'en') {
  const isArabic  = language === 'ar' || strategy._language === 'ar';
  const dir        = isArabic ? 'rtl' : 'ltr';
  const fontFamily = isArabic
    ? "'Cairo','Tajawal','Noto Sans Arabic',Arial,sans-serif"
    : "'Inter','Helvetica Neue',Arial,sans-serif";
  const date = new Date().toLocaleDateString(isArabic ? 'ar-SA' : 'en-GB', { day:'numeric', month:'long', year:'numeric' });
  const riskColor = (p:string) => p==='High'||p==='مرتفع' ? '#dc2626' : p==='Medium'||p==='متوسط' ? '#d97706' : '#16a34a';

  const weeksHTML = (strategy.week_by_week_actions ?? []).map(w => `
    <div class="week-block">
      <div class="week-header">
        <span class="week-num">${isArabic?'الأسبوع':'WEEK'} ${w.week}</span>
        <span class="week-focus">${w.focus}</span>
        <span class="week-budget">${w.budget_this_week}</span>
      </div>
      <ul class="action-list">${(w.actions??[]).map(a=>`<li>${a}</li>`).join('')}</ul>
      ${w.content_examples?.length ? `<div class="content-examples"><strong>${isArabic?'أمثلة المحتوى':'Content Examples'}:</strong><ul>${w.content_examples.map(e=>`<li>${e}</li>`).join('')}</ul></div>` : ''}
      ${w.kpi_checkpoints?.length ? `<div class="kpi-checkpoints"><strong>KPI Checkpoints:</strong> ${w.kpi_checkpoints.join(' · ')}</div>` : ''}
      <div class="expected-output">${isArabic?'النتيجة المتوقعة':'Expected Output'}: <strong>${w.expected_output}</strong></div>
    </div>`).join('');

  const channelsHTML = (strategy.channel_tactics ?? []).map(ch => `
    <div class="channel-block">
      <div class="channel-name" style="border-${isArabic?'right':'left'}:4px solid ${CH_COLORS[ch.channel]||MAA_COLOR}">
        ${ch.channel} <span class="channel-pct">${ch.budget_percent}%</span>
      </div>
      <div class="channel-grid">
        <div class="channel-detail"><span class="detail-label">${isArabic?'التردد':'Frequency'}</span><span>${ch.posting_frequency}</span></div>
        <div class="channel-detail"><span class="detail-label">KPI</span><span style="color:${MAA_COLOR};font-weight:700">${ch.target_metric}</span></div>
        <div class="channel-detail"><span class="detail-label">${isArabic?'الخطوة الأولى':'First Step'}</span><span>${ch.first_30_day_action}</span></div>
        ${ch.arabic_content_ratio?`<div class="channel-detail"><span class="detail-label">${isArabic?'نسبة عربي':'Arabic Ratio'}</span><span>${ch.arabic_content_ratio}</span></div>`:''}
        ${ch.best_posting_times?`<div class="channel-detail"><span class="detail-label">${isArabic?'أفضل وقت':'Best Times'}</span><span>${ch.best_posting_times}</span></div>`:''}
        ${ch.monthly_content_plan?`<div class="channel-detail"><span class="detail-label">${isArabic?'الخطة الشهرية':'Monthly Plan'}</span><span>${ch.monthly_content_plan}</span></div>`:''}
      </div>
      ${ch.growth_tactics?.length?`<div class="growth-tactics"><strong>${isArabic?'تكتيكات النمو':'Growth Tactics'}:</strong><ul>${ch.growth_tactics.map(t=>`<li>${t}</li>`).join('')}</ul></div>`:''}
      ${ch.specific_content_types?.length?`<div class="tags-row">${ch.specific_content_types.map(t=>`<span class="tag">${t}</span>`).join('')}</div>`:''}
    </div>`).join('');

  const calendarHTML = (strategy.content_calendar_week1 ?? []).map(d => `
    <tr>
      <td class="cal-day">${d.day}</td>
      <td><span class="cal-platform" style="background:${CH_COLORS[d.platform]||'#555'}22;color:${CH_COLORS[d.platform]||'#aaa'};border:1px solid ${CH_COLORS[d.platform]||'#555'}44">${d.platform}</span></td>
      <td class="cal-type">${d.content_type}</td>
      <td class="cal-topic">${d.topic}</td>
      <td class="cal-caption">${d.caption_direction}</td>
    </tr>`).join('');

  const scoreHTML = score ? `
    <div class="section">
      <h2 class="section-title">${isArabic?'تقييم نيموترون':'Nemotron Intelligence Score'} — <span style="color:${MAA_COLOR}">${score.grade} · ${score.overall_score.toFixed(1)}/10</span></h2>
      <p class="score-conf">${score.confidence}% ${isArabic?'ثقة النموذج':'model confidence'}</p>
      <div class="score-dims">
        ${(score.dimensions??[]).map(d=>`
        <div class="score-dim">
          <div class="dim-top"><span class="dim-label">${d.label}</span><span class="dim-val" style="color:${d.score>=8?'#16a34a':d.score>=6?MAA_COLOR:'#dc2626'}">${d.score.toFixed(1)}</span></div>
          <div class="dim-bar-bg"><div class="dim-bar" style="width:${d.score*10}%;background:${d.score>=8?'#16a34a':d.score>=6?MAA_COLOR:'#dc2626'}"></div></div>
          ${d.comment?`<div class="dim-comment">${d.comment}</div>`:''}
        </div>`).join('')}
      </div>
      <div class="recommendations"><strong>${isArabic?'التوصيات':'Recommendations'}:</strong><ol>${(score.recommendations??[]).map(r=>`<li>${r}</li>`).join('')}</ol></div>
    </div>` : '';

  const html = `<!DOCTYPE html>
<html lang="${isArabic?'ar':'en'}" dir="${dir}">
<head>
<meta charset="utf-8">
<title>${brandName} — ${SYSTEM_NAME} Strategy Report</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@300;400;600;700;900&family=Inter:wght@300;400;500;600;700;900&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:${fontFamily};direction:${dir};color:#1a1a1a;background:#fff;font-size:12px;line-height:1.65}
.letterhead{background:#0D1117;padding:28px 48px;display:flex;align-items:center;justify-content:space-between;page-break-after:avoid}
.lh-left{display:flex;align-items:center;gap:16px}
.lh-logo{width:54px;height:54px;border-radius:10px;object-fit:contain;background:#fff}
.lh-name{font-size:20px;font-weight:900;color:#fff;letter-spacing:.5px;text-transform:uppercase}
.lh-tagline{font-size:9px;color:#6B7280;letter-spacing:2px;text-transform:uppercase;margin-top:2px}
.lh-right{text-align:${isArabic?'left':'right'}}
.lh-doc-type{font-size:11px;color:${MAA_COLOR};font-weight:700;text-transform:uppercase;letter-spacing:1.5px}
.lh-date{font-size:10px;color:#6B7280;margin-top:4px}
.orange-stripe{height:4px;background:linear-gradient(90deg,${MAA_COLOR},#FB923C,${MAA_COLOR})}
.meta-strip{background:#F4F6F9;border-bottom:1px solid #E2E8F0;padding:14px 48px;display:flex;gap:0}
.meta-cell{flex:1;border-${isArabic?'left':'right'}:1px solid #E2E8F0;padding:0 24px 0 0;margin-${isArabic?'left':'right'}:24px}
.meta-cell:last-child{border:none;margin:0;padding:0}
.meta-key{font-size:9px;text-transform:uppercase;letter-spacing:1.5px;color:#9CA3AF;margin-bottom:3px}
.meta-val{font-size:13px;font-weight:700;color:#111827}
.cover-block{background:#0D1117;padding:40px 48px 36px;border-bottom:1px solid #1F2937}
.cover-report-type{font-size:10px;letter-spacing:3px;color:${MAA_COLOR};text-transform:uppercase;font-weight:700;margin-bottom:10px}
.cover-title{font-size:28px;font-weight:900;color:#fff;line-height:1.2;margin-bottom:8px}
.cover-brand{font-size:16px;color:#6B7280}
.cover-exec{margin-top:20px;background:rgba(249,115,22,.1);border-${isArabic?'right':'left'}:4px solid ${MAA_COLOR};padding:14px 18px;color:#D1D5DB;font-size:12.5px;line-height:1.75;font-style:italic}
.body-wrap{padding:0 48px 48px}
.section{margin-top:36px;page-break-inside:avoid}
.section-title{font-size:10px;text-transform:uppercase;letter-spacing:2.5px;color:#6B7280;border-bottom:2px solid ${MAA_COLOR};padding-bottom:8px;margin-bottom:18px;font-weight:700;display:flex;align-items:center;gap:8px}
.section-title::before{content:'';display:inline-block;width:6px;height:6px;background:${MAA_COLOR};border-radius:50%}
.quick-wins-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.qw-item{display:flex;gap:10px;align-items:flex-start;background:#F9FAFB;border:1px solid #E5E7EB;border-${isArabic?'right':'left'}:3px solid ${MAA_COLOR};padding:10px 12px;border-radius:4px;font-size:11.5px}
.qw-num{background:${MAA_COLOR};color:#fff;font-size:9px;font-weight:900;width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.week-block{border:1px solid #E5E7EB;border-radius:6px;padding:14px 16px;margin-bottom:10px;page-break-inside:avoid}
.week-header{display:flex;align-items:center;gap:12px;margin-bottom:10px;flex-wrap:wrap}
.week-num{background:#0D1117;color:${MAA_COLOR};font-size:9px;font-weight:900;text-transform:uppercase;padding:3px 10px;border-radius:4px;white-space:nowrap}
.week-focus{font-weight:700;font-size:13px;flex:1;color:#111827}
.week-budget{font-size:11px;color:${MAA_COLOR};font-weight:700;background:rgba(249,115,22,.1);padding:3px 8px;border-radius:4px}
.action-list{padding-${isArabic?'right':'left'}:20px;margin-bottom:8px}
.action-list li{margin-bottom:5px;font-size:11.5px;color:#374151}
.content-examples{background:#F0FDF4;border:1px solid #BBF7D0;padding:8px 12px;border-radius:4px;margin:6px 0;font-size:11px;color:#166534}
.kpi-checkpoints{background:#EFF6FF;border:1px solid #BFDBFE;padding:6px 10px;border-radius:4px;margin:6px 0;font-size:10.5px;color:#1D4ED8}
.expected-output{font-size:10.5px;color:#16a34a;background:#F0FDF4;border:1px solid #BBF7D0;padding:6px 10px;border-radius:4px;margin-top:6px}
.channel-block{border:1px solid #E5E7EB;border-radius:6px;padding:14px 16px;margin-bottom:10px;page-break-inside:avoid}
.channel-name{font-size:15px;font-weight:900;color:#111827;padding-${isArabic?'right':'left'}:12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center}
.channel-pct{font-size:18px;font-weight:900;color:${MAA_COLOR}}
.channel-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.channel-detail{font-size:11px}
.detail-label{font-size:9px;text-transform:uppercase;letter-spacing:1px;color:#9CA3AF;display:block;margin-bottom:2px}
.growth-tactics{background:#FFF7ED;border:1px solid #FED7AA;padding:8px 12px;border-radius:4px;margin:8px 0;font-size:11px}
.growth-tactics ul{padding-${isArabic?'right':'left'}:18px;margin-top:4px}
.tags-row{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
.tag{font-size:9px;background:#F3F4F6;border:1px solid #E5E7EB;color:#374151;padding:3px 8px;border-radius:20px;font-weight:600}
.budget-table{width:100%;border-collapse:collapse}
.budget-table tr{border-bottom:1px solid #F3F4F6}
.budget-table tr:last-child{border-bottom:none}
.budget-key{padding:9px 12px;font-size:11.5px;color:#6B7280;text-transform:capitalize;width:55%}
.budget-val{padding:9px 12px;font-size:12px;font-weight:700;color:${MAA_COLOR};text-align:${isArabic?'left':'right'}}
.kpi-period{margin-bottom:20px}
.kpi-period-label{font-size:9px;text-transform:uppercase;letter-spacing:2px;color:#6B7280;font-weight:700;margin-bottom:10px;padding-bottom:4px;border-bottom:1px solid #F3F4F6}
.kpi-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.kpi-cell{background:#F9FAFB;border:1px solid #E5E7EB;border-radius:6px;padding:10px 12px}
.kpi-key{font-size:9px;text-transform:uppercase;letter-spacing:1px;color:#9CA3AF;margin-bottom:4px}
.kpi-val{font-size:14px;font-weight:900;color:#111827}
.risk-item{border:1px solid #E5E7EB;border-radius:6px;padding:12px 14px;margin-bottom:8px;page-break-inside:avoid}
.risk-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.risk-name{font-size:12px;font-weight:700;color:#111827}
.risk-badge{font-size:9px;font-weight:700;text-transform:uppercase;padding:2px 8px;border-radius:20px;letter-spacing:.5px}
.risk-mitigation{font-size:11px;color:#374151;margin-bottom:4px}
.risk-impact{font-size:10.5px;color:#6B7280;font-style:italic}
.cal-table{width:100%;border-collapse:collapse;font-size:10.5px}
.cal-table th{background:#0D1117;color:${MAA_COLOR};padding:8px 10px;text-align:${isArabic?'right':'left'};font-size:9px;text-transform:uppercase;letter-spacing:1px}
.cal-table td{padding:8px 10px;border-bottom:1px solid #F3F4F6;vertical-align:top}
.cal-table tr:last-child td{border-bottom:none}
.cal-day{font-weight:700;color:#111827;white-space:nowrap}
.cal-platform{font-size:9px;padding:2px 7px;border-radius:20px;font-weight:700}
.cal-type{color:#6B7280;font-size:10px}
.cal-topic{font-weight:600;color:#111827}
.cal-caption{color:#374151;font-style:italic}
.score-conf{font-size:11px;color:#6B7280;margin-bottom:14px}
.score-dims{display:flex;flex-direction:column;gap:10px;margin-bottom:16px}
.dim-top{display:flex;justify-content:space-between;margin-bottom:4px}
.dim-label{font-size:11px;color:#374151}
.dim-val{font-size:11px;font-weight:900}
.dim-bar-bg{height:5px;background:#F3F4F6;border-radius:3px;margin-bottom:3px}
.dim-bar{height:100%;border-radius:3px}
.dim-comment{font-size:10px;color:#9CA3AF;font-style:italic}
.recommendations{font-size:11.5px}
.recommendations ol{padding-${isArabic?'right':'left'}:18px;margin-top:6px}
.recommendations li{margin-bottom:5px;color:#374151}
.mena-item{border:1px solid #FED7AA;background:#FFF7ED;border-radius:6px;padding:12px 14px;margin-bottom:8px}
.mena-label{font-size:9px;text-transform:uppercase;letter-spacing:1.5px;color:${MAA_COLOR};font-weight:700;margin-bottom:5px}
.mena-body{font-size:11.5px;color:#374151;line-height:1.6}
.pillar-item{border:1px solid #E5E7EB;border-radius:6px;padding:12px 14px;margin-bottom:8px}
.pillar-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
.pillar-name{font-size:13px;font-weight:700;color:#111827}
.pillar-pct{font-size:12px;font-weight:900;padding:3px 10px;border-radius:20px}
.pillar-reason{font-size:11px;color:#6B7280;margin-bottom:6px;font-style:italic}
.pillar-ideas{padding-${isArabic?'right':'left'}:18px}
.pillar-ideas li{font-size:11px;color:#374151;margin-bottom:3px}
.framework-item{background:#F9FAFB;border:1px solid #E5E7EB;border-radius:6px;padding:12px 14px;margin-bottom:8px}
.framework-label{font-size:9px;text-transform:uppercase;letter-spacing:1.5px;color:#6B7280;font-weight:700;margin-bottom:5px}
.framework-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.framework-tag{font-size:10px;background:#EFF6FF;border:1px solid #BFDBFE;color:#1D4ED8;padding:3px 8px;border-radius:20px}
.pdf-footer{margin-top:48px;border-top:1px solid #E5E7EB;padding:18px 48px;display:flex;justify-content:space-between;align-items:center;background:#F9FAFB;font-size:9px;color:#9CA3AF;text-transform:uppercase;letter-spacing:1px}
.footer-logo{width:22px;height:22px;border-radius:4px;object-fit:contain}
.footer-logo-row{display:flex;align-items:center;gap:8px}
@media print{body{font-size:11px}.section{page-break-inside:avoid}.letterhead,.orange-stripe,.cover-block{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>
</head>
<body>
<div class="letterhead">
  <div class="lh-left">
    <img class="lh-logo" src="${MAA_LOGO}" alt="BIAA AI OS"/>
    <div>
      <div class="lh-name">${SYSTEM_NAME}</div>
      <div class="lh-tagline">${SYSTEM_SLOGAN}</div>
    </div>
  </div>
  <div class="lh-right">
    <div class="lh-doc-type">Strategy Intelligence Report</div>
    <div class="lh-date">${date}</div>
    <div style="font-size:9px;color:#374151;margin-top:2px;text-transform:uppercase;letter-spacing:1px">Confidential · Generated by ${SYSTEM_NAME}</div>
  </div>
</div>
<div class="orange-stripe"></div>
<div class="meta-strip">
  <div class="meta-cell"><div class="meta-key">${isArabic?'العلامة التجارية':'Brand'}</div><div class="meta-val">${brandName}</div></div>
  <div class="meta-cell"><div class="meta-key">${isArabic?'النموذج':'Engine'}</div><div class="meta-val">${strategy._model_used?.split('/').pop()||'not reported'}</div></div>
  <div class="meta-cell"><div class="meta-key">${isArabic?'اللغة':'Language'}</div><div class="meta-val">${isArabic?'عربي أصلي':'English'}</div></div>
  ${score?`<div class="meta-cell"><div class="meta-key">${isArabic?'التقييم':'Score'}</div><div class="meta-val" style="color:${MAA_COLOR}">${score.grade} · ${score.overall_score.toFixed(1)}/10</div></div>`:''}
  <div class="meta-cell"><div class="meta-key">${isArabic?'التاريخ':'Generated'}</div><div class="meta-val">${date}</div></div>
</div>
<div class="cover-block">
  <div class="cover-report-type">${isArabic?'استراتيجية تسويق تفصيلية':'Detailed Marketing Strategy'} · ${SYSTEM_NAME}</div>
  <div class="cover-title">${strategy.strategy_title||(isArabic?'خطة تسويق مفصلة':'Full Marketing Strategy Plan')}</div>
  <div class="cover-brand">${isArabic?'لصالح':'Prepared for'} ${brandName}</div>
  ${strategy.executive_summary?`<div class="cover-exec">${strategy.executive_summary}</div>`:''}
  ${strategy.competitive_positioning?`<div class="cover-exec" style="margin-top:8px;border-${isArabic?'right':'left'}-color:#7ce0a0">${isArabic?'تموضع تنافسي':'Competitive Positioning'}: ${strategy.competitive_positioning}</div>`:''}
</div>
<div class="body-wrap">
  ${(strategy.quick_wins_first_week?.length??0)>0?`
  <div class="section">
    <h2 class="section-title">${isArabic?'انتصارات الأسبوع الأول':'Quick Wins — Do These This Week'}</h2>
    <div class="quick-wins-grid">${(strategy.quick_wins_first_week??[]).map((w,i)=>`<div class="qw-item"><span class="qw-num">${i+1}</span><span>${w}</span></div>`).join('')}</div>
  </div>`:''} 
  ${weeksHTML?`<div class="section"><h2 class="section-title">${isArabic?'خطة أسبوع بأسبوع':'Week-by-Week Action Plan'}</h2>${weeksHTML}</div>`:''}
  ${channelsHTML?`<div class="section"><h2 class="section-title">${isArabic?'استراتيجية القنوات':'Channel Tactics'}</h2>${channelsHTML}</div>`:''}
  ${(strategy.content_calendar_week1?.length??0)>0?`
  <div class="section">
    <h2 class="section-title">${isArabic?'جدول محتوى الأسبوع الأول':'Week 1 Content Calendar'}</h2>
    <table class="cal-table">
      <tr><th>${isArabic?'اليوم':'Day'}</th><th>${isArabic?'المنصة':'Platform'}</th><th>${isArabic?'النوع':'Type'}</th><th>${isArabic?'الموضوع':'Topic'}</th><th>${isArabic?'اتجاه الكابشن':'Caption Direction'}</th></tr>
      ${calendarHTML}
    </table>
  </div>`:''}
  ${strategy.mena_specific_tactics?`
  <div class="section">
    <h2 class="section-title">${isArabic?'تكتيكات السوق الخليجي':'MENA-Specific Tactics'}</h2>
    ${Object.entries(strategy.mena_specific_tactics).filter(([,v])=>v).map(([k,v])=>`<div class="mena-item"><div class="mena-label">${k.replace(/_/g,' ')}</div><div class="mena-body">${v}</div></div>`).join('')}
  </div>`:''}
  ${(strategy.content_pillars?.length??0)>0?`
  <div class="section">
    <h2 class="section-title">${isArabic?'محاور المحتوى':'Content Pillars'}</h2>
    ${(strategy.content_pillars??[]).map(p=>`<div class="pillar-item"><div class="pillar-top"><span class="pillar-name">${p.pillar}</span><span class="pillar-pct" style="background:${MAA_COLOR}22;color:${MAA_COLOR}">${p.percentage}%</span></div>${p.reason?`<div class="pillar-reason">${p.reason}</div>`:''}<ul class="pillar-ideas">${(p.example_content_ideas??[]).map(i=>`<li>${i}</li>`).join('')}</ul></div>`).join('')}
  </div>`:''}
  ${strategy.budget_breakdown?`<div class="section"><h2 class="section-title">${isArabic?'توزيع الميزانية':'Budget Breakdown'}</h2><table class="budget-table">${Object.entries(strategy.budget_breakdown).map(([k,v])=>`<tr><td class="budget-key">${k.replace(/_/g,' ')}</td><td class="budget-val">${v}</td></tr>`).join('')}</table></div>`:''}
  ${strategy.kpi_targets?`<div class="section"><h2 class="section-title">${isArabic?'مستهدفات الأداء':'KPI Targets'}</h2>${Object.entries(strategy.kpi_targets).map(([period,targets])=>`<div class="kpi-period"><div class="kpi-period-label">${period.replace(/_/g,' ').toUpperCase()}</div><div class="kpi-grid">${Object.entries(targets as Record<string,string>).map(([k,v])=>`<div class="kpi-cell"><div class="kpi-key">${k.replace(/_/g,' ')}</div><div class="kpi-val">${v}</div></div>`).join('')}</div></div>`).join('')}</div>`:''}
  ${(strategy.risk_factors?.length??0)>0?`
  <div class="section">
    <h2 class="section-title">${isArabic?'عوامل المخاطرة':'Risk Factors'}</h2>
    ${(strategy.risk_factors??[]).map(r=>`<div class="risk-item"><div class="risk-top"><span class="risk-name">${r.risk}</span><span class="risk-badge" style="background:${riskColor(r.probability)}22;color:${riskColor(r.probability)};border:1px solid ${riskColor(r.probability)}44">${r.probability}</span></div><div class="risk-mitigation"><strong>${isArabic?'الحل':'Mitigation'}:</strong> ${r.mitigation}</div>${r.impact?`<div class="risk-impact">${r.impact}</div>`:''}</div>`).join('')}
  </div>`:''}
  ${(strategy.competitor_gaps_to_exploit?.length??0)>0?`<div class="section"><h2 class="section-title">${isArabic?'فجوات المنافسين':'Competitor Gaps'}</h2><ul class="action-list">${(strategy.competitor_gaps_to_exploit??[]).map(g=>`<li>${g}</li>`).join('')}</ul></div>`:''}
  ${strategy.success_framework?`
  <div class="section">
    <h2 class="section-title">${isArabic?'إطار القياس':'Success Framework'}</h2>
    <div class="framework-item"><div class="framework-label">${isArabic?'جدول القياس':'Measurement Cadence'}</div><div>${strategy.success_framework.measurement_cadence}</div></div>
    <div class="framework-item"><div class="framework-label">${isArabic?'أدوات التتبع':'Reporting Tools'}</div><div class="framework-tags">${(strategy.success_framework.reporting_tools??[]).map(t=>`<span class="framework-tag">${t}</span>`).join('')}</div></div>
    <div class="framework-item"><div class="framework-label">${isArabic?'محفزات التحول':'Pivot Triggers'}</div><ul style="padding-${isArabic?'right':'left'}:18px;margin-top:4px">${(strategy.success_framework.pivot_triggers??[]).map(t=>`<li style="font-size:11px;margin-bottom:4px;color:#374151">${t}</li>`).join('')}</ul></div>
  </div>`:''}
  ${scoreHTML}
</div>
<div class="pdf-footer">
  <div class="footer-logo-row">
    <img class="footer-logo" src="${MAA_LOGO}" alt="BIAA AI OS"/>
    <span>${SYSTEM_NAME} — Intelligence Report</span>
  </div>
  <span>contact@biaaai.com · www.biaaai.com</span>
  <span>${date} · Confidential</span>
</div>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=1100,height=900,scrollbars=yes');
  if (!w) { alert('Pop-up blocked. Please allow pop-ups for this site.'); return; }
  w.document.write(html);
  w.document.close();
  // Print once the logo images have loaded (or failed), so the letterhead is never blank.
  let printed = false;
  const doPrint = () => { if (printed) return; printed = true; try { w.focus(); w.print(); } catch (_) {} };
  const imgs = Array.from(w.document.images);
  Promise.all(imgs.map(im => im.complete ? Promise.resolve() : new Promise<void>(res => { im.onload = () => res(); im.onerror = () => res(); })))
    .then(() => setTimeout(doPrint, 600));
  setTimeout(doPrint, 6000);
}

// ─── DEEP STRATEGY PROMPT BUILDERS ───────────────────────────────────────────
// TIMEFRAME FIX (2026-09-14). The deep prompt hardcoded a "90_day_milestones"
// block with fixed day 30/60/90 entries, so selecting 60 days still instructed
// the model to emit a 90-day structure — which is why a 60-day request came
// back as an 11-week (~77 day) plan. Milestone markers are now derived from
// the selected timeframe. The JSON key is left unchanged so the response
// contract and the renderer stay stable.
//
// MODULE SCOPE, deliberately: these are called from buildDeepStrategyPrompt()
// below, which is itself module scope. Declaring them inside the component
// put them in a different scope and broke the build with TS2304.
function timeframeToDays(tf?: string): number {
  const t = (tf || '90 days').toLowerCase();
  const n = parseInt(t.replace(/[^0-9]/g, ''), 10) || 90;
  return t.includes('month') ? n * 30 : n;
}
function milestoneDays(tf?: string): number[] {
  const total = timeframeToDays(tf);
  return [Math.round(total / 3), Math.round((total * 2) / 3), total];
}

function buildDeepStrategyPrompt(data: Record<string,string>, isArabic: boolean): string {
  const lang = isArabic ? 'Arabic' : 'English';
  return `You are a world-class Chief Marketing Officer with 20+ years MENA experience.
Generate a DEEPLY DETAILED, HYPER-SPECIFIC marketing strategy entirely in ${lang}.
Every section must be concrete, actionable, and brand-specific — NO generic advice.

BRAND BRIEF:
- Brand: ${data.brand_name}
- Industry: ${data.industry}
- Budget: ${data.budget}/month
- Goals: ${data.goals}
- Channels: ${data.channels||'Instagram, TikTok, LinkedIn'}
- Timeframe: ${data.timeframe||'90 days'}  (HARD CONSTRAINT: the entire plan, every week and every milestone, must fit inside ${timeframeToDays(data.timeframe)} days and must not extend beyond it)
- Target Market: ${data.target_market}
- Challenges: ${data.current_challenges||'None specified'}
- Intelligence: ${data.intelligence_context||'No prior intelligence.'}
- Persona: ${data.persona_context||'General market.'}

Return ONLY valid JSON. Start with { end with }. Write ALL text in ${lang}:

{
  "strategy_title": "Specific compelling title in ${lang}",
  "executive_summary": "4-5 sentence specific summary explaining exactly what this strategy will achieve and why it will work for ${data.brand_name} in this specific market",
  "competitive_positioning": "2-3 sentence statement of exactly how ${data.brand_name} should position against competitors",
  "week_by_week_actions": [
    {
      "week": 1,
      "focus": "Specific focus area with measurable objective",
      "actions": [
        "Specific action with exact deliverable, timeline, and responsible party",
        "Specific action 2 with exact platform and content format",
        "Specific action 3 with exact budget allocation",
        "Specific action 4 with tool or resource needed"
      ],
      "budget_this_week": "X AED with breakdown",
      "expected_output": "Specific measurable result (e.g., 500 new followers, 3 posts live, 10 leads)",
      "content_examples": ["Exact caption or script example 1", "Exact caption or script example 2"],
      "kpi_checkpoints": ["KPI 1 to hit by end of week", "KPI 2 to hit by end of week"]
    }
  ],
  "channel_tactics": [
    {
      "channel": "Channel name",
      "budget_percent": 40,
      "specific_content_types": ["Format 1", "Format 2", "Format 3"],
      "posting_frequency": "X posts per week, X stories per day",
      "target_metric": "Specific KPI with number",
      "first_30_day_action": "Exact first step with specific content type",
      "arabic_content_ratio": "XX% Arabic, XX% English",
      "best_posting_times": "Days and times with timezone",
      "monthly_content_plan": "Week 1: X posts on topic Y, Week 2: ...",
      "growth_tactics": ["Specific growth tactic 1", "Specific growth tactic 2", "Specific growth tactic 3"]
    }
  ],
  "content_pillars": [
    {
      "pillar": "Pillar name",
      "percentage": 30,
      "example_content_ideas": [
        "Specific idea with format and angle",
        "Specific idea 2 with hook concept",
        "Specific idea 3 with CTA direction"
      ],
      "reason": "Why this pillar works specifically for ${data.brand_name}",
      "arabic_angle": "How to present this pillar in Arabic-speaking markets",
      "content_formats": ["Format 1", "Format 2"],
      "engagement_tactics": "Specific engagement technique for this pillar"
    }
  ],
  "budget_breakdown": {
    "paid_ads": "X AED (X%) — breakdown by platform",
    "content_creation": "X AED (X%) — what it covers",
    "tools_software": "X AED (X%) — specific tools listed",
    "influencer_collab": "X AED (X%) — tier and expected ROI",
    "contingency": "X AED (X%)"
  },
  "kpi_targets": {
    "month_1": { "reach": "X", "engagement_rate": "X%", "leads": "X", "cost_per_lead": "X AED", "follower_growth": "X", "content_pieces": "X" },
    "month_3": { "reach": "X", "engagement_rate": "X%", "revenue_target": "X AED", "roi": "X%", "total_leads": "X", "conversion_rate": "X%" }
  },
  "quick_wins_first_week": [
    "Specific win 1 with exact action and expected result",
    "Specific win 2 with tool and time needed",
    "Specific win 3 with channel and format",
    "Specific win 4 with target metric",
    "Specific win 5 with immediate impact"
  ],
  "risk_factors": [
    { "risk": "Specific risk for this brand/industry", "mitigation": "Specific mitigation plan with steps", "probability": "Medium", "impact": "Impact on KPIs if occurs", "timeline": "When to monitor" }
  ],
  "competitor_gaps_to_exploit": [
    "Specific gap with exact tactic to exploit it",
    "Specific gap 2 with content angle",
    "Specific gap 3 with timing opportunity"
  ],
  "mena_specific_tactics": {
    "ramadan_strategy": "Specific Ramadan content plan with budget shift",
    "arabic_content_approach": "Specific dialect and tone guidance",
    "local_influencer_tier": "Specific tier (nano/micro/macro) with follower count and why",
    "whatsapp_strategy": "Specific WhatsApp Business tactics for this brand",
    "cultural_considerations": "Specific cultural nuances for this industry in UAE/GCC",
    "local_events_calendar": "Specific local events to leverage for content",
    "dialect_strategy": "Gulf Arabic dialect recommendations"
  },
  "90_day_milestones": [
${milestoneDays(data.timeframe).map((d: number)=>`    { "day": ${d}, "milestone": "Specific milestone", "success_metric": "Specific KPI number", "owner": "Team role responsible" }`).join(',\n')}
  ],
  "content_calendar_week1": [
    { "day": "Monday", "platform": "Instagram", "content_type": "Reel", "topic": "Specific topic", "caption_direction": "Specific angle and CTA" },
    { "day": "Tuesday", "platform": "LinkedIn", "content_type": "Carousel", "topic": "Specific topic", "caption_direction": "Specific angle and CTA" },
    { "day": "Wednesday", "platform": "TikTok", "content_type": "Short video", "topic": "Specific topic", "caption_direction": "Specific angle and CTA" },
    { "day": "Thursday", "platform": "Instagram", "content_type": "Story", "topic": "Specific topic", "caption_direction": "Specific angle and CTA" },
    { "day": "Sunday", "platform": "LinkedIn", "content_type": "Post", "topic": "Specific topic", "caption_direction": "Specific angle and CTA" }
  ],
  "success_framework": {
    "measurement_cadence": "Weekly check-in on X, bi-weekly on Y, monthly review of Z",
    "reporting_tools": ["Tool 1", "Tool 2", "Tool 3"],
    "pivot_triggers": ["If X metric drops below Y, do Z", "If engagement falls below X%, pivot to Y"]
  }
}`;
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function StrategyEngine() {
  const { profile, loading: profileLoading } = useUserProfile();

  const [form, setForm] = useState({
    brand_name:'', industry:'', budget:'', goals:'',
    channels:'Instagram, TikTok, LinkedIn',
    timeframe:'90 days', target_market:'', current_challenges:'', language:'en',
  });
  const set = (k: string, v: string) => setForm(prev => ({ ...prev, [k]: v }));

  // Pre-fill from Supabase profile — locked fields cannot be changed via strategy inputs
  useEffect(() => {
    setForm(prev => ({
      ...prev,
      brand_name:    prev.brand_name    || profile.brand_name,
      industry:      prev.industry      || profile.industry,
      budget:        prev.budget        || profile.monthly_budget,
      target_market: prev.target_market || profile.target_market,
    }));
  }, [profile.brand_name, profile.industry, profile.monthly_budget, profile.target_market]);

  const [loading, setLoading]                     = useState(false);
  const [strategy, setStrategy]                   = useState<StrategyData | null>(null);
  const [error, setError]                         = useState<string | null>(null);
  const [activeWeek, setActiveWeek]               = useState(0);
  const [activeSection, setActiveSection]         = useState<'weeks'|'channels'|'budget'|'kpis'|'risks'|'mena'|'pillars'|'calendar'|'framework'|'dominance'>('weeks');
  const [loadingScore, setLoadingScore]           = useState(false);
  const [strategyScore, setStrategyScore]         = useState<StrategyScore | null>(null);
  const [loadingCompetitor, setLoadingCompetitor] = useState(false);
  const [competitorInsights, setCompetitorInsights] = useState<CompetitorInsight[] | null>(null);
  const [loadingCampaigns, setLoadingCampaigns]   = useState(false);
  const [campaignSuccess, setCampaignSuccess]     = useState<string | null>(null);
  const [campaignError, setCampaignError]         = useState<string | null>(null);
  const [loadingIntel, setLoadingIntel]           = useState(false);
  const [intelLoaded, setIntelLoaded]             = useState(false);
  // UI-only: local record that the user pressed Approve. No backend route exists.
  const [approved, setApproved]                   = useState(false);

  const isArabic = form.language === 'ar';
  const TIMEFRAMES = ['30 days','60 days','90 days','6 months','12 months'];
  const SECTIONS = [
    { id:'weeks'    as const, label: isArabic?'خطة أسبوعية':'Week Plan',   icon: Calendar },
    { id:'channels' as const, label: isArabic?'القنوات':'Channels',         icon: TrendingUp },
    { id:'pillars'  as const, label: isArabic?'المحتوى':'Content',          icon: Lightbulb },
    { id:'calendar' as const, label: isArabic?'جدول محتوى':'Calendar',      icon: Clock },
    { id:'mena'     as const, label: isArabic?'تكتيكات خليجية':'MENA',      icon: MapPin },
    { id:'budget'   as const, label: isArabic?'الميزانية':'Budget',          icon: DollarSign },
    { id:'kpis'     as const, label: 'KPIs',                                 icon: Target },
    { id:'risks'    as const, label: isArabic?'المخاطر':'Risks',             icon: AlertCircle },
    { id:'framework'as const, label: isArabic?'إطار القياس':'Framework',     icon: BarChart3 },
    { id:'dominance'as const, label: isArabic?'السيطرة السوقية':'Dominance',  icon: Target },
  ];

  const handleGenerate = async () => {
    if (!form.brand_name || !form.goals) {
      setError(isArabic ? 'يرجى ملء اسم العلامة التجارية والأهداف.' : 'Fill in Brand Name and Goals at minimum.');
      return;
    }
    setLoading(true); setError(null); setStrategy(null);
    setStrategyScore(null); setCompetitorInsights(null); setCampaignSuccess(null); setApproved(false);
    try {
      let intelCtx = ''; let personaCtx = '';
      try {
        const intel = await apiFetch<{ summary?:string; personas?:string }>('/api/intelligence/latest', { brand_name: form.brand_name });
        intelCtx   = (intel as {summary?:string}).summary || '';
        personaCtx = (intel as {personas?:string}).personas || '';
      } catch (_) {}

      const payload = {
        ...form,
        intelligence_context: intelCtx,
        persona_context: personaCtx,
        // Signal to backend that we want deep detail + full Arabic if selected
        detail_level: 'deep',
        output_language: form.language,
        custom_prompt_override: buildDeepStrategyPrompt({ ...form, intelligence_context: intelCtx, persona_context: personaCtx }, isArabic),
      };

      const res = await apiFetch<any>('/api/strategy/generate', payload);
      const base: StrategyData = (res as {strategy:StrategyData}).strategy || (res as StrategyData);
      // Tag language for PDF export
      base._language = form.language;
      // Day 2 (2.5): thread quality-gate metadata from the pipeline into the badge
      if (res?.quality_score !== undefined) base._quality_score = res.quality_score;
      if (res?.complexity) base._complexity = res.complexity;
      setStrategy(base);
      setActiveSection('weeks');

      // Auto-score
      try {
        const scored = await apiFetch<StrategyScore>('/api/strategy/score', {
          brand_name: form.brand_name, strategy: base,
        });
        setStrategyScore(scored);
      } catch (_) {}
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
      const data = await apiFetch<{ summary?:string }>('/api/intelligence/latest', { brand_name: form.brand_name });
      if ((data as {summary?:string}).summary) {
        set('current_challenges', `[Intel: ${(data as {summary?:string}).summary}]`);
        setIntelLoaded(true); setTimeout(() => setIntelLoaded(false), 3000);
      }
      // Audit fix (2026-08-17): distinguish "load failed" from "no intel
      // available yet" (no summary in a successful response) — only the
      // latter is a benign empty state.
    } catch (_) {
      setError('Failed to load existing intelligence — you can still continue manually.');
    } finally { setLoadingIntel(false); }
  }, [form.brand_name]);

  const handleScore = useCallback(async () => {
    if (!strategy) return;
    setLoadingScore(true);
    try {
      const s = await apiFetch<StrategyScore>('/api/strategy/score', {
        brand_name: form.brand_name, strategy,
      });
      setStrategyScore(s);
    } catch (_) {
      // Audit fix (2026-08-17): surface scoring failure near the AI action
      // bar instead of silently leaving strategyScore null with no
      // indication anything went wrong.
      setCampaignError('Strategy scoring failed — please try again.');
      setTimeout(() => setCampaignError(null), 6000);
    } finally { setLoadingScore(false); }
  }, [strategy, form.brand_name]);

  const handleCompetitor = useCallback(async () => {
    if (!strategy) return;
    setLoadingCompetitor(true);
    try {
      const d = await apiFetch<{competitor_insights:CompetitorInsight[]}>('/api/intelligence/analyze', {
        brand_name: form.brand_name, industry: form.industry,
        strategy_context: strategy.competitor_gaps_to_exploit ?? [],
        // MODEL ID REMOVED (2026-09-20). The client was dictating a model id, and the
        // one it sent is DEAD: deepseek-ai/deepseek-v3.2 returns HTTP 404 - it never existed. The server already
        // chooses per-role models (MODEL_* constants) and now falls back across
        // providers; a client-supplied id bypasses that judgement and pins the
        // request to whatever was true the day this line was written. Let the server
        // choose — the same rule main.py already applies to the insight stream
        // ('server-chosen; never req.model').
        analysis_type: 'competitor_counter_strategy',
      });
      setCompetitorInsights(d.competitor_insights ?? []);
    } catch (_) {
      // Audit fix (2026-08-17): surface competitor-analysis failure
      // instead of silently leaving competitorInsights null.
      setCampaignError('Competitor analysis failed — please try again.');
      setTimeout(() => setCampaignError(null), 6000);
    } finally { setLoadingCompetitor(false); }
  }, [strategy, form]);

  const handleForwardToCampaigns = useCallback(async () => {
    if (!strategy) return;
    setLoadingCampaigns(true);
    setCampaignError(null);
    try {
      const d = await apiFetch<{campaign_id?:string}>('/api/campaigns/create', {
        brand_name: form.brand_name, industry: form.industry, budget: form.budget,
        goals: form.goals, channels: form.channels, timeframe: form.timeframe,
        strategy, strategy_score: strategyScore ?? null, source: 'strategy-engine',
        title: strategy.strategy_title || form.brand_name,
        platform: form.channels.split(',')[0].trim(), goal: form.goals,
      });
      setCampaignSuccess(d.campaign_id ? `Campaign created — ID: ${d.campaign_id}` : 'Strategy forwarded!');
    } catch (_) {
      // Audit fix (2026-08-17): previously a failed campaign creation was
      // silently swallowed with no error state at all — the "Forward to
      // Campaigns" button would just stop loading with zero feedback,
      // giving no indication the strategy was never actually forwarded.
      setCampaignError('Failed to forward strategy to Campaigns — please try again.');
    } finally { setLoadingCampaigns(false); }
  }, [strategy, form, strategyScore]);

  // Design's "Approve" control has no navigation target and no backend route.
  // Implemented as in-place state only — no invented API call.
  const approveStrategy = () => {
    setApproved(true);
    console.warn('approveStrategy(): approval workflow not yet implemented — no backend call made.');
  };

  // Reasoning-trace steps. State is derived from REAL pipeline progress
  // (intelligence import → generation → scoring); the labels come from the design.
  const reasoningSteps: TimelineStep[] = [
    { id:'voc',      label:'Voice of customer',  state: intelLoaded || !!strategy ? 'done' : 'pending' },
    { id:'gap',      label:'Competitive gap',    state: (strategy?.competitor_gaps_to_exploit?.length ?? 0) > 0 ? 'done' : strategy ? 'pending' : 'pending' },
    { id:'timing',   label:'Timing',             state: strategy ? 'done' : loading ? 'running' : 'pending' },
    { id:'proof',    label:'Operational proof',  state: strategyScore ? 'done' : loadingScore ? 'running' : 'pending' },
  ];

  const topRisk = strategy?.risk_factors?.[0] ?? null;

  const scoreColor = (s:number) => s >= 8 ? '#10B981' : s >= 6.5 ? '#F97316' : '#EF4444';

  // ── Shared card style — MAA design-system surfaces ────────────────────────
  const cardCls = "border border-maa bg-maa-panel rounded-maa-card";
  const inputCls = "w-full bg-maa-cell border border-maa rounded-maa-control px-4 py-2.5 text-sm text-white placeholder:text-maa-38 outline-none focus:border-maa-accent transition-colors";

  // SCROLL OWNERSHIP: the dashboard group layout is overflow-hidden; this page
  // owns its own scroll (h-full + min-h-0 + overflow-y-auto).
  return (
    <div
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg"
      dir={isArabic ? 'rtl' : 'ltr'}
      style={{ fontFamily: isArabic ? "var(--font-plex-arabic), sans-serif" : undefined }}
    >
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-6 pb-16 pt-8 maa-md:px-4">

          {/* Header */}
          <ScreenHeader
            system="STRATEGY SYSTEM"
            route="/strategy-engine"
            title="Strategy Engine"
            status={{
              text: loading ? 'GENERATING' : strategy ? 'STRATEGY READY' : 'AWAITING BRIEF',
              tone: loading ? 'warning' : strategy ? 'success' : 'neutral',
            }}
            showLanguageToggle={false}
          />

          <PipelineStrip reachedThrough="RECOMMENDATION" />

          {/* Intelligence banner */}
          <div className={`${cardCls} px-5 py-3 flex items-center gap-4`}>
            <Database size={13} className="text-maa-accent-label shrink-0" />
            <p className="text-[9px] text-maa-38 uppercase tracking-widest flex-1">Import intelligence from the Intelligence Hub to enrich strategy accuracy</p>
            <button onClick={handleLoadIntel} disabled={loadingIntel}
              className="flex items-center gap-2 px-4 py-1.5 bg-[rgba(232,176,75,0.10)] border border-maa-accent text-maa-accent-label text-[10px] font-medium uppercase tracking-widest rounded-maa-control hover:bg-[rgba(232,176,75,0.10)] transition-all disabled:opacity-50">
              {loadingIntel ? <><Sparkles size={11} className="animate-spin" />Loading...</>
               : intelLoaded ? <><CheckCircle size={11} />Loaded!</>
               : <><Database size={11} />Import Intelligence</>}
            </button>
          </div>

          {/* Input panel */}
          <div className={`${cardCls} p-6`}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-[11px] font-medium text-maa-accent-label uppercase tracking-widest">Strategy Parameters</h3>
              {/* Language toggle */}
              <div className="flex items-center gap-1 bg-maa-glass border border-maa rounded-maa-control p-1">
                {[['en','🇺🇸 EN'],['ar','🇦🇪 AR']].map(([lang,label])=>(
                  <button key={lang} onClick={()=>set('language',lang)}
                    className={`px-4 py-1.5 rounded-maa-control text-[10px] font-medium uppercase transition-all ${form.language===lang?'bg-[rgba(232,176,75,0.10)] border border-maa-accent text-maa-accent-label':'text-maa-45 hover:text-white'}`}>{label}</button>
                ))}
              </div>
            </div>

            {profileLoading && (
              <p className="text-maa-accent-label text-[10px] font-mono mb-3">Loading your brand profile…</p>
            )}
            <div className="grid grid-cols-3 gap-4 mb-4">
              {[
                {k:'brand_name',  label:isArabic?'اسم العلامة التجارية':'Brand Name',        placeholder:isArabic?'اسم علامتك':'Your brand name',              locked: !!profile.brand_name},
                {k:'industry',    label:isArabic?'الصناعة':'Industry / Niche',                placeholder:isArabic?'مثال: تقنية، فاشون':'e.g. SaaS, Fashion…',   locked: !!profile.industry},
                {k:'budget',      label:isArabic?'الميزانية الشهرية':'Monthly Budget',        placeholder:isArabic?'مثال: 50,000 درهم':'e.g. 50,000 AED',         locked: !!profile.monthly_budget},
                {k:'target_market',label:isArabic?'السوق المستهدف':'Target Market',           placeholder:isArabic?'نساء الإمارات 25-40':'UAE women 25-40…',      wide:true, locked: !!profile.target_market},
                {k:'goals',       label:isArabic?'الأهداف المحددة *':'Specific Goals *',       placeholder:isArabic?'مثال: 200 عميل جديد':'200 new clients, 40% revenue growth…', wide:true, locked:false},
                {k:'channels',    label:isArabic?'قنوات التسويق':'Marketing Channels',        placeholder:'Instagram, TikTok, LinkedIn, Snapchat…', locked:false},
              ].map(({k,label,placeholder,wide,locked})=>(
                <div key={k} className={wide?'col-span-2':''}>
                  {/* a11y: was a <p>, so the control had no accessible name —
                      a placeholder is not a label (design handoff §11). */}
                  <label htmlFor={`brief-${k}`} className="block text-[9px] text-maa-45 uppercase tracking-widest mb-1.5">
                    {label}
                    {locked && <span className="ml-2 text-maa-accent-label normal-case tracking-normal font-normal">auto-loaded</span>}
                  </label>
                  <input id={`brief-${k}`} value={(form as Record<string,string>)[k]} onChange={e=>set(k,e.target.value)}
                    placeholder={placeholder}
                    readOnly={locked && !!(form as Record<string,string>)[k]}
                    dir={isArabic&&k!=='channels'&&k!=='budget'?'rtl':'ltr'}
                    className={`${inputCls} ${locked && (form as Record<string,string>)[k] ? 'border-maa-accent cursor-default' : ''}`} />
                </div>
              ))}
            </div>

            <div className="mb-5">
              <label htmlFor="brief-current_challenges" className="block text-[9px] text-maa-45 uppercase tracking-widest mb-1.5">
                {isArabic?'التحديات الحالية':'Current Challenges (increases plan specificity)'}
              </label>
              <input id="brief-current_challenges" value={form.current_challenges} onChange={e=>set('current_challenges',e.target.value)}
                dir={isArabic?'rtl':'ltr'}
                placeholder={isArabic?'مثال: تفاعل منخفض على انستغرام...':'e.g. Low Instagram engagement, losing to Competitor X...'}
                className={inputCls} />
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex gap-2 flex-wrap">
                {TIMEFRAMES.map(t=>(
                  <button key={t} onClick={()=>set('timeframe',t)}
                    className={`px-4 py-2 rounded-maa-control text-[10px] font-bold uppercase border transition-all ${form.timeframe===t?'bg-[rgba(232,176,75,0.10)] border-maa-accent text-maa-accent-label':'bg-maa-glass-soft border-maa text-maa-45 hover:text-white'}`}>{t}</button>
                ))}
              </div>
              <div className="ml-auto flex items-center gap-3">
                {strategy && (
                  <button onClick={()=>{setStrategy(null);setStrategyScore(null);setCompetitorInsights(null);setCampaignSuccess(null);}}
                    className="p-3 bg-maa-glass border border-maa text-maa-55 rounded-maa-control hover:text-white transition-colors">
                    <RefreshCw size={16} />
                  </button>
                )}
                <button onClick={handleGenerate} disabled={loading}
                  className="px-7 py-3 bg-[rgba(232,176,75,0.10)] text-black font-medium uppercase tracking-widest text-sm rounded-maa-control hover:bg-[#14B8A6] active:scale-95 transition-all disabled:opacity-60 flex items-center gap-3 shadow-[0_0_30px_rgba(45,212,191,0.35)]">
                  {loading?<><Sparkles size={16} className="animate-spin"/>{isArabic?'جاري التوليد...':'Generating...'}</>:<><Zap size={16}/>{isArabic?'توليد الاستراتيجية':'Generate Strategy'}</>}
                </button>
              </div>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-3 bg-red-500/15 border border-red-500/30 rounded-maa-control px-5 py-3">
              <AlertCircle size={14} className="text-red-400 shrink-0" />
              <p className="text-red-300 text-sm">{error}</p>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className={`${cardCls} px-5 py-4 flex items-center gap-4`}>
              <Sparkles size={18} className="text-maa-accent-label animate-spin shrink-0" />
              <div>
                <p className="text-maa-accent-label text-sm font-medium">
                  {isArabic?'نيموترون يبني خطتك المفصلة الكاملة بالعربية...':'Neural OS building your deeply detailed week-by-week strategy...'}
                </p>
                <p className="text-maa-accent-label text-xs mt-1">
                  {isArabic?'تحليل السوق الخليجي · قد يستغرق 45-60 ثانية':'MENA market calibration · full detail mode · ~45-60 seconds'}
                </p>
              </div>
            </div>
          )}

          {/* Results */}
          {strategy && (
            <div className="flex flex-col gap-5" dir={isArabic?'rtl':'ltr'}>

              {/* ── Decision layer (design: strategy cards + reasoning trace) ──
                  Rendered from REAL generated-strategy data only. The design's
                  alternative + rejected strategy cards have no backend: this app
                  generates exactly one strategy per run, so inventing three more
                  would be fabricated content. They are omitted and disclosed
                  below rather than mocked. */}
              <div className="grid grid-cols-[1.35fr_1fr] gap-5 maa-lg:grid-cols-1">

                <MaaCard highlighted as="section">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
                    Strategy 01 · Recommended
                  </p>
                  <h2 className="mt-2 font-sora text-[18px] leading-snug text-white">
                    {strategy.strategy_title || form.brand_name}
                  </h2>
                  {strategy.executive_summary && (
                    <p className="mt-2 text-sm leading-relaxed text-maa-72 line-clamp-4">{strategy.executive_summary}</p>
                  )}

                  <MetricWall
                    className="mt-5"
                    columns={3}
                    cells={[
                      {
                        label: 'Expected Impact',
                        // No impact estimate exists on /api/strategy/generate's response.
                        value: null,
                        note: 'not-computed',
                      },
                      {
                        label: 'Cost to run',
                        // Real: the budget the user briefed. Not a projection.
                        value: form.budget || null,
                        caption: form.budget ? 'Briefed monthly budget' : undefined,
                        note: form.budget ? undefined : 'not-computed',
                      },
                      {
                        label: 'Confidence',
                        // Real: /api/strategy/score confidence, when scoring ran.
                        value: strategyScore ? `${strategyScore.confidence}%` : null,
                        valueTone: 'accent',
                        caption: strategyScore ? 'Model confidence · /api/strategy/score' : undefined,
                        note: strategyScore ? undefined : 'not-computed',
                      },
                    ]}
                  />

                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <MaaButton href="/market-opportunity" variant="ghost" size="sm">Open the evidence</MaaButton>
                    <MaaButton href="/vision-lab" variant="ghost" size="sm">Brief the creative</MaaButton>
                    <MaaButton size="sm" onClick={approveStrategy} aria-pressed={approved}>
                      {approved ? 'Approved (local)' : 'Approve'}
                    </MaaButton>
                  </div>
                  {approved && (
                    <p className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                      Approval recorded in this view only <FigureNote kind="not-connected" />
                    </p>
                  )}
                  <p className="mt-3 text-[11px] leading-relaxed text-maa-45">
                    Alternative and rejected strategies shown in the design are not produced by
                    this engine — one strategy is generated per run, so no alternatives are
                    displayed rather than mocked.
                  </p>
                </MaaCard>

                <div className="flex flex-col gap-5">
                  {/* Reasoning trace — states reflect REAL pipeline progress. */}
                  <div className={`${cardCls} p-6`}>
                    <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-55">
                      Reasoning Trace
                    </p>
                    <SteppedTimeline steps={reasoningSteps} />
                    <p className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">
                      Step detail <FigureNote kind="not-connected" />
                    </p>
                  </div>

                  {/* If The Assumption Breaks — REAL risk_factors when present. */}
                  <div className={`${cardCls} p-6`}>
                    <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-55">
                      If The Assumption Breaks
                    </p>
                    {topRisk ? (
                      <>
                        <p className="text-sm leading-relaxed text-maa-72">{topRisk.risk}</p>
                        <p className="mt-2 text-[12px] leading-relaxed text-maa-55">
                          <span className="text-maa-accent-label">Mitigation · </span>{topRisk.mitigation}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-maa-45">
                        No risk factors returned for this strategy. <NotComputed />
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Summary card */}
              <div className="bg-[rgba(232,176,75,0.10)] border border-maa-accent rounded-maa-card p-6">
                <div className="flex items-start gap-3 mb-3 flex-wrap">
                  <CheckCircle size={16} className="text-maa-accent-label shrink-0 mt-0.5" />
                  <h3 className="font-medium text-maa-accent-label uppercase tracking-widest text-sm flex-1 leading-snug">
                    {strategy.strategy_title}
                  </h3>
                  {strategy._model_used && (
                    <span className="text-[9px] text-maa-38 font-mono hidden lg:block">{strategy._model_used.split('/').pop()}</span>
                  )}
                  <QualityScoreBadge score={strategy._quality_score} modelUsed={strategy._model_used} complexity={strategy._complexity} compact />
                  {/* PDF Export */}
                  <button
                    onClick={()=>exportStrategyPDF(strategy, form.brand_name, strategyScore, form.language)}
                    className="flex items-center gap-2 px-5 py-2 bg-[#F97316]/15 border border-[#F97316]/40 text-[#F97316] text-[10px] font-medium uppercase tracking-widest rounded-maa-control hover:bg-[#F97316]/25 transition-all shadow-[0_0_15px_rgba(249,115,22,0.15)]">
                    <FileDown size={13} />
                    {isArabic?'تصدير PDF':'Export PDF'}
                  </button>
                </div>
                <p className="text-maa-72 text-sm leading-relaxed mb-3">{strategy.executive_summary}</p>
                {strategy.competitive_positioning && (
                  <p className="text-maa-accent-label text-xs leading-relaxed border-t border-maa pt-3">
                    <span className="font-bold text-maa-accent-label">{isArabic?'التموضع التنافسي: ':'Positioning: '}</span>{strategy.competitive_positioning}
                  </p>
                )}

                {/* Quick wins */}
                {(strategy.quick_wins_first_week?.length??0)>0 && (
                  <div className="mt-4 pt-4 border-t border-maa">
                    <p className="text-maa-accent-label text-[10px] uppercase tracking-widest font-medium mb-3">
                      🚀 {isArabic?'افعل هذا هذا الأسبوع':'Do These This Week'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(strategy.quick_wins_first_week??[]).map((w,i)=>(
                        <div key={i} className="flex items-start gap-2 text-xs text-maa-72 bg-maa-glass border border-maa rounded-maa-control p-3">
                          <span className="text-maa-accent-label font-medium shrink-0">{i+1}.</span>{w}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 90-day milestones */}
                {(strategy['90_day_milestones']?.length??0)>0 && (
                  <div className="mt-4 pt-4 border-t border-maa">
                    <p className="text-maa-accent-label text-[10px] uppercase tracking-widest font-medium mb-3">
                      📅 {isArabic?`معالم ${form.timeframe}`:`${form.timeframe} Milestones`}
                    </p>
                    <div className="flex gap-3">
                      {(strategy['90_day_milestones']??[]).map((m,i)=>(
                        <div key={i} className="flex-1 bg-maa-glass border border-maa rounded-maa-control overflow-hidden">
                          <div className="px-3 py-1.5 text-[10px] font-medium text-black" style={{ background: MAA_COLOR }}>
                            {isArabic?'يوم':'Day'} {m.day}{m.owner?` · ${m.owner}`:''}
                          </div>
                          <div className="p-3">
                            <p className="text-xs text-maa-72 font-bold mb-1">{m.milestone}</p>
                            <p className="text-[10px] text-maa-45">{m.success_metric}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* AI action bar */}
              <div className={`${cardCls} p-4 flex items-center gap-3 flex-wrap`}>
                <span className="text-[9px] text-maa-38 uppercase tracking-widest font-medium">AI Actions:</span>
                <button onClick={handleScore} disabled={loadingScore}
                  className="flex items-center gap-2 px-5 py-2 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-medium uppercase tracking-widest rounded-maa-control hover:bg-amber-500/20 transition-all disabled:opacity-50">
                  {loadingScore?<><Sparkles size={12} className="animate-spin"/>Scoring...</>
                   :strategyScore?<><Star size={12}/>{strategyScore.grade} · {strategyScore.overall_score.toFixed(1)}/10</>
                   :<><Target size={12}/>Score (Nemotron)</>}
                </button>
                <button onClick={handleCompetitor} disabled={loadingCompetitor}
                  className="flex items-center gap-2 px-5 py-2 bg-blue-500/10 border border-blue-500/30 text-blue-400 text-[10px] font-medium uppercase tracking-widest rounded-maa-control hover:bg-blue-500/20 transition-all disabled:opacity-50">
                  {loadingCompetitor?<><Sparkles size={12} className="animate-spin"/>Analyzing...</>:<><Shield size={12}/>Competitor Intel</>}
                </button>
                <button
                  onClick={()=>exportStrategyPDF(strategy, form.brand_name, strategyScore, form.language)}
                  className="flex items-center gap-2 px-5 py-2 bg-[#F97316]/10 border border-[#F97316]/30 text-[#F97316] text-[10px] font-medium uppercase tracking-widest rounded-maa-control hover:bg-[#F97316]/20 transition-all">
                  <FileDown size={12}/>{isArabic?'تصدير PDF بالترويسة':'Export PDF + Letterhead'}
                </button>
                <button onClick={handleForwardToCampaigns} disabled={loadingCampaigns}
                  className="ml-auto flex items-center gap-2 px-6 py-2 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-[10px] font-medium uppercase tracking-widest rounded-maa-control hover:bg-emerald-500/30 transition-all disabled:opacity-50">
                  {loadingCampaigns?<><Sparkles size={12} className="animate-spin"/>Forwarding...</>
                   :campaignSuccess?<><CheckCircle size={12}/>Sent!</>
                   :<><ArrowRight size={12}/>Forward to Campaigns</>}
                </button>
              </div>

              {/* Audit fix (2026-08-17): render the action-bar error state
                  set by handleScore/handleCompetitor/handleForwardToCampaigns. */}
              {campaignError && (
                <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/30 rounded-maa-control px-4 py-2">
                  {campaignError}
                </div>
              )}

              {/* Score card */}
              {strategyScore && (
                <div className="bg-amber-500/8 border border-amber-500/20 rounded-maa-card p-5">
                  <div className="flex items-center gap-3 mb-4">
                    <Award size={16} className="text-amber-400" />
                    <h4 className="text-[11px] font-medium text-amber-400 uppercase tracking-widest flex-1">
                      Nemotron Strategy Score — {strategyScore.grade} · {strategyScore.overall_score.toFixed(1)}/10
                    </h4>
                    <span className="text-[9px] text-maa-38 font-mono">{strategyScore.confidence}% confidence</span>
                  </div>
                  <div className="grid grid-cols-2 gap-5">
                    <div className="space-y-3">
                      {(strategyScore.dimensions??[]).map((dim,i)=>(
                        <div key={i}>
                          <div className="flex justify-between mb-1">
                            <p className="text-[10px] text-maa-55 uppercase tracking-widest">{dim.label}</p>
                            <p className="text-[10px] font-mono font-medium" style={{color:scoreColor(dim.score)}}>{dim.score.toFixed(1)}</p>
                          </div>
                          <div className="h-1.5 bg-white/10 rounded-full">
                            <div className="h-full rounded-full" style={{width:`${dim.score*10}%`,background:scoreColor(dim.score)}} />
                          </div>
                          {dim.comment&&<p className="text-[9px] text-maa-38 mt-0.5 italic">{dim.comment}</p>}
                        </div>
                      ))}
                    </div>
                    <div className="space-y-2">
                      {(strategyScore.recommendations??[]).map((rec,i)=>(
                        <div key={i} className="flex items-start gap-2 text-xs text-maa-62 bg-maa-glass-soft rounded-maa-control p-2.5">
                          <span className="text-amber-400 font-medium text-[9px] shrink-0">{i+1}.</span>{rec}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Competitor insights */}
              {competitorInsights && competitorInsights.length>0 && (
                <div className="bg-blue-500/8 border border-blue-500/20 rounded-maa-card p-5">
                  <div className="flex items-center gap-3 mb-4">
                    <Shield size={14} className="text-blue-400" />
                    <h4 className="text-[11px] font-medium text-blue-400 uppercase tracking-widest">DeepSeek Competitor Counter-Tactics</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {competitorInsights.map((ci,i)=>(
                      <div key={i} className="bg-maa-glass border border-maa rounded-maa-control p-4">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-medium text-maa-72">{ci.gap}</p>
                          <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${ci.priority==='High'?'bg-red-400/20 text-red-400':ci.priority==='Medium'?'bg-amber-400/20 text-amber-400':'bg-green-400/20 text-green-400'}`}>{ci.priority}</span>
                        </div>
                        <p className="text-xs text-maa-55 leading-relaxed">{ci.tactic}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section tabs */}
              <div className="flex gap-2 flex-wrap">
                {SECTIONS.map(s=>{
                  if(s.id==='mena'&&!strategy.mena_specific_tactics) return null;
                  if(s.id==='pillars'&&!strategy.content_pillars?.length) return null;
                  if(s.id==='calendar'&&!strategy.content_calendar_week1?.length) return null;
                  if(s.id==='framework'&&!strategy.success_framework) return null;
                  if(s.id==='dominance'&&!strategy.dominance_radar) return null;
                  return (
                    <button key={s.id} onClick={()=>setActiveSection(s.id)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-maa-control text-[10px] font-medium uppercase tracking-widest border transition-all ${activeSection===s.id?'bg-[rgba(232,176,75,0.10)] border-maa-accent text-maa-accent-label':'bg-maa-glass border-maa text-maa-45 hover:text-white'}`}>
                      <s.icon size={12}/>{s.label}
                    </button>
                  );
                })}
              </div>

              {/* ── Week plan ── */}
              {activeSection==='weeks' && (strategy.week_by_week_actions?.length??0)>0 && (
                <div className="grid grid-cols-12 gap-5">
                  <div className="col-span-3 space-y-2">
                    {strategy.week_by_week_actions!.map((w,i)=>(
                      <button key={i} onClick={()=>setActiveWeek(i)}
                        className={`w-full text-${isArabic?'right':'left'} p-4 rounded-maa-control border transition-all ${activeWeek===i?'bg-[rgba(232,176,75,0.10)] border-maa-accent':'bg-maa-glass border-maa hover:bg-maa-glass-deep'}`}>
                        <p className={`text-[10px] font-medium uppercase tracking-widest mb-1 ${activeWeek===i?'text-maa-accent-label':'text-maa-55'}`}>
                          {isArabic?'الأسبوع':'Week'} {w.week}
                        </p>
                        <p className="text-xs text-maa-72 font-medium leading-snug">{w.focus}</p>
                        <p className="text-[9px] text-[#F97316] font-mono mt-1">{w.budget_this_week}</p>
                      </button>
                    ))}
                  </div>
                  <div className={`col-span-9 ${cardCls} p-6`}>
                    {strategy.week_by_week_actions![activeWeek] && (() => {
                      const w = strategy.week_by_week_actions![activeWeek];
                      return (
                        <div>
                          <div className="flex items-start justify-between mb-5 gap-3 flex-wrap">
                            <h4 className="font-medium text-white text-lg leading-snug flex-1">{w.focus}</h4>
                            <div className="flex gap-3 flex-wrap">
                              <span className="text-[10px] text-[#F97316] font-mono bg-[#F97316]/10 border border-[#F97316]/30 px-3 py-1 rounded-full">{w.budget_this_week}</span>
                              <span className="text-[10px] text-emerald-400 font-mono bg-emerald-400/10 border border-emerald-400/20 px-3 py-1 rounded-full">{w.expected_output}</span>
                            </div>
                          </div>
                          <div className="space-y-2 mb-4">
                            {w.actions?.map((a,i)=>(
                              <div key={i} className="flex items-start gap-3 p-3.5 bg-maa-glass border border-maa rounded-maa-control">
                                <span className="w-6 h-6 rounded-maa-control bg-[rgba(232,176,75,0.10)] text-maa-accent-label text-[10px] font-medium flex items-center justify-center shrink-0 mt-0.5">{i+1}</span>
                                <p className="text-sm text-maa-72 leading-relaxed">{a}</p>
                              </div>
                            ))}
                          </div>
                          {w.content_examples?.length && (
                            <div className="bg-emerald-500/8 border border-emerald-500/20 rounded-maa-control p-4 mb-3">
                              <p className="text-[10px] font-medium text-emerald-400 uppercase tracking-widest mb-2">
                                {isArabic?'أمثلة المحتوى':'Content Examples'}
                              </p>
                              {w.content_examples.map((ex,i)=>(
                                <p key={i} className="text-xs text-maa-62 mb-1 leading-relaxed">&quot;{ex}&quot;</p>
                              ))}
                            </div>
                          )}
                          {w.kpi_checkpoints?.length && (
                            <div className="bg-blue-500/8 border border-blue-500/20 rounded-maa-control p-3">
                              <p className="text-[10px] font-medium text-blue-400 uppercase tracking-widest mb-1">KPI Checkpoints</p>
                              <div className="flex flex-wrap gap-2">
                                {w.kpi_checkpoints.map((kpi,i)=>(
                                  <span key={i} className="text-[10px] bg-blue-400/10 text-blue-300 px-3 py-1 rounded-full border border-blue-400/20">{kpi}</span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* ── Channels ── */}
              {activeSection==='channels' && (
                <div className="grid grid-cols-2 gap-4">
                  {(strategy.channel_tactics??[]).map((ch,i)=>(
                    <div key={i} className={`${cardCls} p-5`}>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-3 h-3 rounded-full" style={{background:CH_COLORS[ch.channel]||'#7ce0a0'}} />
                          <h4 className="font-medium text-white uppercase">{ch.channel}</h4>
                          {ch.arabic_content_ratio&&<span className="text-[9px] text-maa-accent-label bg-[rgba(232,176,75,0.10)] px-2 py-0.5 rounded-full">{ch.arabic_content_ratio}</span>}
                        </div>
                        <span className="text-[#F97316] font-medium text-lg">{ch.budget_percent}%</span>
                      </div>
                      <div className="h-1.5 bg-white/10 rounded-full mb-4">
                        <div className="h-full rounded-full" style={{width:`${ch.budget_percent}%`,background:CH_COLORS[ch.channel]||'#7ce0a0'}} />
                      </div>
                      <div className="space-y-2 text-xs mb-3">
                        {[
                          [isArabic?'التردد':'Posting', ch.posting_frequency],
                          ['KPI', ch.target_metric, '#7ce0a0'],
                          [isArabic?'الأولوية':'First Step', ch.first_30_day_action],
                          ch.best_posting_times?[isArabic?'أفضل وقت':'Best Time', ch.best_posting_times, '#FBBF24']:null,
                          ch.monthly_content_plan?[isArabic?'الخطة الشهرية':'Monthly Plan', ch.monthly_content_plan]:null,
                        ].filter(Boolean).map((row,j)=>(
                          <div key={j} className="flex gap-2">
                            <span className="text-maa-38 uppercase tracking-widest text-[9px] w-24 shrink-0">{(row as string[])[0]}</span>
                            <span className="text-sm leading-snug" style={{color:(row as string[])[2]||'rgba(255,255,255,0.7)'}}>{(row as string[])[1]}</span>
                          </div>
                        ))}
                      </div>
                      {ch.growth_tactics?.length && (
                        <div className="bg-[rgba(232,176,75,0.10)] border border-maa-accent rounded-maa-control p-3 mb-3">
                          <p className="text-[9px] text-maa-accent-label uppercase tracking-widest font-medium mb-2">{isArabic?'تكتيكات النمو':'Growth Tactics'}</p>
                          {ch.growth_tactics.map((t,j)=>(
                            <p key={j} className="text-xs text-maa-62 mb-1">• {t}</p>
                          ))}
                        </div>
                      )}
                      {ch.specific_content_types?.length&&(
                        <div className="flex flex-wrap gap-1">
                          {ch.specific_content_types.map((t,j)=>(
                            <span key={j} className="bg-maa-glass border border-maa rounded-maa-control px-2 py-0.5 text-[9px] text-maa-55">{t}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* ── Content pillars ── */}
              {activeSection==='pillars' && (
                <div className="grid grid-cols-2 gap-4">
                  {(strategy.content_pillars??[]).map((p,i)=>(
                    <div key={i} className={`${cardCls} p-5`}>
                      <div className="flex justify-between items-center mb-3">
                        <h4 className="font-medium text-white text-sm">{p.pillar}</h4>
                        <span className="px-3 py-1 rounded-full text-sm font-medium" style={{background:`${MAA_COLOR}22`,color:MAA_COLOR}}>{p.percentage}%</span>
                      </div>
                      {p.reason&&<p className="text-xs text-maa-45 italic mb-3">{p.reason}</p>}
                      {p.arabic_angle&&<p className="text-xs text-maa-accent-label mb-3">🕌 {p.arabic_angle}</p>}
                      {p.engagement_tactics&&<p className="text-xs text-amber-400/70 mb-3">⚡ {p.engagement_tactics}</p>}
                      {p.content_formats?.length&&(
                        <div className="flex flex-wrap gap-1 mb-3">
                          {p.content_formats.map((f,j)=>(
                            <span key={j} className="bg-[rgba(232,176,75,0.10)] border border-maa-accent text-maa-accent-label text-[9px] px-2 py-0.5 rounded-full">{f}</span>
                          ))}
                        </div>
                      )}
                      <div className="space-y-2">
                        {p.example_content_ideas.map((idea,j)=>(
                          <div key={j} className="flex items-start gap-2 text-xs text-maa-72 bg-maa-glass border border-maa rounded-maa-control p-2">
                            <span className="text-[#F97316] shrink-0">→</span>{idea}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Content calendar ── */}
              {activeSection==='calendar' && strategy.content_calendar_week1?.length && (
                <div className={`${cardCls} p-6`}>
                  <h3 className="text-[11px] font-medium text-maa-accent-label uppercase tracking-widest mb-5">
                    {isArabic?'جدول محتوى الأسبوع الأول':'Week 1 Content Calendar'}
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-maa">
                          {[isArabic?'اليوم':'Day', isArabic?'المنصة':'Platform', isArabic?'النوع':'Type', isArabic?'الموضوع':'Topic', isArabic?'اتجاه الكابشن':'Caption Direction'].map(h=>(
                            <th key={h} className="text-[9px] text-maa-45 uppercase tracking-widest font-medium pb-3 text-left px-2">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {strategy.content_calendar_week1.map((row,i)=>(
                          <tr key={i} className="border-b border-maa hover:bg-white/3 transition-colors">
                            <td className="py-3 px-2 font-bold text-maa-72 whitespace-nowrap">{row.day}</td>
                            <td className="py-3 px-2">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{background:`${CH_COLORS[row.platform]||'#555'}25`,color:CH_COLORS[row.platform]||'#aaa',border:`1px solid ${CH_COLORS[row.platform]||'#555'}40`}}>{row.platform}</span>
                            </td>
                            <td className="py-3 px-2 text-maa-55">{row.content_type}</td>
                            <td className="py-3 px-2 text-maa-72 font-medium">{row.topic}</td>
                            <td className="py-3 px-2 text-maa-55 italic max-w-xs">{row.caption_direction}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ── MENA ── */}
              {activeSection==='mena' && strategy.mena_specific_tactics && (
                <div className="grid grid-cols-2 gap-4">
                  {Object.entries(strategy.mena_specific_tactics).filter(([,v])=>v).map(([key,val])=>(
                    <div key={key} className={`${cardCls} border-[#F97316]/20 p-5`}>
                      <p className="text-[9px] uppercase tracking-widest font-medium mb-2" style={{color:MAA_COLOR}}>{key.replace(/_/g,' ')}</p>
                      <p className="text-sm text-maa-72 leading-relaxed">{val as string}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Budget ── */}
              {activeSection==='budget' && strategy.budget_breakdown && (
                <div className={`${cardCls} p-7`}>
                  <h3 className="text-[11px] font-medium text-maa-accent-label uppercase tracking-widest mb-5">
                    {isArabic?'توزيع الميزانية':'Budget Breakdown'}
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    {Object.entries(strategy.budget_breakdown).map(([k,v])=>(
                      <div key={k} className="bg-maa-glass border border-maa rounded-maa-control p-4">
                        <p className="text-[9px] text-maa-38 uppercase tracking-widest mb-1">{k.replace(/_/g,' ')}</p>
                        <p className="text-lg font-medium leading-snug" style={{color:MAA_COLOR}}>{v}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── KPIs ── */}
              {activeSection==='kpis' && strategy.kpi_targets && (
                <div className="grid grid-cols-2 gap-5">
                  {Object.entries(strategy.kpi_targets).map(([period,targets])=>(
                    <div key={period} className={`${cardCls} p-6`}>
                      <h4 className="font-medium text-maa-accent-label uppercase tracking-widest text-sm mb-4">{period.replace(/_/g,' ')}</h4>
                      <div className="grid grid-cols-2 gap-3">
                        {Object.entries(targets as Record<string,string>).map(([k,v])=>(
                          <div key={k} className="bg-maa-glass border border-maa rounded-maa-control p-3">
                            <p className="text-[9px] text-maa-38 uppercase tracking-widest">{k.replace(/_/g,' ')}</p>
                            <p className="font-medium text-white text-sm mt-0.5">{v}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Risks ── */}
              {activeSection==='risks' && (
                <div className="grid grid-cols-2 gap-5">
                  {(strategy.risk_factors?.length??0)>0 && (
                    <div className={`${cardCls} p-6`}>
                      <h4 className="font-medium text-red-400 uppercase tracking-widest text-sm mb-4">
                        {isArabic?'عوامل المخاطرة':'Risk Factors'}
                      </h4>
                      <div className="space-y-3">
                        {strategy.risk_factors!.map((r,i)=>(
                          <div key={i} className="bg-red-500/8 border border-red-500/20 rounded-maa-control p-4">
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-sm font-medium text-maa-72">{r.risk}</p>
                              <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${r.probability==='High'||r.probability==='مرتفع'?'bg-red-400/20 text-red-400':r.probability==='Medium'||r.probability==='متوسط'?'bg-amber-400/20 text-amber-400':'bg-green-400/20 text-green-400'}`}>{r.probability}</span>
                            </div>
                            <p className="text-xs text-maa-55 mb-1"><span className="font-bold">{isArabic?'الحل:':'Mitigation:'}</span> {r.mitigation}</p>
                            {r.impact&&<p className="text-[10px] text-maa-38 italic mb-1">{r.impact}</p>}
                            {r.timeline&&<p className="text-[10px] text-amber-400/60">⏱ {r.timeline}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {(strategy.competitor_gaps_to_exploit?.length??0)>0 && (
                    <div className={`${cardCls} p-6`}>
                      <h4 className="font-medium text-emerald-400 uppercase tracking-widest text-sm mb-4">
                        {isArabic?'فجوات المنافسين':'Competitor Gaps'}
                      </h4>
                      <div className="space-y-3">
                        {strategy.competitor_gaps_to_exploit!.map((g,i)=>(
                          <div key={i} className="flex items-start gap-3 bg-emerald-500/8 border border-emerald-500/20 rounded-maa-control p-4">
                            <span className="text-emerald-400 font-medium text-sm shrink-0">{i+1}.</span>
                            <p className="text-sm text-maa-72">{g}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Success Framework ── */}
              {activeSection==='framework' && strategy.success_framework && (
                <div className={`${cardCls} p-6`}>
                  <h3 className="text-[11px] font-medium text-maa-accent-label uppercase tracking-widest mb-5">
                    {isArabic?'إطار القياس والنجاح':'Success & Measurement Framework'}
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-maa-glass border border-maa rounded-maa-control p-4">
                      <p className="text-[9px] text-maa-38 uppercase tracking-widest mb-2">{isArabic?'جدول القياس':'Measurement Cadence'}</p>
                      <p className="text-sm text-maa-72 leading-relaxed">{strategy.success_framework.measurement_cadence}</p>
                    </div>
                    <div className="bg-maa-glass border border-maa rounded-maa-control p-4">
                      <p className="text-[9px] text-maa-38 uppercase tracking-widest mb-2">{isArabic?'أدوات التتبع':'Reporting Tools'}</p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {(strategy.success_framework.reporting_tools??[]).map((t,i)=>(
                          <span key={i} className="text-[10px] bg-blue-400/10 text-blue-300 px-2 py-0.5 rounded-full border border-blue-400/20">{t}</span>
                        ))}
                      </div>
                    </div>
                    <div className="bg-maa-glass border border-maa rounded-maa-control p-4">
                      <p className="text-[9px] text-maa-38 uppercase tracking-widest mb-2">{isArabic?'محفزات التحول':'Pivot Triggers'}</p>
                      {(strategy.success_framework.pivot_triggers??[]).map((t,i)=>(
                        <p key={i} className="text-xs text-maa-62 mb-1.5">⚡ {t}</p>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ── Dominance Radar (Day 2, Sprint 2.5) ── */}
              {activeSection==='dominance' && strategy.dominance_radar && (
                <div className={`${cardCls} p-6 flex flex-col items-center`}>
                  <h3 className="text-[11px] font-medium text-maa-accent-label uppercase tracking-widest mb-5 self-start">
                    {isArabic?'مؤشر السيطرة السوقية (8 أبعاد)':'Market Dominance Radar (8 dimensions)'}
                  </h3>
                  <DominanceRadar data={strategy.dominance_radar} />
                </div>
              )}

            </div>
          )}

          {/* Placeholder */}
          {!strategy && !loading && (
            <div className={`${cardCls} p-10 text-center`}>
              <BrainCircuit size={48} className="text-maa-accent-label mx-auto mb-4" />
              <p className="text-maa-45 text-sm font-mono">
                {isArabic?'أدخل بيانات علامتك التجارية وانقر على توليد الاستراتيجية':'Fill in your brand details above and click Generate Strategy'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4 sm:gap-x-8 mt-6">
                {[['17','NVIDIA Models'],['MENA','Calibrated'],['Arabic','Native'],['PDF','Letterhead'],['Deep','Detail Mode']].map(([val,label])=>(
                  <div key={val} className="text-center">
                    <div className="text-lg font-medium text-maa-accent-label">{val}</div>
                    <div className="text-[9px] text-maa-38 uppercase tracking-widest">{label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

      </div>
    </div>
  );
}