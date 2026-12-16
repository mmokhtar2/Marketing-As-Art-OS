// Phase 5D: the demo pages' look over the site's animated background.
//
// The animation (public/maa-cinema.html) is mounted once by app/layout.tsx, for every route of the app, as on the main
// site. The demo adds no second one. What these tests keep to the demo pages is what phase 5D added: the card style
// and the Motion switch.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '@/app/demo/ordi/[industry]/page';
import { WAVE_A, WAVE_B } from '@/lib/ordi-demo/industries';
import MotionControl from '@/components/ordi/MotionControl';
import { NEXT, initialMotion, motionLabel, pressed, type Mode } from '@/lib/ordi-demo/motion';

const FRONT = path.resolve(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(FRONT, file), 'utf8');
const sources = (folder: string): string[] => fs.readdirSync(path.join(FRONT, folder), { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? sources(`${folder}/${entry.name}`)
    : /\.(tsx?|css)$/.test(entry.name) ? [`${folder}/${entry.name}`] : []));
const APP = ['app', 'components', 'lib'].flatMap(sources);
const DEMO = (file: string) =>
  file.startsWith('app/demo/ordi/') || file.startsWith('components/ordi/') || file.startsWith('lib/ordi-demo/');
const css = read('components/ordi/ordi-theme.css').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the animated layer', () => {
  it('is mounted once, by the root layout, and by nothing in the demo', () => {
    const mounting = APP.filter((f) => /<iframe[\s\S]{0,200}maa-cinema\.html/.test(read(f)));
    expect(mounting).toEqual(['app/layout.tsx']);
    expect(read('app/layout.tsx').match(/<iframe\b/g)).toHaveLength(1);
    for (const file of APP.filter(DEMO)) expect(read(file), file).not.toMatch(/<iframe\b/);
  });

  it.each([...WAVE_A, ...WAVE_B])('is not mounted a second time by the %s page', async (industry) => {
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ industry }) }));
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<canvas');
  });

  it('still offers the calls the Motion switch makes', () => {
    const engine = read('public/maa-cinema.html');
    for (const call of ['window.MAAcinema=', 'setMotion,getMotion:()=>MOTION', 'pause(){paused=true}',
      'resume(){paused=false}', "const MKEY='maa.motion'"]) expect(engine).toContain(call);
  });
});

