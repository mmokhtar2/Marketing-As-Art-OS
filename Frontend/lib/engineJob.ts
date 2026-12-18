import { authedFetch } from '@/lib/api/authedFetch';

/**
 * Long engine runs as server jobs. `engineFetch` behaves like fetch for the
 * caller, but the run has its own id: it is kept in sessionStorage until it
 * ends, so after a reload the page re-attaches to it instead of starting (and
 * charging) a second one.
 */
const ENGINES: Record<string, string> = {
  '/api/strategy/generate': 'strategy',
  '/api/campaigns/create': 'campaigns',
  '/api/intelligence/analyze': 'intelligence',
};

export const POLL_MS = 2000;
const GIVE_UP_MS = 110_000;

interface Pending { key: string; payload: unknown; base: string }
interface Job { job_id: string; status: 'RUNNING' | 'DONE' | 'FAILED'; http_status?: number; result?: unknown }

const slot = (engine: string) => `maa_job_${engine}`;

function readPending(engine: string): Pending | null {
  try { return JSON.parse(sessionStorage.getItem(slot(engine)) ?? 'null') as Pending | null; } catch { return null; }
}

const pause = (ms: number, signal?: AbortSignal | null) => new Promise<void>((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); };
  if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  signal?.addEventListener('abort', stop, { once: true });
});

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body ?? {}), { status, headers: { 'Content-Type': 'application/json' } });

async function run(engine: string, pending: Pending, init: RequestInit): Promise<Response> {
  const signal = init.signal;
  const started = await authedFetch(`${pending.base}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ engine, payload: pending.payload, key: pending.key }),
    signal,
  });
  if (!started.ok) return started;
  let job = (await started.json()) as Job;
  const deadline = Date.now() + GIVE_UP_MS;
  while (job.status === 'RUNNING' && Date.now() < deadline) {
    try {
      await pause(POLL_MS, signal);
    } catch (err) {
      // The user pressed Cancel: stop the server run too, so it is not charged.
      sessionStorage.removeItem(slot(engine));
      void authedFetch(`${pending.base}/api/jobs/${job.job_id}`, { method: 'DELETE', keepalive: true }).catch(() => {});
      throw err;
    }
    const res = await authedFetch(`${pending.base}/api/jobs/${job.job_id}`, { signal });
    if (res.ok) job = (await res.json()) as Job;
    else if (res.status === 404) return res;
  }
  if (job.status === 'RUNNING') {
    return answer(504, { detail: { message: 'The run is taking too long. Press Retry to check on it.', retry: true } });
  }
  sessionStorage.removeItem(slot(engine));
  return answer(job.http_status ?? 200, job.result);
}

export async function engineFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const at = url.indexOf('/api/');
  const engine = ENGINES[url.slice(at)];
  if (!engine) return fetch(url, init);
  const payload = JSON.parse(String(init.body ?? '{}'));
  const previous = readPending(engine);
  const same = previous && JSON.stringify(previous.payload) === JSON.stringify(payload);
  const pending: Pending = { key: same ? previous.key : crypto.randomUUID(), payload, base: url.slice(0, at) };
  sessionStorage.setItem(slot(engine), JSON.stringify(pending));
  return run(engine, pending, init);
}

/** After a reload: the result of the run that was still going, or null when there is none. */
export function resumeEngineRun(engine: string, signal?: AbortSignal): Promise<Response> | null {
  const pending = readPending(engine);
  return pending ? run(engine, pending, { signal }) : null;
}
