// Measures, in Chromium, the contrast of the text on the ORDI demo pages over the animated background.
//
//   npm run build && npx next start -p 3917
//   node scripts/ordi-contrast.mjs --base http://localhost:3917 --out ../ordi/fixtures/phase5e_contrast.json
//
// 1. Sample. The animation (public/maa-cinema.html) is run on a controlled clock with a seeded random source, its
//    effects are triggered, and both of its canvases are read many times, blurred as a card blurs them. The brightest
//    value of each channel over every sample is the "worst colour" of a motion mode.
// 2. Measure. The animation is paused and that colour put behind the page from edge to edge, so that every text on
//    the page has the worst case behind it wherever it is. Each line of text is then photographed three times: with the
//    text transparent and its shadow kept (what is rendered behind the letters), with the text transparent and no
//    shadow, and in a solid colour (where the letters are). The ratio is the text's own colour against the lightest
//    pixel under the letters or one CSS pixel from them.
// 3. Real frames. The same measurement over unpainted frames holding the moon and the light beams.
//
// --quick measures one industry, for working on the style. --work <folder> keeps each finished step, so that an
// interrupted run continues; empty it after any change. --parallel 2 measures two pages at once. Nothing here is imported by the app.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? true);
};
const flag = (name) => process.argv.includes(`--${name}`);
const FRONT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = arg('base', 'http://localhost:3917');
const OUT = arg('out', null);
const QUICK = flag('quick');
const WORK = arg('work', null);
const PARALLEL = Number(arg('parallel', 1));

const ALL = ['financial_services', 'ecommerce_retail', 'logistics_supply_chain', 'insurance', 'saas_technology',
  'manufacturing', 'healthcare_operations', 'energy_utilities', 'real_estate', 'marketing_advertising'];
const SHOWN = ['financial_services', 'logistics_supply_chain', 'healthcare_operations'];
const TABS = ['dashboard', 'decisions', 'report', 'what-if'];
const MODES = ['full', 'calm', 'off'];
export const VIEWPORTS = {
  desktop: { width: 1280, height: 800, scale: 1, tall: 1400 },
  mobile: { width: 375, height: 812, scale: 2, tall: 1200 },
};
const INKS = ['--maa-text', '--maa-text-38', '--maa-text-45', '--maa-text-55', '--maa-text-62', '--maa-text-72',
  '--maa-accent-light', '--maa-accent-label', '--maa-success', '--maa-warning'];

/** Runs in every frame before its own scripts: the same random numbers each time, and the chosen settings. */
function settle([seed, mode]) {
  let a = seed >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    localStorage.setItem('maa.motion', mode);
    localStorage.setItem('maa_cookie_consent', 'denied');
  } catch { /* storage unavailable */ }
}

export async function open(browser, { viewport, mode, seed = 1, clock = false, url }) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale,
  });
  await context.addInitScript(settle, [seed, mode]);
  if (clock) await context.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'load' });
  for (let tries = 0; ; tries += 1) {
    const cinema = page.frames().find((f) => f.url().includes('/maa-cinema.html'));
    const ready = cinema && await cinema.evaluate(() => !!window.MAAcinema).catch(() => false);
    if (ready && await page.locator('.ordi-motion').count()) return { context, page, cinema, errors };
    if (tries > 150) throw new Error(`The animation or the Motion switch never appeared on ${url}`);
    if (clock) await context.clock.runFor(100);
    else await new Promise((r) => setTimeout(r, 100));
  }
}

// ---------------------------------------------------------------- sampling the canvas

/** The brightest pixel of the animation's two canvases after the blur of a card. Runs inside the animation's frame. */
function brightest(pageBlur) {
  const [back, ...rest] = document.querySelectorAll('canvas');
  const front = rest[rest.length - 1];
  // Read at half size, with half the blur: the same average of the picture from a quarter of the pixels.
  const W = Math.round(innerWidth / 2);
  const H = Math.round(innerHeight / 2);
  const blur = pageBlur / 2;
  const scratch = (window.__ordiScratch ??= document.createElement('canvas'));
  scratch.width = W;
  scratch.height = H;
  const x = scratch.getContext('2d', { willReadFrequently: true });
  x.filter = `blur(${blur}px)`;
  x.drawImage(back, 0, 0, W, H);
  x.drawImage(front, 0, 0, W, H);
  const data = x.getImageData(0, 0, W, H).data;
  const linear = (v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const channel = [0, 0, 0];
  let best = { L: -1 };
  // The blur fades out at the canvas edge, so the border is left out.
  const edge = Math.ceil(blur * 3);
  for (let py = edge; py < H - edge; py += 1) {
    for (let px = edge; px < W - edge; px += 1) {
      const i = (py * W + px) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r > channel[0]) channel[0] = r;
      if (g > channel[1]) channel[1] = g;
      if (b > channel[2]) channel[2] = b;
      const L = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      if (L > best.L) best = { L, rgb: [r, g, b], at: [px * 2, py * 2] };
    }
  }
  return { channel, best };
}

