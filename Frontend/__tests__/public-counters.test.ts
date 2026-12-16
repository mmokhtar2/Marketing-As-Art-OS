// A counter must hold its real value in the HTML: crawlers, cached copies and no-JS visitors never run the count-up.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const PUBLIC = path.resolve(__dirname, '../public');
const COUNTER = /<b\b([^>]*\bdata-count="(\d+)"[^>]*)>([^<]*)</g;

describe('public page counters', () => {
  it('show their value without JavaScript', () => {
    let seen = 0;
    for (const name of fs.readdirSync(PUBLIC).filter((f) => f.endsWith('.html'))) {
      const html = fs.readFileSync(path.join(PUBLIC, name), 'utf8');
      for (const [, attrs, count, text] of html.matchAll(COUNTER)) {
        const suffix = /data-suf="([^"]*)"/.exec(attrs)?.[1] ?? '';
        expect(text, `${name} ${count}`).toBe(Number(count).toLocaleString('en-US') + suffix);
        seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
