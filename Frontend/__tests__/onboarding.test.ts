import { describe, it, expect } from 'vitest';
import {
  completedSteps,
  firstIncompleteStep,
  gateRedirect,
  resumePath,
} from '@/lib/onboarding';
import { afterOnboarding } from '@/lib/review';

const meta = (...steps: string[]) => ({ onboarding_steps: steps });

describe('resume at first incomplete step', () => {
  it('starts at Brand DNA when nothing is done', () => {
    expect(resumePath({})).toBe('/brand-dna');
    expect(resumePath(null)).toBe('/brand-dna');
  });
  it('never returns Brand DNA once it is complete', () => {
    expect(resumePath(meta('brand-dna'))).toBe('/audience');
  });
  it('progresses Audience -> SWOT -> Ecosystem', () => {
    expect(resumePath(meta('brand-dna', 'audience'))).toBe('/swot-workspace');
    expect(resumePath(meta('brand-dna', 'audience', 'swot-workspace'))).toBe('/ecosystem-connect');
  });
  it('skips a gap: first INCOMPLETE wins', () => {
    expect(resumePath(meta('audience'))).toBe('/brand-dna');
  });
  it('ignores unknown values and keeps progress when a step is revisited', () => {
    expect(completedSteps(meta('brand-dna', 'bogus', 'brand-dna'))).toEqual(['brand-dna']);
    expect(firstIncompleteStep(['brand-dna', 'audience', 'swot-workspace', 'ecosystem-connect'])).toBeNull();
  });
});

describe('middleware gate', () => {
  it('lets an onboarding account move Brand DNA -> Audience -> SWOT -> Ecosystem', () => {
    for (const p of ['/brand-dna', '/audience', '/swot-workspace', '/ecosystem-connect']) {
      expect(gateRedirect('onboarding', p)).toBeNull();
    }
  });
  it('keeps onboarding accounts out of the product', () => {
    expect(gateRedirect('onboarding', '/dashboard')).toBe('/pending-review');
  });
  it('sends pending_review everywhere to the waiting screen', () => {
    expect(gateRedirect('pending_review', '/audience')).toBe('/pending-review');
  });
  it('lets active and legacy (no status) accounts through', () => {
    expect(gateRedirect('active', '/dashboard')).toBeNull();
    expect(gateRedirect(undefined, '/dashboard')).toBeNull();
  });
});

describe('final transition', () => {
  it('goes to /pending-review after onboarding-complete', () => {
    expect(afterOnboarding('pending_review')).toBe('/pending-review');
    expect(afterOnboarding(null)).toBe('/pending-review');
  });
});
