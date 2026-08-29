/**
 * Tenant isolation — the boundary contract enforced on the client side.
 *
 * The live cross-tenant probe belongs in the audit pipeline's Phase 7, against
 * a real database with two seeded workspaces. What is asserted here is the part
 * that lives in this codebase: that request identity is never taken from
 * attacker-controlled input, and that every field forwarded to the backend from
 * a redirect is validated before it is trusted.
 */
import { describe, it, expect } from 'vitest';
import {
  parseCrmCallbackState,
  crmAuthCodeSchema,
  CRM_PLATFORMS,
  ZOHO_DATA_CENTERS,
} from '@/lib/validation/crm-callback';

const BRAND_A = 'aface88c-4c54-4908-981a-85e62118763c';

describe('CRM OAuth callback state', () => {
  it('accepts a well-formed state for a known platform', () => {
    const r = parseCrmCallbackState(`hubspot:${BRAND_A}`);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.platform).toBe('hubspot');
      expect(r.data.brand_id).toBe(BRAND_A);
      expect(r.data.data_center).toBe('com');
    }
  });

  it('carries the Zoho data centre through when supplied', () => {
    const r = parseCrmCallbackState(`zoho:${BRAND_A}:eu`);
    expect(r.success && r.data.data_center).toBe('eu');
  });

  it('rejects a platform that is not one of ours', () => {
    expect(parseCrmCallbackState(`attacker:${BRAND_A}`).success).toBe(false);
  });

  it('rejects a brand_id that is not a UUID', () => {
    expect(parseCrmCallbackState('hubspot:1 OR 1=1').success).toBe(false);
    expect(parseCrmCallbackState('hubspot:../../admin').success).toBe(false);
    expect(parseCrmCallbackState('hubspot:').success).toBe(false);
  });

  it('rejects a data centre outside the known set', () => {
    expect(parseCrmCallbackState(`zoho:${BRAND_A}:evil.example.com`).success).toBe(false);
  });

  it('rejects an empty or structurally wrong state', () => {
    expect(parseCrmCallbackState('').success).toBe(false);
    expect(parseCrmCallbackState('hubspot').success).toBe(false);
  });

  it('only ever admits the documented platforms and data centres', () => {
    expect([...CRM_PLATFORMS]).toEqual(['hubspot', 'zoho', 'salesforce']);
    expect(ZOHO_DATA_CENTERS).toContain('com');
  });
});

describe('CRM authorization code', () => {
  it('accepts an opaque provider code', () => {
    expect(crmAuthCodeSchema.safeParse('na1-9f3c-4b1e_AB.cd~ef/gh=').success).toBe(true);
  });

  it('rejects an empty code', () => {
    expect(crmAuthCodeSchema.safeParse('').success).toBe(false);
  });

  it('rejects a code carrying injection characters', () => {
    expect(crmAuthCodeSchema.safeParse('abc"><script>').success).toBe(false);
    expect(crmAuthCodeSchema.safeParse('abc def').success).toBe(false);
  });

  it('bounds the length so an oversized code cannot be relayed', () => {
    expect(crmAuthCodeSchema.safeParse('a'.repeat(2049)).success).toBe(false);
  });
});
