import { describe, expect, it } from 'vitest';
import { menuSections, NAV_HREFS, NAV_SOURCES, visibleSections } from '@/lib/navigation';

const hrefs = (connected: string[] | null, isAdmin = false) =>
  visibleSections(menuSections, connected, isAdmin).flatMap((s) => s.links.map((l) => l.href));

const AD_SCREENS = ['/kpi-matrix', '/forecast', '/what-changed'];

describe('navigation hides screens whose source is not connected (T04)', () => {
  it('omits the ad screens for an account with no ad platform connected', () => {
    const shown = hrefs(['hubspot']);
    for (const href of AD_SCREENS) expect(shown).not.toContain(href);
    // Screens that need no connection stay.
    expect(shown).toContain('/war-room');
    expect(shown).toContain('/settings');
  });

  it('shows them once an ad or analytics source is connected', () => {
    for (const source of ['meta', 'google', 'tiktok_ads']) {
      const shown = hrefs([source]);
      for (const href of AD_SCREENS) expect(shown).toContain(href);
    }
  });

  it('shows every entry when the connections cannot be read', () => {
    expect(hrefs(null)).toEqual(NAV_HREFS.filter((h) => h !== '/admin'));
  });

  it('admins see everything, and only admins see /admin', () => {
    expect(hrefs([], true)).toEqual(NAV_HREFS);
    expect(hrefs(['meta'])).not.toContain('/admin');
  });

  it('every rule names a screen that is in the navigation', () => {
    for (const href of Object.keys(NAV_SOURCES)) expect(NAV_HREFS).toContain(href);
  });
});
