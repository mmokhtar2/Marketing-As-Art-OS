/**
 * Auth & session derivation.
 *
 * The identity a request carries must come from the server-verified session and
 * nothing else. A caller-supplied user_id or brand_id is an assertion, not a
 * credential — the whole IDOR class in the last audit came from treating one as
 * the other.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getSession = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: () => getSession() } },
}));

const { getAuthHeaders, authedFetch } = await import('@/lib/api/authedFetch');

const withSession = (token: string) =>
  getSession.mockResolvedValue({ data: { session: { access_token: token } } });
const withoutSession = () => getSession.mockResolvedValue({ data: { session: null } });

beforeEach(() => {
  getSession.mockReset();
  vi.unstubAllGlobals();
});

describe('getAuthHeaders', () => {
  it('derives the bearer token from the verified session', async () => {
    withSession('tok-abc');
    await expect(getAuthHeaders()).resolves.toEqual({ Authorization: 'Bearer tok-abc' });
  });

  it('sends no Authorization header when there is no session', async () => {
    withoutSession();
    await expect(getAuthHeaders()).resolves.toEqual({});
  });

  it('degrades to no header rather than throwing when the auth client fails', async () => {
    getSession.mockRejectedValue(new Error('network down'));
    await expect(getAuthHeaders()).resolves.toEqual({});
  });

  it('never emits an empty or malformed bearer value', async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: '' } } });
    await expect(getAuthHeaders()).resolves.toEqual({});
  });
});

describe('authedFetch', () => {
  const capture = () => {
    const spy = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', spy);
    return spy;
  };

  it('attaches the session token to every outgoing call', async () => {
    withSession('tok-xyz');
    const spy = capture();
    await authedFetch('/api/analytics/kpis');
    expect(spy.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer tok-xyz' });
  });

  it('preserves caller headers alongside the token', async () => {
    withSession('tok-xyz');
    const spy = capture();
    await authedFetch('/api/zone/crm/leads', { headers: { 'Content-Type': 'application/json' } });
    expect(spy.mock.calls[0][1].headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer tok-xyz',
    });
  });

  it('lets the session token win over a caller-supplied Authorization header', async () => {
    withSession('tok-real');
    const spy = capture();
    await authedFetch('/api/zone/crm/leads', { headers: { Authorization: 'Bearer tok-forged' } });
    expect(spy.mock.calls[0][1].headers.Authorization).toBe('Bearer tok-real');
  });

  it('sends the request unauthenticated rather than inventing a token', async () => {
    withoutSession();
    const spy = capture();
    await authedFetch('/api/analytics/kpis');
    expect(spy.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });
});