describe('what the demo adds stays on the demo', () => {
  it('is imported by no route outside it', () => {
    const outside = APP.filter((f) => !DEMO(f) && /(components\/ordi|ordi-theme|ordi-demo\/motion)/.test(read(f)));
    expect(outside).toEqual([]);
  });

  it('styles nothing but the demo pages', () => {
    const selectors = [...css.replace(/@media[^{]*\{/g, '').matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim());
    expect(selectors.length).toBeGreaterThan(20);
    for (const group of selectors) {
      // Commas inside :is(...) do not start another selector.
      for (const selector of group.split(/,(?![^()]*\))/)) expect(selector.trim(), selector).toMatch(/^\.ordi-demo\b/);
    }
  });

  it('draws no switch before the animation has answered', () => {
    expect(renderToStaticMarkup(createElement(MotionControl))).toBe('');
  });
});

describe('the Motion switch', () => {
  const MODES: Mode[] = ['full', 'calm', 'off'];

  it.each(MODES)('with a stored setting of %s, follows it, and holds it still on reduced motion', (mode) => {
    expect(initialMotion(mode, false)).toEqual({ mode, held: false });
    expect(initialMotion(mode, true)).toEqual({ mode, held: mode !== 'off' });
  });

  it('cycles full, calm, off, as the animation’s own switch does', () => {
    expect(NEXT).toEqual({ full: 'calm', calm: 'off', off: 'full' });
    expect(read('public/maa-cinema.html')).toContain("setMotion({full:'calm',calm:'off',off:'full'}[MOTION])");
    for (const mode of MODES) expect(pressed({ mode, held: false })).toEqual({ mode: NEXT[mode], held: false });
  });

  it('starts held motion in full when pressed', () => {
    expect(pressed({ mode: 'calm', held: true })).toEqual({ mode: 'full', held: false });
  });

  it('says what the picture is doing', () => {
    expect(motionLabel({ mode: 'calm', held: false })).toBe('Motion: Calm');
    expect(motionLabel({ mode: 'full', held: true })).toBe('Motion: Paused (reduced motion)');
  });
});

type Colour = [number, number, number, number];
const parseColour = (value: string): Colour => {
  // The production build rewrites colours as hex, in three, four, six or eight digits.
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value);
  if (hex) {
    const full = hex[1].length < 5 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
    const [r, g, b, a = 255] = full.match(/../g)!.map((pair) => parseInt(pair, 16));
    return [r, g, b, a / 255];
  }
  const parts = /^rgba?\(([^)]+)\)$/.exec(value)![1].split(',').map(Number);
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
};
const over = (top: Colour, under: Colour): Colour =>
  [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as Colour;
const luminance = (c: Colour) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
  const v = c[i] / 255;
  return sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
}, 0);
const contrast = (ink: Colour, ground: Colour) => {
  const [a, b] = [luminance(over(ink, ground)), luminance(ground)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};
/** A token as the demo sees it: its own value if it sets one, else the site's. */
const token = (name: string): Colour => {
  const found = new RegExp(`${name}:\\s*([^;]+);`);
  return parseColour((found.exec(css) ?? found.exec(read('app/globals.css')))![1].trim());
};

const CARD_INK: Colour = [10, 16, 30, 1];
/** The declarations of every rule that lists this selector. */
const rulesFor = (selector: string) => [...css.replace(/@media[^{]*\{/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, selectors]) => selectors.split(/,(?![^()]*\))/).some((s) => s.trim() === selector))
  .map(([, , body]) => body).join('\n');

const haloLayers = () => /--ordi-halo:\s*([^;]+);/.exec(css)![1].split(',').map((s) => s.replace(/\s+/g, ' ').trim());

describe('the cards let the animation through', () => {
  it('uses the card of the animation’s own page: its navy at .42 to .5, blurred 3 to 4 px', () => {
    expect(read('public/maa-cinema.html'))
      .toContain('.card{background:rgba(10,16,30,.5);border:1px solid var(--line);border-radius:10px;padding:18px;backdrop-filter:blur(4px)}');
    const card = token('--ordi-card');
    expect(card.slice(0, 3)).toEqual(CARD_INK.slice(0, 3));
    expect(card[3]).toBeGreaterThanOrEqual(0.42);
    expect(card[3]).toBeLessThanOrEqual(0.5);
    const blurs = [...css.matchAll(/backdrop-filter:\s*blur\(([\d.]+)px\)/g)].map((m) => Number(m[1]));
    expect(blurs.length).toBeGreaterThanOrEqual(2);
    for (const blur of blurs) expect(blur >= 3 && blur <= 4, `${blur}px`).toBe(true);
  });

  it('keeps the gold hairline', () => {
    expect(token('--ordi-hairline')).toEqual([232, 176, 75, 0.22]);
    expect(rulesFor('.ordi-demo .rounded-maa-card')).toContain('border-color: var(--ordi-hairline)');
  });

  it('keeps a dark edge on bars that leaves a bar of zero invisible', () => {
    // A box shadow is drawn round an element of no width; a drop shadow follows only what is painted.
    const bars = rulesFor('.ordi-demo .ordi-mark.ordi-fill:not(.ordi-gap)');
    expect(bars).toMatch(/filter: drop-shadow\([^;]*var\(--ordi-solid\)\)/);
    expect(bars).not.toContain('box-shadow');
  });

  it('gives a chart’s plot area the card’s own surface: no fill of its own, the same hairline', () => {
    const plot = rulesFor('.ordi-demo .ordi-plot');
    expect(plot).toContain('background-color: transparent');
    expect(plot).toContain('border: 1px solid var(--ordi-hairline)');
  });

  it('thins nothing but the space behind tables, long paragraphs and boxed text, to about .62 in all', () => {
    const card = token('--ordi-card')[3];
    const scrim = token('--ordi-scrim');
    expect(scrim.slice(0, 3)).toEqual(CARD_INK.slice(0, 3));
    const together = 1 - (1 - card) * (1 - scrim[3]);
    expect(together).toBeGreaterThanOrEqual(0.6);
    expect(together).toBeLessThanOrEqual(0.64);
    const blocks = /\.ordi-demo :is\(([^()]+)\)\s*\{\s*background-color: var\(--ordi-scrim\);/.exec(css)![1]
      .split(',').map((s) => s.trim());
    expect(blocks).toEqual(['.overflow-auto', 'p.text-sm', 'ul.text-sm', 'dl', '.bg-maa-cell']);
    // One inside another stays at .62: the scrims do not add up.
    expect(css).toMatch(/:is\(\.overflow-auto, p\.text-sm, ul\.text-sm, dl, \.bg-maa-cell\) :is\([^()]+\)\s*\{\s*background-color: transparent;/);
  });

  it('shadows every letter, those on buttons included', () => {
    expect(rulesFor('.ordi-demo')).toContain('text-shadow: var(--ordi-halo)');
    // Browsers take the shadow off form controls unless it is set on them.
    expect(rulesFor('.ordi-demo button')).toContain('text-shadow: var(--ordi-halo)');
  });

  it('draws that shadow as a dark edge: one pixel out, all the way round each letter', () => {
    const edge = token('--ordi-edge');
    expect(edge.slice(0, 3)).toEqual([3, 6, 13]);
    expect(edge[3]).toBeGreaterThanOrEqual(0.85);
    const layers = haloLayers();
    for (const x of ['-1px', '0', '1px']) {
      for (const y of ['-1px', '0', '1px']) {
        if (x !== '0' || y !== '0') expect(layers).toContain(`${x} ${y} 0 var(--ordi-edge)`);
      }
    }
    // The eight directions between those, so that no corner of a thin stroke is left bare.
    for (const [x, y] of [['1px', '0.5px'], ['0.5px', '1px']]) {
      for (const across of ['', '-']) {
        for (const down of ['', '-']) expect(layers).toContain(`${across}${x} ${down}${y} 0 var(--ordi-edge)`);
      }
    }
    for (const layer of layers) expect(layer).toMatch(/ var\(--ordi-edge\)$/);
  });

  it('gives the What-If scenario menus their own opaque ground, where the measurement cannot read the words', () => {
    // A closed menu draws its chosen word itself: there is no line of text for the contrast script to find.
    expect(rulesFor('.ordi-demo .ordi-select')).toContain('background-color: var(--ordi-solid)');
    const ground = token('--ordi-solid');
    expect(ground[3]).toBe(1);
    expect(contrast(token('--maa-text-72'), ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('--maa-accent-light'), ground)).toBeGreaterThanOrEqual(4.5);
  });

  it('has no opaque page backdrop, no light theme and no new font', () => {
    expect(css).not.toMatch(/prefers-color-scheme/);
    expect(css).toContain("--ordi-serif: 'Cormorant Garamond', Georgia, serif");
    const page = /\.ordi-demo\s*\{([^}]*)\}/.exec(css)![1];
    expect(page).not.toMatch(/(^|[\s;])background(-color)?:/);
    expect(css).not.toMatch(/@font-face|@import|fonts\.googleapis/);
    expect(read('app/fonts.ts')).not.toMatch(/cormorant/i);
  });
});

// The contrast itself cannot be computed here: it depends on the animation's picture and on where the shadow falls.
// scripts/ordi-contrast.mjs measures it in Chromium and writes the record read below.
interface Row { colour: string; exempt: boolean; tokens: string[]; lines: number; min: number; below45: number }
interface Record5E {
  quick: boolean;
  style: { declared: Record<string, string> };
  worstColour: Record<string, Record<string, { samples: number; channelMax: number[] }>>;
  flooded: Record<string, Row[]>;
  realFrames: { frames: unknown[]; colours: Row[] };
  layout: { views: number; sidewaysScroll: unknown[]; pageErrors: unknown[] };
}
const record = (): Record5E => JSON.parse(read('../ordi/fixtures/phase5e_contrast.json'));
const MODE_NAMES = ['full', 'calm', 'off'];
const INKS = ['--maa-text', '--maa-text-38', '--maa-text-45', '--maa-text-55', '--maa-text-62', '--maa-text-72',
  '--maa-accent-light', '--maa-accent-label', '--maa-success', '--maa-warning'];

describe('measured contrast over the animation', () => {
  const squeeze = (value: string) => value.replace(/\s+/g, ' ').trim();

  it('was measured on the colours the stylesheet has now (else run scripts/ordi-contrast.mjs again)', () => {
    const declared = record().style.declared;
    for (const name of ['--ordi-card', '--ordi-scrim', '--ordi-edge', ...INKS]) {
      const found = new RegExp(`${name}:\\s*([^;]+);`);
      const now = (found.exec(css) ?? found.exec(read('app/globals.css')))![1];
      // As colours, not as text: the build writes the same colour another way, its opacity to one part in 255.
      const [then, today] = [parseColour(squeeze(declared[name])), parseColour(squeeze(now))];
      expect(then.slice(0, 3), name).toEqual(today.slice(0, 3));
      expect(Math.abs(then[3] - today[3]), name).toBeLessThanOrEqual(0.5 / 255 + 1e-9);
    }
    // The browser reports the shadow with the edge colour already in place.
    const now = haloLayers().join(', ').replaceAll('var(--ordi-edge)', squeeze(declared['--ordi-edge']));
    // The build also drops the zero before a decimal point.
    const written = squeeze(declared['--ordi-halo']).replace(/ ,/g, ',').replace(/(^|[ -])\.(?=[0-9])/g, '$10.');
    expect(written).toBe(now);
  });

  it('is a full run: every tab of ten industries in full motion, of three in calm and off, desktop and mobile', () => {
    const { quick, layout, flooded, realFrames } = record();
    expect(quick).toBe(false);
    expect(Object.keys(flooded)).toEqual(MODE_NAMES);
    expect(layout.views).toBe((10 + 3 + 3) * 4 * 2);
    expect(realFrames.frames).toHaveLength(3 * 3 * 2);
  });

  it('sampled the real canvas many times, and met frames far brighter than the night sky', () => {
    for (const mode of ['full', 'calm']) {
      for (const seen of Object.values(record().worstColour[mode])) {
        expect(seen.samples).toBeGreaterThan(200);
        expect(Math.min(...seen.channelMax)).toBeGreaterThan(180);
      }
    }
  });

  it.each(MODE_NAMES)('keeps every text colour at AA over the brightest colour of %s motion', (mode) => {
    const rows = record().flooded[mode].filter((r) => !r.exempt);
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows.filter((r) => r.min < 4.5 || r.below45 > 0)).toEqual([]);
  });

  it('keeps every text colour at AA over the real frames', () => {
    const rows = record().realFrames.colours.filter((r) => !r.exempt);
    expect(rows.filter((r) => r.min < 4.5 || r.below45 > 0)).toEqual([]);
  });

  it('leans on the shadow: the card alone would not carry a quiet ink over the brightest frame', () => {
    const brightest = record().worstColour.full.desktop.channelMax;
    const card = over(token('--ordi-card'), [brightest[0], brightest[1], brightest[2], 1]);
    expect(contrast(token('--maa-text-72'), card)).toBeLessThan(4.5);
  });

  it('met no sideways scroll and no page error', () => {
    expect(record().layout.sidewaysScroll).toEqual([]);
    expect(record().layout.pageErrors).toEqual([]);
  });
});
