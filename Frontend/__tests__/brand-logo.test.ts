import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

const LOGO_PAGES = [
  'app/layout.tsx',
  'app/about/page.tsx',
  'app/login/page.tsx',
  'app/marketing/page.tsx',
  'app/plan-selection/page.tsx',
  'app/pending-review/page.tsx',
];

describe('brand logo', () => {
  it.each(LOGO_PAGES)('%s does not point at storage objects that do not exist', (page) => {
    const src = read(page);
    expect(src).not.toMatch(/logo88\.jpg|logo-mark\.jpg/);
    expect(src).toContain('BRAND_LOGO_URL');
  });

  it('allows next/image to load the logo from Supabase storage', () => {
    expect(nextConfig.images?.remotePatterns).toContainEqual({
      protocol: 'https',
      hostname: 'ftqbsvzwcwnvonyobgmn.supabase.co',
      pathname: '/storage/v1/object/public/maa-images/**',
    });
  });

  it('shows the uploaded logo on the Brand DNA page', () => {
    expect(read('app/brand-dna/page.tsx')).toMatch(/<img[^>]*src=\{logoUrl\}/);
  });

  it('loads the saved logo on the Brand DNA settings page', () => {
    expect(read('app/(dashboard)/settings/brand-dna/page.tsx')).toContain(".select('logo_url')");
  });
});