const NAMED = ['moon', 'horizon', 'aurora'];
const EVERY = ['moon', 'horizon', 'aurora', 'comet', 'meteor', 'rocket', 'shower', 'satellites', 'orbit',
  'constellation', 'glyph', 'ripple'];

async function sample(browser, viewport, mode, blur) {
  const runs = [];
  // Seeds 1-3: the moon, the horizon flare and the aurora together. Seeds 4-6: every effect as well.
  for (const seed of QUICK ? [1, 4] : [1, 2, 3, 4, 5, 6]) {
    const { context, cinema } = await open(browser, {
      viewport, mode, seed, clock: true, url: `${BASE}/demo/ordi/financial_services/`,
    });
    const effects = seed <= 3 ? NAMED : EVERY;
    const seconds = QUICK ? 18 : 36; // a moon is overhead for 30 s
    let samples = 0;
    const found = { channel: [0, 0, 0], best: { L: -1 } };
    for (let step = 0; step < seconds * 2; step += 1) {
      // A new moon every 9 s, a flare and an aurora every 8 s; the others one at a time, each second.
      const due = [];
      if (step % 18 === 0) due.push('moon');
      if (step % 16 === 2) due.push('horizon', 'aurora');
      if (effects === EVERY && step % 2 === 1) due.push(EVERY[3 + (step >> 1) % (EVERY.length - 3)]);
      if (due.length) await cinema.evaluate((names) => names.forEach((n) => window.MAAcinema.trigger(n)), due);
      await context.clock.runFor(500);
      const got = await cinema.evaluate(brightest, blur);
      samples += 1;
      found.channel = found.channel.map((v, i) => Math.max(v, got.channel[i]));
      if (got.best.L > found.best.L) found.best = { ...got.best, seed, second: (step + 1) / 2 };
    }
    runs.push({ seed, samples, ...found });
    await context.close();
    // Off draws one still sky: nothing changes from sample to sample.
    if (mode === 'off' && seed >= (QUICK ? 1 : 2)) break;
  }
  return {
    samples: runs.reduce((n, r) => n + r.samples, 0),
    channelMax: [0, 1, 2].map((i) => Math.max(...runs.map((r) => r.channel[i]))),
    brightestPixel: runs.map((r) => r.best).sort((a, b) => b.L - a.L)[0],
  };
}

// ---------------------------------------------------------------- measuring the text

const linear = (v) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const LUT = Array.from({ length: 256 }, (_, v) => linear(v));
const ratio = (ink, r, g, b) => {
  const a = ink[3];
  const mix = (top, under) => Math.round(top * a + under * (1 - a));
  const f = 0.2126 * LUT[mix(ink[0], r)] + 0.7152 * LUT[mix(ink[1], g)] + 0.0722 * LUT[mix(ink[2], b)];
  const k = 0.2126 * LUT[r] + 0.7152 * LUT[g] + 0.0722 * LUT[b];
  return (Math.max(f, k) + 0.05) / (Math.min(f, k) + 0.05);
};

const BARE = '.ordi-demo, .ordi-demo * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; transition: none !important; }';
const NO_SHADOW = '.ordi-demo, .ordi-demo * { text-shadow: none !important; }';
const SOLID = '.ordi-demo, .ordi-demo * { color: #ff00ff !important; -webkit-text-fill-color: #ff00ff !important; text-decoration-color: transparent !important; transition: none !important; }';
export const OPEN_UP = `.ordi-demo [class*="max-h-"] { max-height: none !important; }
.ordi-demo .overflow-auto { overflow: visible !important; }
.ordi-demo th, .ordi-demo td { white-space: normal !important; overflow-wrap: anywhere; }
.ordi-demo *, .ordi-demo *::before { transition: none !important; }`;

