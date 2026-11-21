/**
 * Google Tag Manager (lib/analytics.ts): the container id is in the root layout's <head> exactly once, and it is
 * loaded only after analytics has been allowed. The old Google Analytics tag is gone from the layout and from the
 * static landing page, which carries the same loader verbatim.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ANALYTICS_LOADER, CONSENT_KEY, GTM_CONTAINER_ID, GTM_SRC, META_PIXEL_ID, META_PIXEL_SRC } from '@/lib/analytics';

vi.mock('@/components/brand/BrandContextProvider', () => ({
  BrandContextProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('@/components/CookieConsent', () => ({ default: () => null }));
vi.mock('@/app/fonts', () => ({}));

const ID = 'GTM-NGL2Q87S';
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

function runLoader(stored: string | null) {
  const appended: Array<{ async?: boolean; src?: string; text?: string }> = [];
  const win: Record<string, unknown> = {};
  const doc = {
    head: { appendChild: (el: object) => appended.push(el) },
    createElement: () => ({}),
  };
  const storage = { getItem: (key: string) => (key === CONSENT_KEY ? stored : null) };
  new Function('window', 'document', 'localStorage', ANALYTICS_LOADER)(win, doc, storage);
  return { appended, win: win as { maaLoadAnalytics?: () => void } };
}

describe('Google Tag Manager container', () => {
  it('is in the root layout <head> exactly once, and the old Google Analytics tag is gone', async () => {
    expect(GTM_CONTAINER_ID).toBe(ID);
    const { default: RootLayout } = await import('@/app/layout');
    const html = renderToStaticMarkup(React.createElement(RootLayout, null, React.createElement('main', null, 'page')));
    expect(count(html, ID)).toBe(1);
    const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
    expect(head).toContain(ID);
    expect(head.indexOf(ID)).toBeLessThan(head.indexOf('application/ld+json')); // first in <head>
    expect(html).not.toMatch(/gtag\/js|G-[A-Z0-9]{8,}|UA-\d{4,}|ga4-init/);
  });

  it('loads nothing until analytics is allowed, then the exact snippet, once', () => {
    const none = runLoader(null);
    expect(none.appended).toHaveLength(0); // no choice yet: nothing is requested from Google
    expect(runLoader('denied').appended).toHaveLength(0); // "Essential only"
    expect(typeof none.win.maaLoadAnalytics).toBe('function'); // the banner can load it on "Allow analytics"
    none.win.maaLoadAnalytics!();
    none.win.maaLoadAnalytics!();
    expect(none.appended).toHaveLength(3); // GTM loader + GTM inline + Meta Pixel inline, once, however many times called
    const [loader, inline, pixel] = none.appended;
    expect(loader).toMatchObject({ async: true, src: `https://www.googletagmanager.com/gtm.js?id=${ID}` });
    expect(loader.src).toBe(GTM_SRC);
    expect(inline.text).toContain('window.dataLayer = window.dataLayer || [];');
    expect(inline.text).toContain('function gtag(){dataLayer.push(arguments);}');
    expect(inline.text).toContain("gtag('js', new Date());");
    expect(inline.text).not.toContain('gtm.start'); // the snippet as specified; see the note in lib/analytics.ts
    expect(pixel.text).toContain(META_PIXEL_SRC);
    expect(pixel.text).toContain(`fbq('init', '${META_PIXEL_ID}')`);
    expect(pixel.text).toContain("fbq('track', 'PageView')");
    expect(runLoader('granted').appended).toHaveLength(3); // a visitor who already allowed it: loaded at page start
  });

  it('the static landing page carries the same loader verbatim, with the id once and no old tag', () => {
    const html = readFileSync(path.resolve(__dirname, '../public/landing.html'), 'utf8').replace(/\r\n/g, '\n'); // CRLF checkouts
    expect(count(html, ID)).toBe(1);
    expect(html).toContain(ANALYTICS_LOADER);
    expect(html).not.toMatch(/gtag\/js|G-[A-Z0-9]{8,}|UA-\d{4,}/);
    expect(html).toContain("window.maaLoadAnalytics()"); // the banner's "Allow analytics" loads it
  });
});
