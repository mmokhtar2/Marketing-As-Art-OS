import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripBullet, sourceLine, KEPT_PREVIOUS_NOTE } from '@/lib/copy';
import { buildDriverOptions } from '@/lib/audienceLabels';
import { FRIENDLY_MESSAGE, errorFromResponse, friendlyMessage } from '@/lib/friendlyError';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
const swotSrc = read('app', 'swot-workspace', 'page.tsx');
const audienceSrc = read('app', 'audience', 'page.tsx');
const dnaSrc = read('app', 'brand-dna', 'page.tsx');

// Sony inputs and a second, unrelated brand (legal services)
const BRANDS = [
  { name: 'Sony', product: 'PlayStation consoles, Alpha cameras, Bravia televisions, audio', industry: 'Consumer Electronics' },
  { name: 'Harbour & Finch Legal', product: 'Commercial contract review and employment law advice', industry: 'Legal Services' },
];

describe('sony-pilot: no leading bullets in the UI', () => {
  it.each(['- item', '* item', '• item', '– item', '1. item', '- - item', '  •   item'])('strips %s', raw => {
    expect(stripBullet(raw)).toBe('item');
  });
  it('leaves ordinary text alone', () => {
    expect(stripBullet('PlayStation is a leading console brand')).toBe('PlayStation is a leading console brand');
    expect(stripBullet('5G coverage grows')).toBe('5G coverage grows');
  });
  it('the SWOT page strips every list it renders', () => {
    expect(swotSrc).toMatch(/stripBullet\(text\)/);
    expect(swotSrc).toMatch(/stripBullet\(threat\)/);
    expect(swotSrc).toMatch(/stripBullet\(s\)/);
    expect(swotSrc).toMatch(/stripBullet\(w\)/);
  });
});

describe('sony-pilot: every SWOT item shows a source or an Inferred line', () => {
  it('a URL is shown as given', () => {
    expect(sourceLine({ source_url: 'https://example.test/r' })).toBe('https://example.test/r');
    expect(sourceLine({ source: 'Report https://example.test/x)' })).toBe('https://example.test/x');
  });
  it.each([{}, { inferred: true }, { source: 'inferred' }, null, undefined, { reasoning: 'Inferred: from the brand inputs' }])(
    'is never bare: %j', item => {
      const line = sourceLine(item as any);
      expect(line.startsWith('Inferred: ')).toBe(true);
      expect(line.length).toBeGreaterThan('Inferred: '.length + 5);
      expect(line).not.toMatch(/inferred:\s*inferred/i);
    });
  it('the page renders the source line under each item', () => {
    expect(swotSrc).toMatch(/item\.source/);
  });
});

describe('sony-pilot: no placeholder fields', () => {
  it('the SWOT page has no dash/placeholder metrics', () => {
    expect(swotSrc).not.toMatch(/Signal count not computed|Analysis accuracy|ANALYSIS ACCURACY|displayedAccuracy/);
    expect(swotSrc).not.toMatch(/swotData\.accuracy|swotData\.signals/);
    expect(swotSrc).toMatch(/metrics\.strategic_points/);
  });
  it('shows signals only when a real count exists', () => {
    expect(swotSrc).toMatch(/signalsCount !== null/);
  });
});

