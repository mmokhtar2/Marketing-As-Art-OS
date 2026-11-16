/**
 * Part A1.8 — Strategy PDF export vs. UI consistency, Engine field, RTL
 * bracket rendering, and the bilingual-title gender-inclusivity backstop.
 *
 * A prior audit found: the Strategy plan's PDF export disagreeing with its
 * own UI on budget totals, the PDF header showing "Engine: not reported"
 * instead of the real model/provider, broken Arabic RTL rendering
 * (mismatched brackets around parenthetical values), and a bilingual title
 * that said "for Men" when the stated audience was men AND women.
 *
 * See Frontend/lib/strategyPdfExport.ts for the fixes; this file proves
 * each one.
 */
import { describe, it, expect } from 'vitest';
import {
  buildStrategyReportHtml,
  rtlSafeParens,
  reflectStatedAudienceInTitle,
  type StrategyData,
} from '@/lib/strategyPdfExport';

// ── (a) PDF-bound and UI-bound budget data are the SAME object/value ──────
describe('PDF budget numbers are the same object the UI tab reads, not independently derived', () => {
  const strategy: StrategyData = {
    strategy_title: 'Test Strategy',
    budget_breakdown: {
      paid_ads: '12,000.00 AED (40.0%)',
      content_creation: '9,000.00 AED (30.0%)',
      tools_software: '6,000.00 AED (20.0%)',
      contingency: '3,000.00 AED (10.0%)',
    },
  };

  it('renders every budget_breakdown value verbatim, byte for byte', () => {
    const html = buildStrategyReportHtml(strategy, 'Acme', null, 'en');
    // Frontend/app/(dashboard)/strategy-engine/page.tsx's UI "Budget" tab
    // (activeSection === 'budget') renders `Object.entries(strategy.budget_
    // breakdown)` directly. The PDF must show the IDENTICAL strings for the
    // same object -- if the PDF ever re-derived its own numbers, this would
    // fail the moment the two sources disagreed.
    for (const value of Object.values(strategy.budget_breakdown!)) {
      expect(html).toContain(value);
    }
  });

  it('the budget total implied by the PDF output equals the total implied by the raw object', () => {
    // The "UI total" a reader would compute is just the sum of the amounts
    // in strategy.budget_breakdown. Recompute that same sum by parsing it
    // back OUT of the rendered PDF HTML; if the PDF had its own derivation
    // path, nothing guarantees these would match -- here they must, because
    // the PDF has no numbers of its own to derive.
    const objectTotal = Object.values(strategy.budget_breakdown!)
      .map(v => parseFloat(v.replace(/,/g, '')))
      .reduce((a, b) => a + b, 0);

    const html = buildStrategyReportHtml(strategy, 'Acme', null, 'en');
    const amountsInHtml = [...html.matchAll(/budget-val">([\d,]+\.\d{2}) AED/g)]
      .map(m => parseFloat(m[1].replace(/,/g, '')));
    const htmlTotal = amountsInHtml.reduce((a, b) => a + b, 0);

    expect(amountsInHtml).toHaveLength(4);
    expect(htmlTotal).toBe(objectTotal); // 30,000.00 both ways
  });

  it('mutating the shared strategy object changes what the PDF renders (same reference, no snapshot/clone)', () => {
    const s: StrategyData = { budget_breakdown: { paid_ads: '1,000.00 AED (100.0%)' } };
    const before = buildStrategyReportHtml(s, 'Acme', null, 'en');
    expect(before).toContain('1,000.00 AED (100.0%)');

    s.budget_breakdown = { paid_ads: '2,000.00 AED (100.0%)' };
    const after = buildStrategyReportHtml(s, 'Acme', null, 'en');
    expect(after).toContain('2,000.00 AED (100.0%)');
    expect(after).not.toContain('1,000.00 AED (100.0%)');
  });
});

// ── (b) Engine field: a real model/provider, never the literal fallback ───
describe('the PDF Engine field shows the real model, never the placeholder, once one is known', () => {
  it('shows the model name (last path segment) when _model_used is populated', () => {
    const strategy: StrategyData = {
      _model_used: 'nvidia/llama-3.1-nemotron-70b-instruct',
    };
    const html = buildStrategyReportHtml(strategy, 'Acme', null, 'en');
    expect(html).toContain('llama-3.1-nemotron-70b-instruct');
    expect(html).not.toContain('not reported');
  });

  it('never fabricates a model, and never prints "not reported" (ST7), when none is known', () => {
    const strategy: StrategyData = {}; // no _model_used at all: the plan came from the deterministic Plan Ledger
    const html = buildStrategyReportHtml(strategy, 'Acme', null, 'en');
    expect(html).toContain('deterministic ledger');
    expect(html).not.toContain('not reported');
  });
});

// ── (c) RTL bracket rendering ──────────────────────────────────────────────
describe('rtlSafeParens keeps parentheses correctly ordered inside RTL text', () => {
  const LRM = '‎';

  it('isolates a parenthetical with LRM marks when isRTL is true', () => {
    const input = 'الإعلانات المدفوعة: 5,000.00 AED (40.0%)';
    const out = rtlSafeParens(input, true);
    expect(out).toBe(`الإعلانات المدفوعة: 5,000.00 AED ${LRM}(40.0%)${LRM}`);
    // The open paren must still precede its own matching close paren in the
    // processed string -- i.e. the pair itself was never reordered, only
    // isolated from the surrounding RTL run.
    expect(out.indexOf('(')).toBeLessThan(out.indexOf(')'));
    expect(out.slice(out.indexOf('('), out.indexOf(')') + 1)).toBe('(40.0%)');
  });

  it('handles an Arabic label with a parenthetical right next to it', () => {
    const input = 'القناة (Instagram)';
    const out = rtlSafeParens(input, true);
    expect(out).toBe(`القناة ${LRM}(Instagram)${LRM}`);
  });

  it('is a no-op for LTR (English) text', () => {
    const input = 'Paid Ads: 5,000.00 AED (40.0%)';
    expect(rtlSafeParens(input, false)).toBe(input);
  });

  it('is a no-op when there is no parenthetical to isolate', () => {
    const input = 'استراتيجية تسويق';
    expect(rtlSafeParens(input, true)).toBe(input);
  });

  it('is applied to Arabic-rendered budget values in the actual PDF output', () => {
    const strategy: StrategyData = {
      _language: 'ar',
      budget_breakdown: { paid_ads: '5,000.00 AED (40.0%)' },
    };
    const html = buildStrategyReportHtml(strategy, 'Acme', null, 'ar');
    expect(html).toContain(`${LRM}(40.0%)${LRM}`);
  });
});

describe('each text block takes its own direction (found in the live Arabic export, 2026-11-16)', () => {
  // In the Arabic (RTL) report an English sentence had its full stop on the wrong side (".90-day effort ...") and so
  // did the English slogan. unicode-bidi:plaintext resolves each block from its first strong character.
  it.each(['ar', 'en'] as const)('the %s report sets unicode-bidi:plaintext on the blocks that carry model text', (lang) => {
    const html = buildStrategyReportHtml({ strategy_title: 'T', executive_summary: 'Reach 2.27M. Grow.' }, 'Acme', null, lang);
    const rule = html.match(/([^{}]+)\{unicode-bidi:plaintext\}/);
    expect(rule).not.toBeNull();
    const selectors = rule![1].split(',').map((s) => s.trim());
    for (const sel of ['.cover-exec', '.lh-tagline', '.cover-title', 'li', 'td']) {
      expect(selectors).toContain(sel);
    }
  });
});

// ── (d) Bilingual title: never truncate a gender-inclusive audience ───────
describe('reflectStatedAudienceInTitle never leaves a men+women audience saying "for Men" alone', () => {
  it('corrects a single-gender title against a stated men-and-women audience', () => {
    const fixed = reflectStatedAudienceInTitle(
      'Explosive 90-Day Growth Strategy for Men in Dubai',
      'Men and Women aged 25-40 in the UAE',
      false,
    );
    expect(fixed).not.toBe('Explosive 90-Day Growth Strategy for Men in Dubai');
    expect(fixed).toContain('Men and Women');
    expect(fixed).not.toMatch(/\bfor Men\b(?!\s+and\s+Women)/);
  });

  it('does not touch a title that already names both genders', () => {
    const title = 'Growth Strategy for Men and Women in Dubai';
    expect(reflectStatedAudienceInTitle(title, 'Men and Women, 25-40', false)).toBe(title);
  });

  it('does not touch a title when the stated audience is single-gender', () => {
    const title = 'Growth Strategy for Men in Dubai';
    expect(reflectStatedAudienceInTitle(title, 'Men, 25-40, UAE', false)).toBe(title);
  });

  it('is a no-op when there is no title or no stated audience', () => {
    expect(reflectStatedAudienceInTitle(undefined, 'Men and Women', false)).toBeUndefined();
    expect(reflectStatedAudienceInTitle('for Men', undefined, false)).toBe('for Men');
  });

  it('applies the same correction in Arabic', () => {
    const original = 'استراتيجية نمو للرجال في دبي';
    const fixed = reflectStatedAudienceInTitle(
      original,
      'الرجال والنساء من عمر 25-40 في الإمارات',
      true,
    );
    expect(fixed).not.toBe(original);
    expect(fixed).toContain('والنساء');
    expect(fixed).toBe('استراتيجية نمو للرجال والنساء في دبي');
  });
});
