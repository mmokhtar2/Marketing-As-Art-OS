// Every onboarding stage must stay reachable from the sidebar, and so must logging out.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ONBOARDING_STEPS, stepPath } from '@/lib/onboarding';

const sidebar = fs.readFileSync(path.resolve(__dirname, '../components/Sidebar.tsx'), 'utf8');

describe('sidebar', () => {
  it.each(ONBOARDING_STEPS)('links to the %s stage', (step) => {
    expect(sidebar).toContain(`href: "${stepPath(step)}"`);
  });

  it('offers logging out', () => {
    expect(sidebar).toContain('auth.signOut()');
    expect(sidebar).toContain('Log out');
  });
});
