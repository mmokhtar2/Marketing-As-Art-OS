/**
 * T07: the automation picker and the connect page's Post / Schedule buttons
 * are driven by lists the backend returns, so they only offer what runs.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describePostError, loadPublishablePlatforms } from '@/lib/publishing';
import { loadRuleTypes, pickableRuleTypes } from '@/lib/automationRuleTypes';
import PlatformActions from '@/components/connect/PlatformActions';

const PLATFORMS_RESPONSE = {
  platforms: {
    facebook: { label: 'Facebook', supported: true, connected: true },
    instagram: { label: 'Instagram', supported: true, connected: false },
    linkedin: { label: 'LinkedIn', supported: true, connected: true },
    twitter: { label: 'X', supported: true, connected: false },
    pinterest: { label: 'Pinterest', supported: true, connected: false },
    tiktok: { label: 'Tiktok', supported: false, connected: false, reason: 'video upload not built' },
    youtube: { label: 'Youtube', supported: false, connected: false, reason: 'video upload not built' },
  },
};

const ok = (body: unknown) => vi.fn().mockResolvedValue({ ok: true, json: async () => body });

describe('publishable platforms come from GET /api/posts/platforms', () => {
  it('keeps only the platforms the publisher supports', async () => {
    const fetcher = ok(PLATFORMS_RESPONSE);
    const set = await loadPublishablePlatforms(fetcher, 'https://api.example');
    expect(fetcher).toHaveBeenCalledWith('https://api.example/api/posts/platforms');
    expect([...set].sort()).toEqual(['facebook', 'instagram', 'linkedin', 'pinterest', 'twitter']);
    expect(set.has('tiktok')).toBe(false);
    expect(set.has('youtube')).toBe(false);
  });

  it('offers nothing when the list cannot be read', async () => {
    const failing = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    expect((await loadPublishablePlatforms(failing, '')).size).toBe(0);
    const throwing = vi.fn().mockRejectedValue(new Error('network'));
    expect((await loadPublishablePlatforms(throwing, '')).size).toBe(0);
  });
});

describe('connect page actions', () => {
  const noop = () => {};
  const render = (id: string, publishable: Set<string>) =>
    renderToStaticMarkup(
      React.createElement(PlatformActions, {
        platformId: id, platformName: id, publishable, onPost: noop, onSchedule: noop, onAnalyze: noop,
      }),
    );

  it('renders no Post or Schedule button for TikTok and YouTube', async () => {
    const publishable = await loadPublishablePlatforms(ok(PLATFORMS_RESPONSE), '');
    for (const id of ['tiktok', 'youtube']) {
      const html = render(id, publishable);
      expect(html).not.toMatch(/>\s*Post\s*</);
      expect(html).not.toContain('Schedule');
      expect(html).toContain('Analyze');
    }
  });

  it('renders Post and Schedule for a platform the publisher supports', async () => {
    const publishable = await loadPublishablePlatforms(ok(PLATFORMS_RESPONSE), '');
    const html = render('linkedin', publishable);
    expect(html).toContain('Post');
    expect(html).toContain('Schedule');
  });

  it('renders no Post button for an ad-account tile', async () => {
    const publishable = await loadPublishablePlatforms(ok(PLATFORMS_RESPONSE), '');
    expect(render('meta_ads', publishable)).not.toContain('Schedule');
  });
});

describe('post errors are shown as the backend states them', () => {
  it('uses the per-platform reason from the publisher', () => {
    expect(describePostError({ error: 'cannot_publish', platforms: { pinterest: 'Choose the Pinterest board to pin to.' } }))
      .toBe('Choose the Pinterest board to pin to.');
  });
  it('names platforms that are not connected', () => {
    expect(describePostError({ error: 'platform_not_connected', platforms: ['linkedin'] })).toContain('linkedin');
  });
  it('never returns an empty message', () => {
    expect(describePostError(undefined)).toBe('The post could not be saved.');
  });
});

describe('automation picker', () => {
  const CATALOGUE = {
    rule_types: [
      { type: 'budget_optimization', label: 'Budget optimisation', executable: true },
      { type: 'content_distribution', label: 'Content distribution', executable: true },
      { type: 'ab_testing', label: 'A/B testing', executable: false },
      { type: 'competitor_monitor', label: 'Competitor monitoring', executable: false },
      { type: 'sentiment_shield', label: 'Sentiment shield', executable: false },
      { type: 'funnel_healing', label: 'Funnel healing', executable: false },
    ],
  };

  it('offers only the rule types the backend says can run', async () => {
    const fetcher = ok(CATALOGUE);
    const types = await loadRuleTypes(fetcher, 'https://api.example');
    expect(fetcher).toHaveBeenCalledWith('https://api.example/api/automation/rule-types');
    expect(pickableRuleTypes(types).map((t) => t.type)).toEqual(['budget_optimization', 'content_distribution']);
  });

  it('a type gains an executor on the backend and appears with no frontend change', () => {
    const later = CATALOGUE.rule_types.map((t) => (t.type === 'competitor_monitor' ? { ...t, executable: true } : t));
    expect(pickableRuleTypes(later).map((t) => t.type)).toContain('competitor_monitor');
  });

  it('offers nothing when the list cannot be read', async () => {
    const failing = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    expect(pickableRuleTypes(await loadRuleTypes(failing, ''))).toEqual([]);
  });
});
