import { beforeEach, describe, expect, it, vi } from 'vitest';

const authedFetch = vi.fn();
vi.mock('@/lib/api/authedFetch', () => ({ authedFetch: (...a: unknown[]) => authedFetch(...a) }));

import { engineFetch, resumeEngineRun } from '@/lib/engineJob';

const store = new Map<string, string>();
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const call = () => engineFetch('https://b.test/api/strategy/generate', { method: 'POST', body: '{"a":1}' });
const keyOf = (i: number) => JSON.parse(authedFetch.mock.calls[i][1].body).key;

describe('engine jobs', () => {
  beforeEach(() => {
    authedFetch.mockReset();
    store.clear();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
  });

  it('returns the job result and forgets the run once it has ended', async () => {
    authedFetch.mockResolvedValueOnce(json({ job_id: 'j', status: 'DONE', http_status: 200, result: { ok: 1 } }));
    const res = await call();
    expect(await res.json()).toEqual({ ok: 1 });
    expect(resumeEngineRun('strategy')).toBeNull();
  });

  it('re-attaches with the same key while a run is unfinished', async () => {
    authedFetch.mockRejectedValueOnce(new Error('page closed'));
    await expect(call()).rejects.toThrow('page closed');
    authedFetch.mockResolvedValueOnce(json({ job_id: 'j', status: 'DONE', http_status: 200, result: {} }));
    await resumeEngineRun('strategy');
    expect(keyOf(1)).toBe(keyOf(0));
  });
});