/** Every line of text on the page that is inside the window now. Runs in the page. */
function lines({ done, within }) {
  const seen = new Set(done);
  const out = [];
  const walker = document.createTreeWalker(document.querySelector('.ordi-demo'), NodeFilter.SHOW_TEXT);
  let index = -1;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    index += 1;
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (el.closest('.sr-only, [role="tooltip"], [hidden]')) continue;
    if (within && !el.closest(within)) continue;
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible') continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    [...range.getClientRects()].forEach((r, n) => {
      const key = `${index}:${n}`;
      if (seen.has(key) || r.width < 2 || r.height < 2) return;
      if (r.top < 0 || r.bottom > innerHeight || r.right > innerWidth + 1 || r.left < -1) return;
      // Skipped while something else lies over it (the fixed Motion switch); read again after the next scroll.
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && !el.contains(top) && !top.contains(el)) return;
      let opacity = 1;
      for (let at = el; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity);
      out.push({
        key, x: r.left, y: r.top, w: r.width, h: r.height, color: style.color, opacity,
        exempt: !!el.closest('[aria-disabled="true"]'), text: node.textContent.trim().slice(0, 60),
        size: style.fontSize, weight: style.fontWeight,
      });
    });
  }
  return out;
}

const parseColour = (value) => {
  const parts = /^rgba?\(([^)]+)\)$/.exec(value)?.[1].split(/[,/ ]+/).filter(Boolean).map(Number);
  if (!parts) throw new Error(`Unreadable colour ${value}`);
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
};

const sessions = new WeakMap();

/**
 * The window as it is drawn with these extra rules, as raw pixels. At one pixel per CSS pixel, Chromium's quick PNG
 * gives the same pixels sooner; at two, only Playwright's own capture keeps the emulated screen.
 */
async function shot(page, css, scale) {
  const handles = [];
  for (const content of css) handles.push(await page.addStyleTag({ content }));
  let png;
  if (scale === 1) {
    if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page));
    const { data } = await sessions.get(page).send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    png = Buffer.from(data, 'base64');
  } else {
    png = await page.screenshot({ caret: 'hide' });
  }
  for (const h of handles) await h.evaluate((el) => el.remove());
  const photo = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const wanted = page.viewportSize().width * scale;
  if (photo.info.width !== wanted) throw new Error(`A photograph ${photo.info.width} px wide where ${wanted} was expected`);
  return photo;
}

/** The worst ratios of one line, from the three photographs. */
function judge(item, scale, bare, flat, solid) {
  const { width, height } = bare.info;
  const x0 = Math.max(0, Math.floor(item.x * scale));
  const y0 = Math.max(0, Math.floor(item.y * scale));
  const x1 = Math.min(width, Math.ceil((item.x + item.w) * scale));
  const y1 = Math.min(height, Math.ceil((item.y + item.h) * scale));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) {
    throw new Error(`A line lies outside its photograph (${width}x${height}): ${JSON.stringify(item)}`);
  }
  const cover = new Float32Array(w * h);
  let most = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = ((y0 + y) * width + x0 + x) * 3;
      const d = Math.abs(solid.data[i] - flat.data[i]) + Math.abs(solid.data[i + 1] - flat.data[i + 1])
        + Math.abs(solid.data[i + 2] - flat.data[i + 2]);
      cover[y * w + x] = d;
      if (d > most) most = d;
    }
  }
  if (most < 40) return null; // nothing of this line is painted
  const reach = Math.round(scale);
  const near = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (cover[y * w + x] < most * 0.5) continue;
      for (let dy = -reach; dy <= reach; dy += 1) {
        for (let dx = -reach; dx <= reach; dx += 1) {
          if (y + dy >= 0 && y + dy < h && x + dx >= 0 && x + dx < w) near[(y + dy) * w + x + dx] = 1;
        }
      }
    }
  }
  const ink = parseColour(item.color);
  ink[3] *= item.opacity;
  const halo = [];
  let without = Infinity;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!near[y * w + x]) continue;
      const i = ((y0 + y) * width + x0 + x) * 3;
      halo.push(ratio(ink, bare.data[i], bare.data[i + 1], bare.data[i + 2]));
      without = Math.min(without, ratio(ink, flat.data[i], flat.data[i + 1], flat.data[i + 2]));
    }
  }
  if (!halo.length) return null;
  halo.sort((a, b) => a - b);
  return { worst: halo[0], typical: halo[Math.floor(halo.length / 2)], without };
}

