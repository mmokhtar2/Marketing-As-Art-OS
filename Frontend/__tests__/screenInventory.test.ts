/**
 * T05: every Roadmap entry in docs/screen-inventory.md is either kept out of
 * the navigation or carries the shared Roadmap label on its screen.
 *
 * The inventory is the single list. A Roadmap row whose section is
 * "Whole screen" must be absent from the sidebar or render
 * <RoadmapLabel feature="Whole screen" />. A Roadmap row for a section must
 * render <RoadmapLabel feature="<section>" /> on that screen (in the page file
 * or in a component the page imports from @/components).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NAV_HREFS } from '@/lib/navigation';
import { RoadmapLabel } from '@/components/maa';

const FRONTEND = path.resolve(__dirname, '..');
const INVENTORY = path.resolve(FRONTEND, '../docs/screen-inventory.md');

type Row = { route: string; section: string; source: string; state: string };

function readInventory(): Row[] {
  return fs
    .readFileSync(INVENTORY, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.startsWith('| /'))
    .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
    .map(([route, section, source, state]) => ({ route, section, source, state }));
}

/** route -> page.tsx, with route groups like (dashboard) removed. */
function pageIndex(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'page.tsx') {
        const rel = path.relative(path.join(FRONTEND, 'app'), dir).split(path.sep);
        const route = '/' + rel.filter((s) => s && !(s.startsWith('(') && s.endsWith(')'))).join('/');
        out.set(route, p);
      }
    }
  };
  walk(path.join(FRONTEND, 'app'));
  return out;
}

/** The page source plus every @/components module it imports directly. */
function screenSource(file: string): string {
  const src = fs.readFileSync(file, 'utf8');
  const parts = [src];
  for (const m of src.matchAll(/from ['"]@\/components\/([^'"]+)['"]/g)) {
    for (const ext of ['.tsx', '.ts', '/index.ts']) {
      const f = path.join(FRONTEND, 'components', m[1] + ext);
      if (fs.existsSync(f)) {
        parts.push(fs.readFileSync(f, 'utf8'));
        break;
      }
    }
  }
  return parts.join('\n');
}

const rows = readInventory();
const roadmap = rows.filter((r) => r.state === 'Roadmap');
const pages = pageIndex();

describe('screen inventory', () => {
  it('lists Roadmap entries (the known cases are present)', () => {
    const sections = roadmap.map((r) => `${r.route} ${r.section}`);
    expect(roadmap.length).toBeGreaterThan(0);
    expect(sections).toContain('/settings/automation Whole screen');
    expect(sections).toContain('/the-war-room Anomaly detection');
    expect(sections).toContain('/campaigns A/B testing results');
  });

  it('lists the activity log as Live now that it reads /api/logs', () => {
    const activity = rows.find((r) => r.route === '/settings/activity' && r.section === 'Whole screen');
    expect(activity?.state).toBe('Live');
  });

  it.each(roadmap.map((r) => [r.route, r.section] as const))(
    '%s — %s is out of the navigation or labelled Roadmap',
    (route, section) => {
      const file = pages.get(route);
      expect(file, `no page.tsx for ${route}`).toBeTruthy();
      const labelled = screenSource(file!).includes(`<RoadmapLabel feature="${section}"`);
      if (section === 'Whole screen') {
        expect(!NAV_HREFS.includes(route) || labelled).toBe(true);
      } else {
        expect(labelled).toBe(true);
      }
    },
  );
});

describe('RoadmapLabel', () => {
  it('says Roadmap and names the feature', () => {
    const html = renderToStaticMarkup(React.createElement(RoadmapLabel, { feature: 'Anomaly detection' }));
    expect(html).toContain('Roadmap');
    expect(html).toContain('Anomaly detection');
  });
});
