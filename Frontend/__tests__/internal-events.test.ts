import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isCustomerEvent } from '@/lib/internalEvents';

describe('internal events', () => {
  it('are hidden from customers', () => {
    expect(isCustomerEvent({ event_type: 'security_tenant_bleed', status: 'BLOCKED' })).toBe(false);
    expect(isCustomerEvent({ event_type: 'crm', status: 'ERROR' })).toBe(true);
    expect(isCustomerEvent({ event_type: 'cron_ga4_sync', status: 'SUCCESS' })).toBe(false);
    expect(isCustomerEvent({ event_type: 'strategy', status: 'SUCCESS' })).toBe(true);
  });
  it('and the activity screens name no infrastructure vendor', () => {
    for (const page of ['live-stream', 'archive']) {
      const src = readFileSync(path.join(__dirname, '..', 'app', '(dashboard)', page, 'page.tsx'), 'utf8');
      expect(src).not.toMatch(/(caption|label|title): '[^']*Supabase/);
    }
  });
});