/** Walks down the page, reading each line of text once. */
export async function readPage(page, scale, onLine, within = null, screens = Infinity) {
  const done = [];
  const viewport = page.viewportSize();
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0, n = 0; n < screens; y += viewport.height - 160, n += 1) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    const items = await page.evaluate(lines, { done, within });
    if (items.length) {
      const bare = await shot(page, [BARE], scale);
      const flat = await shot(page, [BARE, NO_SHADOW], scale);
      const solid = await shot(page, [SOLID, NO_SHADOW], scale);
      for (const item of items) {
        done.push(item.key);
        const got = judge(item, scale, bare, flat, solid);
        if (got) onLine(item, got);
      }
    }
    if (y + viewport.height >= total) break;
  }
}

/** The worst of each text colour over the lines given to it. Tallies of single views are merged into one. */
export function tally() {
  const colours = new Map();
  const rowOf = (key, color, exempt) => {
    const row = colours.get(key) ?? {
      colour: key, color, exempt, lines: 0, min: 99, minTypical: 99, minWithoutHalo: 99, below45: 0,
      below45WithoutHalo: 0, worstAt: null,
    };
    colours.set(key, row);
    return row;
  };
  const fold = (row, got) => {
    row.lines += got.lines;
    if (got.min < row.min) {
      row.min = got.min;
      row.worstAt = got.worstAt;
    }
    row.minTypical = Math.min(row.minTypical, got.minTypical);
    row.minWithoutHalo = Math.min(row.minWithoutHalo, got.minWithoutHalo);
    row.below45 += got.below45;
    row.below45WithoutHalo += got.below45WithoutHalo;
  };
  return {
    add(item, got, where) {
      const faded = item.opacity < 1 ? ` x${item.opacity.toFixed(2)}` : '';
      const key = `${item.color}${faded}${item.exempt ? ' (disabled control)' : ''}`;
      fold(rowOf(key, item.color, item.exempt), {
        lines: 1, min: got.worst, minTypical: got.typical, minWithoutHalo: got.without,
        below45: got.worst < 4.5 ? 1 : 0, below45WithoutHalo: got.without < 4.5 ? 1 : 0,
        worstAt: `${where}: ${item.size}/${item.weight} "${item.text}"`,
      });
    },
    merge(rows) {
      for (const got of rows) fold(rowOf(got.colour, got.color, got.exempt), got);
    },
    raw: () => [...colours.values()],
    rows(tokens) {
      const two = (v) => Math.floor(v * 100) / 100;
      return [...colours.values()].map(({ color, ...row }) => ({
        ...row, tokens: tokens.filter((t) => t.color === color).map((t) => t.name),
        min: two(row.min), minTypical: two(row.minTypical), minWithoutHalo: two(row.minWithoutHalo),
      })).sort((x, y) => x.min - y.min);
    },
  };
}

export const tokensOf = (page) => page.evaluate((names) => {
  const probe = document.querySelector('.ordi-demo').appendChild(document.createElement('i'));
  const out = names.map((name) => {
    probe.style.color = `var(${name})`;
    return { name, color: getComputedStyle(probe).color };
  });
  probe.remove();
  return out;
}, INKS);

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Puts one colour behind the whole page: the animation is paused, its canvases are hidden and the page under them is
 * given that colour. Painting the canvases themselves is undone whenever the animation answers a resize.
 */
export async function flood(cinema, rgb) {
  await cinema.evaluate((c) => {
    window.MAAcinema.pause();
    document.querySelectorAll('canvas').forEach((canvas) => canvas.style.setProperty('display', 'none', 'important'));
    document.documentElement.style.setProperty('background', `rgb(${c.join(',')})`, 'important');
    document.body.style.setProperty('background', 'transparent', 'important');
  }, rgb);
}

/** Fails unless the margin beside the cards is that colour, so that no ratio is read over a darker page. */
export async function assertFlooded(page, rgb, scale) {
  const photo = await shot(page, [], scale);
  const { width, height } = photo.info;
  for (const y of [Math.floor(height * 0.3), Math.floor(height * 0.8)]) {
    const i = (y * width + 2) * 3;
    const seen = [photo.data[i], photo.data[i + 1], photo.data[i + 2]];
    if (seen.some((v, k) => Math.abs(v - rgb[k]) > 2)) {
      throw new Error(`The page behind the cards is rgb(${seen}) where rgb(${rgb}) was set`);
    }
  }
}

