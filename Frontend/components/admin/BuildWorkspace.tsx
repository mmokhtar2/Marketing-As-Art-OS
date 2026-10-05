'use client';

/**
 * "Build workspace" for one account (T04). Starts the five-step build on the
 * server and shows each step's result as it lands: done, failed with the
 * reason, or skipped with the reason (for example, a source that is not
 * connected). A failed step does not stop the others; the server runs them all.
 */
import React, { useEffect, useRef, useState } from 'react';
import { MaaButton } from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

export interface BuildStep {
  step: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
  detail: string;
  sources?: { provider: string; status: string; detail: string }[];
}
export interface BuildJob {
  job_id: string;
  status: 'queued' | 'running' | 'finished';
  steps: BuildStep[];
}

const TONE: Record<BuildStep['status'], string> = {
  pending: 'text-maa-45',
  running: 'text-maa-accent-label',
  done: 'text-maa-success',
  failed: 'text-maa-warning',
  skipped: 'text-maa-55',
};

export function BuildSteps({ steps }: { steps: BuildStep[] }) {
  return (
    <ol className="flex flex-col gap-1.5 text-[12px]">
      {steps.map((s) => (
        <li key={s.step} className="flex flex-col gap-0.5">
          <span>
            <span className={`font-mono text-[10px] uppercase tracking-[0.14em] ${TONE[s.status]}`}>{s.status}</span>{' '}
            <span className="text-maa-72">{s.label}</span>
            {s.detail ? <span className="text-maa-55"> — {s.detail}</span> : null}
          </span>
          {s.sources?.length ? (
            <ul className="ml-4 flex flex-col gap-0.5">
              {s.sources.map((src) => (
                <li key={src.provider} className="text-maa-55">
                  {src.provider}: <span className={TONE[(src.status as BuildStep['status']) ?? 'pending']}>{src.status}</span>
                  {src.detail ? ` — ${src.detail}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export default function BuildWorkspace({ userId }: { userId: string }) {
  const [job, setJob] = useState<BuildJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const poll = (id: string) => {
    timer.current = setTimeout(async () => {
      try {
        const res = await authedFetch(`${BACKEND}/api/admin/builds/${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (!res.ok) {
          setError('The build report is no longer available on the server (it may have restarted).');
          return;
        }
        const body = (await res.json()) as BuildJob;
        setJob(body);
        if (body.status !== 'finished') poll(id);
      } catch {
        setError('Could not reach the server for the build report.');
      }
    }, 3000);
  };

  const start = async () => {
    setError(null);
    try {
      const res = await authedFetch(`${BACKEND}/api/admin/accounts/${encodeURIComponent(userId)}/build`, { method: 'POST' });
      if (!res.ok) {
        setError(`The build could not be started (HTTP ${res.status}).`);
        return;
      }
      const body = (await res.json()) as BuildJob;
      setJob(body);
      poll(body.job_id);
    } catch {
      setError('Could not reach the server.');
    }
  };

  const running = job !== null && job.status !== 'finished';
  return (
    <div className="flex flex-col gap-2">
      <div>
        <MaaButton type="button" variant="ghost" size="sm" disabled={running} onClick={() => void start()}>
          {running ? 'Building…' : job ? 'Build again' : 'Build workspace'}
        </MaaButton>
      </div>
      {error ? <p role="alert" className="text-[12px] text-maa-warning">{error}</p> : null}
      {job ? <BuildSteps steps={job.steps} /> : null}
    </div>
  );
}