describe('sony-pilot: rerun never errors and never empties', () => {
  it('keeps the previous analysis with one calm inline note', () => {
    expect(KEPT_PREVIOUS_NOTE).toBe('We kept your previous analysis; a fresh one is not available right now. Try again later.');
    expect(swotSrc).toMatch(/hadResult/);
    expect(swotSrc).toMatch(/setKeptNote\(KEPT_PREVIOUS_NOTE\)/);
    expect(swotSrc).toMatch(/handleAnalyze\(true\)/); // the Re-run button is a different strategy
    expect(swotSrc).toMatch(/rerun = false/);
  });
  it('a failed rerun does not clear the screen or raise the error banner', () => {
    const failBranch = swotSrc.slice(swotSrc.indexOf('if (!raw) {'), swotSrc.indexOf('const finalSwot'));
    expect(failBranch).toMatch(/if \(hadResult\) \{\s*setKeptNote/);
    // setSwotData(null) / setError only in the no-previous-result else branch
    expect(failBranch.indexOf('setSwotData(null)')).toBeGreaterThan(failBranch.indexOf('} else {'));
    expect(failBranch.indexOf('setError(')).toBeGreaterThan(failBranch.indexOf('} else {'));
  });
  it('the old error text is gone from the UI', () => {
    for (const src of [swotSrc, audienceSrc, dnaSrc]) expect(src).not.toMatch(/We couldn.t finish your SWOT/);
  });
});

describe('sony-pilot: audience', () => {
  it('never renders validation notes', () => {
    expect(audienceSrc).not.toMatch(/Validation notes|validationWarnings|validation_warnings/);
  });
  it('never renders an incomplete persona', () => {
    expect(audienceSrc).toMatch(/isCompletePersona/);
    for (const f of ['motivations', 'objections', 'pain_points', 'ranked_channels', 'inputs_used'])
      expect(audienceSrc).toContain(`p.${f}`);
  });
  it.each(BRANDS)('driver labels for $name carry no apparel wording', b => {
    const labels = buildDriverOptions({ product: b.product, industry: b.industry }).join(' | ');
    expect(labels).not.toMatch(/perfect fit|body (types?|positivity)|apparel|activewear|gym ?wear|gymshark|fashion/i);
    expect(labels).toContain(b.product.split(/[,;/]|\band\b/i)[0].trim().toLowerCase().slice(0, 20));
  });
  it('the page has no hard-coded apparel text anywhere', () => {
    expect(audienceSrc).not.toMatch(/perfect fit|body types?|body positivity|gymshark|activewear|gym wear|fashion capitals/i);
  });
});

describe('sony-pilot: brand dna', () => {
  it('does not render the platform system note, and renders the role map and one differentiator template', () => {
    expect(dnaSrc).not.toMatch(/platformStrategy\.note/);
    expect(dnaSrc).toMatch(/colour_role_map/);
    expect(dnaSrc).toMatch(/source_label/);
    expect(dnaSrc).not.toMatch(/Colour Usage Rules \(WCAG 2\.1, computed\)/); // the raw list of pairs is gone
  });
  it("does not prefill another brand's name or slogan", () => {
    expect(dnaSrc).not.toMatch(/useState\('Marketing As Art'\)|spray and pray/);
  });
});

describe('global: raw errors never reach the UI; the correlation id stays in the console', () => {
  const ENGINE_PAGES: string[][] = [
    ['app', 'brand-dna', 'page.tsx'],
    ['app', 'audience', 'page.tsx'],
    ['app', 'swot-workspace', 'page.tsx'],
    ['app', '(dashboard)', 'intelligence', 'page.tsx'],
    ['app', '(dashboard)', 'competitor-radar', 'page.tsx'],
  ];
  it.each(ENGINE_PAGES)('%s sets error state only from friendlyMessage() or a fixed sentence', (...parts) => {
    const src = read(...parts);
    const calls = [...src.matchAll(/\bset(?:Error|ErrorAnalysis|ErrorPrediction|ErrorScoring)\(([^;]*?)\);/g)].map(m => m[1].trim());
    expect(calls.length).toBeGreaterThan(0);
    for (const arg of calls) {
      if (arg === 'null' || arg === 'FRIENDLY_MESSAGE' || arg.startsWith('friendlyMessage(')) continue;
      expect(arg, `raw error value passed to setError: ${arg}`).toMatch(/^(['"`])[^$]*\1$/);
      expect(arg).not.toMatch(/\.message|status|detail|correlation|\$\{/);
    }
    expect(src).not.toMatch(/\{(?:err|e|error)\.message\}/);
    expect(src).not.toMatch(/correlation_id|correlationId/);
  });
  it.each([['app', 'brand-dna', 'page.tsx'], ['app', 'audience', 'page.tsx'], ['app', 'swot-workspace', 'page.tsx']])(
    '%s offers Retry on a failure',
    (...parts) => {
      expect(read(...parts)).toMatch(/<FriendlyError[^>]*onRetry=/);
    },
  );
  it('every API failure maps to the friendly message; the correlation id only reaches the console', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const status of [400, 401, 403, 404, 408, 409, 422, 429, 500, 502, 503, 504]) {
      const res = new Response(
        JSON.stringify({ detail: { message: 'x', retry: true, correlation_id: 'abc123def456', quality_gate: { critical_failures: ['SW1'] } } }),
        { status },
      );
      const err = await errorFromResponse(res, 'SWOT analysis');
      const shown = friendlyMessage(err);
      expect(shown).toBe(FRIENDLY_MESSAGE);
      expect(shown).not.toMatch(/abc123def456|SW1|\d{3}|\{|correlation/i);
      expect(spy.mock.calls.flat().join(' ')).toContain('abc123def456'); // technical detail went to the console
    }
    spy.mockRestore();
  });
});