async function measureView(browser, { viewport, name, mode, worst, industry, tab }) {
  const url = `${BASE}/demo/ordi/${industry}/?tab=${tab}`;
  const { context, page, cinema, errors } = await open(browser, { viewport, mode, url });
  if (tab === 'dashboard') await page.waitForSelector('[data-chart-live]');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const tokens = await tokensOf(page);
  await page.setViewportSize({ width: viewport.width, height: viewport.tall });
  await pause(450); // the animation rebuilds its picture 150 ms after a resize
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await page.addStyleTag({ content: OPEN_UP });
  await flood(cinema, worst);
  await pause(150);
  await assertFlooded(page, worst, viewport.scale);
  const where = `${industry}/${tab}/${name}/${mode}`;
  const count = tally();
  await readPage(page, viewport.scale, (item, got) => count.add(item, got, where));
  if (tab === 'dashboard') {
    // The same page with every chart row highlighted, as one is while it is read.
    await page.evaluate(() => document.querySelectorAll('.ordi-row').forEach((r) => r.classList.add('ordi-row-active')));
    await readPage(page, viewport.scale, (item, got) => count.add(item, got, `${where}/rows highlighted`), '.ordi-row');
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await assertFlooded(page, worst, viewport.scale);
  await context.close();
  return { tokens, colours: count.raw(), layout: { view: where, sidewaysScroll: overflow, pageErrors: errors } };
}

/** Holds a frame with the moon, the horizon flare and the aurora at their strongest. */
export async function brightFrame(context, cinema) {
  await cinema.evaluate(() => window.MAAcinema.trigger('moon'));
  await context.clock.runFor(8000);
  await cinema.evaluate(() => { window.MAAcinema.trigger('aurora'); window.MAAcinema.trigger('horizon'); });
  await context.clock.runFor(7000);
  await cinema.evaluate(() => window.MAAcinema.pause());
}

async function measureReal(browser, { name, industry, seed, mode }) {
  const viewport = VIEWPORTS[name];
  const { scale } = viewport;
  const url = `${BASE}/demo/ordi/${industry}/?tab=dashboard`;
  const { context, page, cinema } = await open(browser, { viewport, mode, seed, clock: true, url });
  await brightFrame(context, cinema);
  const tokens = await tokensOf(page);
  const frame = await cinema.evaluate(brightest, 4);
  // The first three screens: the animation is fixed, so each shows text over a different part of the same frame.
  const count = tally();
  const done = [];
  for (let k = 0; k < 3; k += 1) {
    await page.evaluate((y) => window.scrollTo(0, y), k * (viewport.height - 160));
    const items = await page.evaluate(lines, { done, within: null });
    const bare = await shot(page, [BARE], scale);
    const flat = await shot(page, [BARE, NO_SHADOW], scale);
    const solid = await shot(page, [SOLID, NO_SHADOW], scale);
    for (const item of items) {
      done.push(item.key);
      const got = judge(item, viewport.scale, bare, flat, solid);
      if (got) count.add(item, got, `${industry}/dashboard/${name}/${mode}/real frame`);
    }
  }
  await context.close();
  return { tokens, colours: count.raw(), frame: { view: `${industry}/${name}/${mode}`, brightest: frame.best.rgb } };
}

/** The style the measurement was taken on, read from the page, so that a later change shows the record is stale. */
async function styleOf(browser) {
  const { context, page } = await open(browser, {
    viewport: VIEWPORTS.desktop, mode: 'off', url: `${BASE}/demo/ordi/financial_services/`,
  });
  const style = await page.evaluate(() => {
    const demo = getComputedStyle(document.querySelector('.ordi-demo'));
    const card = getComputedStyle(document.querySelector('.ordi-demo .rounded-maa-card'));
    return { card: card.backgroundColor, blur: card.backdropFilter, halo: demo.textShadow };
  });
  const declared = await page.evaluate((names) => {
    const demo = getComputedStyle(document.querySelector('.ordi-demo'));
    return Object.fromEntries(names.map((n) => [n, demo.getPropertyValue(n).trim()]));
  }, ['--ordi-card', '--ordi-scrim', '--ordi-edge', '--ordi-halo', ...INKS]);
  await context.close();
  return { rendered: style, declared };
}

/** The machine's graphics card where there is one: the animation is many times slower drawn in software. */
export const launch = () => chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
});

