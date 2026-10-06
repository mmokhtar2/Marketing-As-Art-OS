/**
 * T05: /settings/activity reads the account's own rows from GET /api/logs
 * (the backend filters on the caller's id). A failed read is "not available",
 * never an empty "nothing happened" list.
 */
import { describe, it, expect, vi } from 'vitest';
import { loadActivity, toActivityEntry } from '@/lib/activity';

describe('toActivityEntry', () => {
  it('maps a logs row to what the screen shows', () => {
    expect(
      toActivityEntry({ event_type: 'strategy', content: 'Strategy generated', status: 'SUCCESS', timestamp: '2026-10-05T09:00:00Z' }),
    ).toEqual({ action: 'Strategy generated', type: 'strategy', status: 'success', at: '2026-10-05T09:00:00Z' });
  });

  it('falls back to description, then the event type, and never invents a time', () => {
    expect(toActivityEntry({ event_type: 'chat', description: 'Chat message' })).toEqual({
      action: 'Chat message', type: 'chat', status: 'not available', at: null,
    });
    expect(toActivityEntry({ event_type: 'vision' }).action).toBe('vision');
  });
});

describe('loadActivity', () => {
  it('calls /api/logs and returns the rows', async () => {
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'SUCCESS', logs: [{ event_type: 'chat', content: 'hi', status: 'INFO', timestamp: 't' }] }),
    });
    const out = await loadActivity(fetcher, 'https://api.example');
    expect(fetcher).toHaveBeenCalledWith('https://api.example/api/logs?limit=50');
    expect(out).toEqual({ state: 'ok', entries: [{ action: 'hi', type: 'chat', status: 'info', at: 't' }] });
  });

  it('reports not available when the request fails, instead of an empty list', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    expect(await loadActivity(fetcher, '')).toEqual({ state: 'unavailable', entries: [] });
    const throwing = vi.fn().mockRejectedValue(new Error('network'));
    expect(await loadActivity(throwing, '')).toEqual({ state: 'unavailable', entries: [] });
  });
});
