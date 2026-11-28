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
      for (const selector of group.split(',')) expect(selector.trim(), selector).toMatch(/^\.ordi-demo\b/);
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
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as Colour;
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

describe('text over the animation', () => {
  const INKS = ['--maa-text', '--maa-text-38', '--maa-text-45', '--maa-text-55', '--maa-text-62', '--maa-text-72',
    '--maa-accent-light', '--maa-accent-label', '--maa-success', '--maa-warning'];
  // The brightest and the darkest thing the animation can put behind a card. Blur only averages between them.
  const BEHIND: [string, Colour][] = [['a white frame', [255, 255, 255, 1]], ['the night sky', [3, 6, 13, 1]]];
  const surfaces = (behind: Colour): [string, Colour][] => {
    const card = over(token('--ordi-card'), behind);
    return [
      ['a card', card],
      ['a cell on a card', over(token('--maa-bg-cell'), card)],
      ['an active row', over([255, 255, 255, 0.07], card)],
      ['a pressed control', over([232, 176, 75, 0.12], card)],
      ['a tooltip', token('--ordi-solid')],
    ];
  };

  it('uses the main site’s card and gold hairline', () => {
    const landing = read('public/landing.html');
    expect(landing).toContain('.cd,.lit,.pc{background:rgba(6,10,20,.78)!important;backdrop-filter:blur(12px)');
    expect(landing).toContain('--ln:rgba(232,176,75,.22)');
    expect(token('--ordi-card')).toEqual([6, 10, 20, 0.78]);
    expect(token('--ordi-hairline')).toEqual([232, 176, 75, 0.22]);
    expect(css).toContain('backdrop-filter: blur(12px)');
    expect(css).toContain("--ordi-serif: 'Cormorant Garamond', Georgia, serif");
  });

  it.each(BEHIND)('keeps every ink at AA over %s', (_name, behind) => {
    const failing = surfaces(behind).flatMap(([surface, ground]) => INKS
      .map((ink) => [ink, surface, contrast(token(ink), ground)] as const)
      .filter(([, , ratio]) => ratio < 4.5));
    expect(failing).toEqual([]);
  });

  it('would fail without the card', () => {
    expect(contrast(token('--maa-text-72'), [255, 255, 255, 1])).toBeLessThan(4.5);
  });

  it('has no opaque page backdrop, no light theme and no new font', () => {
    expect(css).not.toMatch(/prefers-color-scheme/);
    const page = /\.ordi-demo\s*\{([^}]*)\}/.exec(css)![1];
    expect(page).not.toMatch(/(^|[\s;])background(-color)?:/);
    expect(css).not.toMatch(/@font-face|@import|fonts\.googleapis/);
    expect(read('app/fonts.ts')).not.toMatch(/cormorant/i);
  });
});
