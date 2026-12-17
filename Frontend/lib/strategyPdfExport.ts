import { PRODUCT_NAME } from "@/lib/brand";
/**
 * Strategy report rendering — shared by the Strategy Engine's on-screen UI
 * and its PDF export.
 *
 * Part A1.8 (prior audit): the Strategy plan's PDF export was found
 * disagreeing with its own UI on budget totals, its header always showed
 * "Engine: not reported", and its Arabic (RTL) rendering had mismatched
 * brackets/punctuation around parenthetical values. This module is the fix
 * for the first and third of those:
 *
 *   - `buildStrategyReportHtml` (used by both `exportStrategyPDF` here and
 *     nothing else) reads `strategy.budget_breakdown` directly off the SAME
 *     `StrategyData` object the UI tab renders
 *     (Frontend/app/(dashboard)/strategy-engine/page.tsx's `activeSection
 *     === 'budget'` block) — there is no second, independently-fetched or
 *     independently-computed budget figure anywhere in this file. Both
 *     surfaces can only ever show the ledger-backed numbers the backend
 *     attached to the strategy (see Backend/app/engines/plan_ledger.py /
 *     strategy.py), because both read `strategy.budget_breakdown` and
 *     nothing else.
 *   - `rtlSafeParens` fixes the bracket-mismatch bug: a value like
 *     "12,000.00 AED (24.0%)" embedded inside an Arabic (RTL) document can
 *     have its parentheses visually swapped by the browser's bidi
 *     algorithm. See its own docstring for the mechanism.
 *
 * The "Engine: not reported" bug (item 2) was that `strategy._model_used`
 * was never populated by the backend — fixed in Backend/main.py's
 * generate_strategy, which now attaches it from the governed pipeline's
 * GovernedResult. Nothing here needed to change for that fix to take
 * effect: the meta-cell below already reads `strategy._model_used`
 * correctly, it simply never had a value to read before.
 */

