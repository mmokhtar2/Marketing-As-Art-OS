import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../next.config';

describe('public short routes', () => {
  it('send /pricing and /case-studies to real public pages', async () => {
    const redirects = await config.redirects!();
    const to = Object.fromEntries(redirects.map((r) => [r.source, r.destination]));
    expect(to['/pricing']).toBe('/#pricing');
    expect(existsSync(path.join(__dirname, '..', 'public', to['/case-studies']))).toBe(true);
  });
});