/** One step in a browser of its own, tried again if the browser dies, and kept in --work so a run resumes. */
async function unit(id, work) {
  const file = WORK && path.join(WORK, `${id.replace(/[^\w-]+/g, '_')}.json`);
  if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  for (let attempt = 1; ; attempt += 1) {
    const began = Date.now();
    let browser;
    try {
      browser = await launch();
      const result = await work(browser);
      if (file) {
        fs.writeFileSync(`${file}.part`, JSON.stringify(result));
        fs.renameSync(`${file}.part`, file);
      }
      process.stdout.write(`  ${id}: ${((Date.now() - began) / 1000).toFixed(0)} s\n`);
      return result;
    } catch (error) {
      process.stdout.write(`  ${id}: attempt ${attempt} failed: ${error.message.split('\n')[0]}\n`);
      if (attempt >= 4) throw error;
      await pause(3000);
    } finally {
      await browser?.close().catch(() => {});
    }
  }
}

/** Runs the jobs a few at a time, keeping their order. */
async function pool(jobs, width, work) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (next < jobs.length) {
      const i = next;
      next += 1;
      out[i] = await work(jobs[i]);
    }
  }));
  return out;
}

async function main() {
  if (WORK) fs.mkdirSync(WORK, { recursive: true });
  const style = await unit('style', styleOf);
  const blur = Number(/blur\(([\d.]+)px\)/.exec(style.rendered.blur)?.[1] ?? 0);
  process.stdout.write(`card ${style.rendered.card}, ${style.rendered.blur}\n`);

  const worst = {};
  for (const mode of MODES) {
    worst[mode] = {};
    for (const [name, viewport] of Object.entries(VIEWPORTS)) {
      const got = await unit(`sample ${mode} ${name}`, (b) => sample(b, { ...viewport, scale: 1 }, mode, blur));
      process.stdout.write(`sampled ${mode} ${name}: channel max ${got.channelMax}, brightest pixel ${got.brightestPixel.rgb}\n`);
      worst[mode][name] = got;
    }
  }

  let tokens = [];
  const layout = [];
  const byMode = {};
  const views = [];
  for (const mode of MODES) {
    for (const [name, viewport] of Object.entries(VIEWPORTS)) {
      // Full is measured on every industry; calm and off share its rules and are measured on the three shown.
      const industries = QUICK ? ['financial_services'] : mode === 'full' ? ALL : SHOWN;
      for (const industry of industries) {
        for (const tab of TABS) views.push({ viewport, name, mode, industry, tab });
      }
    }
  }
  const measured = await pool(views, PARALLEL, (view) => unit(
    `view ${view.industry} ${view.tab} ${view.name} ${view.mode}`,
    (b) => measureView(b, { ...view, worst: worst[view.mode][view.name].channelMax }),
  ));
  for (const mode of MODES) {
    const count = tally();
    views.forEach((view, i) => {
      if (view.mode !== mode) return;
      tokens = measured[i].tokens;
      layout.push(measured[i].layout);
      count.merge(measured[i].colours);
    });
    byMode[mode] = count.rows(tokens);
  }

  const real = tally();
  const frames = [];
  for (const name of Object.keys(VIEWPORTS)) {
    for (const [n, industry] of (QUICK ? SHOWN.slice(0, 1) : SHOWN).entries()) {
      for (const mode of MODES) {
        const got = await unit(`real ${industry} ${name} ${mode}`,
          (b) => measureReal(b, { name, industry, mode, seed: 11 + n }));
        frames.push(got.frame);
        real.merge(got.colours);
      }
    }
  }

  const record = {
    measured: 'Chromium, WCAG 2.1 contrast of each text colour; see Frontend/scripts/ordi-contrast.mjs',
    quick: QUICK, style, worstColour: worst, flooded: byMode, realFrames: { frames, colours: real.rows(tokens) },
    layout: {
      views: layout.length,
      sidewaysScroll: layout.filter((v) => v.sidewaysScroll > 0),
      pageErrors: layout.filter((v) => v.pageErrors.length),
    },
  };
  if (OUT) fs.writeFileSync(path.resolve(FRONT, OUT), `${JSON.stringify(record, null, 2)}\n`);

  for (const [label, rows] of [...Object.entries(byMode), ['real frames', record.realFrames.colours]]) {
    process.stdout.write(`\n== ${label}\n`);
    for (const r of rows) {
      process.stdout.write(`${String(r.min).padStart(6)} (no halo ${String(r.minWithoutHalo).padStart(5)}) lines ${String(r.lines).padStart(5)} below ${r.below45}/${r.below45WithoutHalo}  ${r.tokens.join(' ') || r.colour}${r.exempt ? ' [disabled]' : ''}  @ ${r.worstAt}\n`);
    }
  }
  process.stdout.write(`\nlayout: ${record.layout.views} views, sideways scroll ${record.layout.sidewaysScroll.length}, page errors ${record.layout.pageErrors.length}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