export type WeekAction = {
  week: number; focus: string; actions: string[];
  budget_this_week: string; expected_output: string;
  kpi_checkpoints?: string[]; content_examples?: string[];
};
export type ChannelTactic = {
  channel: string; budget_percent: number; specific_content_types: string[];
  posting_frequency: string; target_metric: string; first_30_day_action: string;
  arabic_content_ratio?: string; best_posting_times?: string;
  monthly_content_plan?: string; growth_tactics?: string[];
};
export type ContentPillar = {
  pillar: string; percentage: number; example_content_ideas: string[];
  reason?: string; arabic_angle?: string; content_formats?: string[];
  engagement_tactics?: string;
};
export type MenaSpecific = {
  ramadan_strategy?: string; arabic_content_approach?: string;
  local_influencer_tier?: string; whatsapp_strategy?: string;
  cultural_considerations?: string; local_events_calendar?: string;
  dialect_strategy?: string;
};
export type StrategyData = {
  // W8: pass/fail Quality Gate attached by the backend
  quality_gate?: { blocked: boolean; checks?: { id: string; name: string; status: string }[] };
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
export type StrategyScore = {
  overall_score: number; grade: string;
  dimensions: Array<{ label:string; score:number; comment?:string }>;
  recommendations: string[]; strengths?: string[]; weaknesses?: string[];
  confidence: number;
};

export const CH_COLORS: Record<string,string> = {
  Instagram:'#E1306C', TikTok:'#69C9D0', LinkedIn:'#0A66C2',
  Facebook:'#1877F2', Google:'#4285F4', YouTube:'#FF0000',
  Twitter:'#1D9BF0', 'Twitter/X':'#1D9BF0', Snapchat:'#FFFC00',
  WhatsApp:'#25D366', Email:'#F97316', Other:'#8B5CF6',
};

export const MAA_LOGO  = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg';
export const SYSTEM_NAME = PRODUCT_NAME;
export const SYSTEM_SLOGAN = 'Science Leads. Intelligence Decides. Technology Executes.';
export const MAA_COLOR = '#F97316';

// ─── RTL bracket fix (Part A1.8, item 3) ───────────────────────────────────
const LRM = '‎'; // U+200E LEFT-TO-RIGHT MARK

/**
 * Wraps each "(...)" run in `text` with Left-to-Right Marks so the
 * parentheses resolve against an explicit LTR context instead of
 * inheriting whatever embedding level the browser's bidi algorithm assigns
 * them inside an RTL (Arabic) paragraph.
 *
 * THE BUG: a value such as "12,000.00 AED (24.0%)" written inline into an
 * Arabic-labeled row (e.g. the Budget Breakdown table, `<html dir="rtl">`)
 * can render with its opening and closing parenthesis visually swapped —
 * "(" and ")" are weak, mirrored characters, and the *glyph* each one draws
 * (and therefore which side of the run looks "open") depends on the
 * resolved paragraph direction of their neighbours, not just their logical
 * order in the string. Right after Arabic (RTL) text, that resolution can
 * flip, so a reader sees ")24.0% AED 12,000.00(" -- the bracket pair reads
 * backwards even though the characters inside it did not change.
 *
 * THE FIX: isolate the bracketed run with LRM on both sides. This forces
 * "(" and ")" to resolve against an explicit left-to-right neighbour
 * instead of the ambient RTL paragraph, so they always render as a normal,
 * correctly-ordered pair regardless of what Arabic text surrounds them.
 *
 * No-op when `isRTL` is false, or when `text` has no parentheses.
 */
export function rtlSafeParens(text: string | undefined | null, isRTL: boolean): string {
  if (text === undefined || text === null) return '';
  if (!isRTL) return text;
  return text.replace(/\(([^()]*)\)/g, (_match, inner: string) => `${LRM}(${inner})${LRM}`);
}

// ─── Bilingual title gender-inclusivity fix (Part A1.8, item 4) ───────────
const GENDER_TERMS = {
  en: {
    male: /\b(men|man|male)\b/i,
    female: /\b(women|woman|female)\b/i,
    // Appended right after the matched word rather than substituted in —
    // "for Men" -> "for Men and Women", not a wholesale phrase swap.
    suffix: ' and Women',
  },
  ar: {
    male: /(الرجال|رجال|رجل)/,
    female: /(النساء|نساء|سيدات|امرأة)/,
    // Arabic attaches prepositions/the-definite-article directly to the
    // noun (e.g. "للرجال" = ل + ال + رجال, "to the men", with the "ال"
    // absorbed into "لل"), so substituting the matched substring for a
    // whole fixed phrase can garble a prefixed word. Appending " والنساء"
    // ("and the women") right after whatever was matched reads correctly
    // regardless of what prefix preceded it.
    suffix: ' والنساء',
  },
} as const;

/**
 * Backstop for the LLM-generated `strategy_title`: when the brand's OWN
 * stated audience (`targetMarket`, taken from the brand's own brief/
 * onboarding input — never a hardcoded phrase) names both genders but the
 * model wrote a single-gender title ("... for Men"), correct the title to
 * reflect the brand's actual, gender-inclusive audience instead of leaving
 * a phrase that silently drops half of who the plan is actually for.
 *
 * This mirrors the pattern already used for budget/KPI numbers — a
 * deterministic fact the system already has overwrites whatever the LLM
 * wrote (see Backend/app/engines/plan_ledger.py) — applied here to the one
 * piece of free-text the audit found drifting from the brand's own input.
 *
 * A no-op whenever the stated audience isn't itself gender-inclusive, or
 * the title already reflects both genders.
 */
export function reflectStatedAudienceInTitle(
  title: string | undefined,
  targetMarket: string | undefined,
  isArabic: boolean,
): string | undefined {
  if (!title || !targetMarket) return title;
  const terms = isArabic ? GENDER_TERMS.ar : GENDER_TERMS.en;
  const audienceIsGenderInclusive = terms.male.test(targetMarket) && terms.female.test(targetMarket);
  if (!audienceIsGenderInclusive) return title;
  const titleNamesOnlyMale = terms.male.test(title) && !terms.female.test(title);
  if (!titleNamesOnlyMale) return title;
  return title.replace(terms.male, (matched) => `${matched}${terms.suffix}`);
}

// ─── PDF / report HTML (pure — no window/DOM access) ──────────────────────
/**
 * Builds the Strategy report's HTML document. Pure function: given the same
 * `strategy` object the UI tab renders, it produces the exact same numbers
 * (budget_breakdown, kpi_targets, etc.) because it reads them off that same
 * object and nowhere else. Exported separately from `exportStrategyPDF` so
 * this can be unit-tested without a `window`.
 */
export function buildStrategyReportHtml(
  strategy: StrategyData, brandName: string, score: StrategyScore | null, language = 'en',
): string {
  const isArabic  = language === 'ar' || strategy._language === 'ar';
  const dir        = isArabic ? 'rtl' : 'ltr';
  const fontFamily = isArabic
    ? "'Cairo','Tajawal','Noto Sans Arabic',Arial,sans-serif"
    : "'Inter','Helvetica Neue',Arial,sans-serif";
  const date = new Date().toLocaleDateString(isArabic ? 'ar-SA' : 'en-GB', { day:'numeric', month:'long', year:'numeric' });
  const riskColor = (p:string) => p==='High'||p==='مرتفع' ? '#dc2626' : p==='Medium'||p==='متوسط' ? '#d97706' : '#16a34a';
  // RTL bracket fix (item 3): any free-text value below may contain a
  // parenthetical ("12,000.00 AED (24.0%)", "500 AED (Ads: 300, Tools: 200)"
  // ...). Route every such value through this before interpolating it.
  const t = (s: string | undefined | null) => rtlSafeParens(s, isArabic);

  const weeksHTML = (strategy.week_by_week_actions ?? []).map(w => `
    <div class="week-block">
      <div class="week-header">
        <span class="week-num">${isArabic?'الأسبوع':'WEEK'} ${w.week}</span>
        <span class="week-focus">${w.focus}</span>
        <span class="week-budget">${t(w.budget_this_week)}</span>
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
        <div class="channel-detail"><span class="detail-label">KPI</span><span style="color:${MAA_COLOR};font-weight:700">${t(ch.target_metric)}</span></div>
        <div class="channel-detail"><span class="detail-label">${isArabic?'الخطوة الأولى':'First Step'}</span><span>${ch.first_30_day_action}</span></div>
        ${ch.arabic_content_ratio?`<div class="channel-detail"><span class="detail-label">${isArabic?'نسبة عربي':'Arabic Ratio'}</span><span>${ch.arabic_content_ratio}</span></div>`:''}
        ${ch.best_posting_times?`<div class="channel-detail"><span class="detail-label">${isArabic?'أفضل وقت':'Best Times'}</span><span>${ch.best_posting_times}</span></div>`:''}
        ${ch.monthly_content_plan?`<div class="channel-detail"><span class="detail-label">${isArabic?'الخطة الشهرية':'Monthly Plan'}</span><span>${ch.monthly_content_plan}</span></div>`:''}
      </div>
      ${ch.growth_tactics?.length?`<div class="growth-tactics"><strong>${isArabic?'تكتيكات النمو':'Growth Tactics'}:</strong><ul>${ch.growth_tactics.map(t2=>`<li>${t2}</li>`).join('')}</ul></div>`:''}
      ${ch.specific_content_types?.length?`<div class="tags-row">${ch.specific_content_types.map(t2=>`<span class="tag">${t2}</span>`).join('')}</div>`:''}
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
/* Each block takes its direction from its own first strong character. Without this an English sentence inside the
   Arabic (RTL) report has its full stop on the wrong side (".90-day effort ...") and an Arabic line inside the English
   report is laid out left to right. Same class of bug as the bracket mismatch fixed by rtlSafeParens. */
p,li,td,th,.lh-tagline,.cover-title,.cover-brand,.cover-exec,.meta-val,.week-focus,.pillar-name,.pillar-reason,.pillar-ideas,.risk-name,.risk-mitigation,.mena-body,.framework-item,.qw-item,.channel-detail,.cal-caption,.section-title{unicode-bidi:plaintext}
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
    <img class="lh-logo" src="${MAA_LOGO}" alt="${PRODUCT_NAME}"/>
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
  <div class="meta-cell"><div class="meta-key">${isArabic?'النموذج':'Engine'}</div><div class="meta-val">${strategy._model_used?.split('/').pop()||'deterministic ledger'}</div></div>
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
    ${Object.entries(strategy.mena_specific_tactics).filter(([,v])=>v).map(([k,v])=>`<div class="mena-item"><div class="mena-label">${k.replace(/_/g,' ')}</div><div class="mena-body">${t(v)}</div></div>`).join('')}
  </div>`:''}
  ${(strategy.content_pillars?.length??0)>0?`
  <div class="section">
    <h2 class="section-title">${isArabic?'محاور المحتوى':'Content Pillars'}</h2>
    ${(strategy.content_pillars??[]).map(p=>`<div class="pillar-item"><div class="pillar-top"><span class="pillar-name">${p.pillar}</span><span class="pillar-pct" style="background:${MAA_COLOR}22;color:${MAA_COLOR}">${p.percentage}%</span></div>${p.reason?`<div class="pillar-reason">${t(p.reason)}</div>`:''}<ul class="pillar-ideas">${(p.example_content_ideas??[]).map(i=>`<li>${i}</li>`).join('')}</ul></div>`).join('')}
  </div>`:''}
  ${strategy.budget_breakdown?`<div class="section"><h2 class="section-title">${isArabic?'توزيع الميزانية':'Budget Breakdown'}</h2><table class="budget-table">${Object.entries(strategy.budget_breakdown).map(([k,v])=>`<tr><td class="budget-key">${k.replace(/_/g,' ')}</td><td class="budget-val">${t(v)}</td></tr>`).join('')}</table></div>`:''}
  ${strategy.kpi_targets?`<div class="section"><h2 class="section-title">${isArabic?'مستهدفات الأداء':'KPI Targets'}</h2>${Object.entries(strategy.kpi_targets).map(([period,targets])=>`<div class="kpi-period"><div class="kpi-period-label">${period.replace(/_/g,' ').toUpperCase()}</div><div class="kpi-grid">${Object.entries(targets as Record<string,string>).map(([k,v])=>`<div class="kpi-cell"><div class="kpi-key">${k.replace(/_/g,' ')}</div><div class="kpi-val">${t(v)}</div></div>`).join('')}</div></div>`).join('')}</div>`:''}
  ${(strategy.risk_factors?.length??0)>0?`
  <div class="section">
    <h2 class="section-title">${isArabic?'عوامل المخاطرة':'Risk Factors'}</h2>
    ${(strategy.risk_factors??[]).map(r=>`<div class="risk-item"><div class="risk-top"><span class="risk-name">${r.risk}</span><span class="risk-badge" style="background:${riskColor(r.probability)}22;color:${riskColor(r.probability)};border:1px solid ${riskColor(r.probability)}44">${r.probability}</span></div><div class="risk-mitigation"><strong>${isArabic?'الحل':'Mitigation'}:</strong> ${t(r.mitigation)}</div>${r.impact?`<div class="risk-impact">${t(r.impact)}</div>`:''}</div>`).join('')}
  </div>`:''}
  ${(strategy.competitor_gaps_to_exploit?.length??0)>0?`<div class="section"><h2 class="section-title">${isArabic?'فجوات المنافسين':'Competitor Gaps'}</h2><ul class="action-list">${(strategy.competitor_gaps_to_exploit??[]).map(g=>`<li>${g}</li>`).join('')}</ul></div>`:''}
  ${strategy.success_framework?`
  <div class="section">
    <h2 class="section-title">${isArabic?'إطار القياس':'Success Framework'}</h2>
    <div class="framework-item"><div class="framework-label">${isArabic?'جدول القياس':'Measurement Cadence'}</div><div>${strategy.success_framework.measurement_cadence}</div></div>
    <div class="framework-item"><div class="framework-label">${isArabic?'أدوات التتبع':'Reporting Tools'}</div><div class="framework-tags">${(strategy.success_framework.reporting_tools??[]).map(tg=>`<span class="framework-tag">${tg}</span>`).join('')}</div></div>
    <div class="framework-item"><div class="framework-label">${isArabic?'محفزات التحول':'Pivot Triggers'}</div><ul style="padding-${isArabic?'right':'left'}:18px;margin-top:4px">${(strategy.success_framework.pivot_triggers??[]).map(tg=>`<li style="font-size:11px;margin-bottom:4px;color:#374151">${t(tg)}</li>`).join('')}</ul></div>
  </div>`:''}
  ${scoreHTML}
</div>
<div class="pdf-footer">
  <div class="footer-logo-row">
    <img class="footer-logo" src="${MAA_LOGO}" alt="${PRODUCT_NAME}"/>
    <span>${SYSTEM_NAME} — Intelligence Report</span>
  </div>
  <span>contact@biaaai.com · www.biaaai.com</span>
  <span>${date} · Confidential</span>
</div>
</body>
</html>`;

  return html;
}

// ─── PDF EXPORT (DOM wrapper around buildStrategyReportHtml) ──────────────
export function exportStrategyPDF(
  strategy: StrategyData, brandName: string, score: StrategyScore | null, language = 'en',
): void {
  const html = buildStrategyReportHtml(strategy, brandName, score, language);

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
