import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CAUSE_MESSAGES,
  FRIENDLY_MESSAGE,
  UserMessageError,
  errorFromResponse,
  friendlyMessage,
  withSilentRetry,
} from '@/lib/friendlyError';

const swotSrc = readFileSync(join(__dirname, '..', 'app', 'swot-workspace', 'page.tsx'), 'utf8');

describe('shared friendly error', () => {
  it('never exposes status codes, JSON or ids', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const msg = friendlyMessage(new Error('SWOT analysis failed: 422 {"critical_failures":["SW1"]} cid abc123'));
    expect(msg).toBe(FRIENDLY_MESSAGE);
    expect(msg).not.toMatch(/\d{3}|SW1|\{|correlation/i);
  });

  it('shows a typed cause with a next step and reference, and customer-written messages as is', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = new Response(JSON.stringify({ detail: { error: 'provider_timeout', correlation_id: 'abc123' } }), { status: 504 });
    expect(friendlyMessage(await errorFromResponse(res))).toBe(`${CAUSE_MESSAGES.provider_timeout} Reference: abc123`);
    expect(friendlyMessage(new UserMessageError('This account has already had a trial.'))).toBe(
      'This account has already had a trial.');
    const unknown = new Response(JSON.stringify({ detail: { error: 'toString' } }), { status: 500 });
    expect(friendlyMessage(await errorFromResponse(unknown))).toBe(FRIENDLY_MESSAGE);
  });

  it('marks 5xx and retryable 422 as retryable, 400 as not', async () => {
    const r = (status: number, body: any) => new Response(JSON.stringify(body), { status });
    expect((await errorFromResponse(r(502, { detail: 'x' }))).retryable).toBe(true);
    expect((await errorFromResponse(r(422, { detail: { retry: true } }))).retryable).toBe(true);
    expect((await errorFromResponse(r(400, { detail: 'bad' }))).retryable).toBe(false);
  });

  it('retries exactly once, silently', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fn = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('ok');
    await expect(withSilentRetry(fn, 1)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
    const bad = vi.fn().mockRejectedValue(new Error('boom'));
    await expect(withSilentRetry(bad, 1)).rejects.toThrow();
    expect(bad).toHaveBeenCalledTimes(2);
  });
});

describe('SWOT workspace page source', () => {
  it('has no screenshot option or demo fallback', () => {
    expect(swotSrc).not.toMatch(/screenshot/i);
    expect(swotSrc).not.toMatch(/LOCAL DEMO|Load demo|local-demo|EXAMPLE OUTPUT|0% accuracy/);
  });
  it('has no URL-only competitor input', () => {
    expect(swotSrc).not.toMatch(/Add competitor domain/);
    expect(swotSrc).toMatch(/Competitor \$\{i \+ 1\} name/);
    expect(swotSrc).toMatch(/Competitor \$\{i \+ 1\} URL/);
  });
  it('renders the shared friendly error with a silent retry', () => {
    expect(swotSrc).toMatch(/<FriendlyError/);
    expect(swotSrc).toMatch(/withSilentRetry/);
  });
});

import { friendlyDetail as _fd, FRIENDLY_MESSAGE as _FM } from "../lib/friendlyError";
describe("friendlyDetail", () => {
  it("keeps short plain sentences", () => expect(_fd("No Page is connected yet.", 400)).toBe("No Page is connected yet."));
  it("hides objects, JSON, status lines and traces", () => {
    expect(_fd({ error: "x" }, 500)).toBe(_FM);
    expect(_fd('{"error":"boom"}', 400)).toBe(_FM);
    expect(_fd("Request failed with status code 502", 502)).toBe(_FM);
    expect(_fd("Traceback (most recent call last)", 500)).toBe(_FM);
    expect(_fd("x".repeat(400), 400)).toBe(_FM);
  });
});

describe("input_too_long (server length cap)", () => {
  it("shows its own sentence and is never retried silently", async () => {
    const { errorFromResponse, friendlyMessage, CAUSE_MESSAGES, isTransient } = await import("@/lib/friendlyError");
    const res = new Response(JSON.stringify({ detail: { error: "input_too_long", message: "x", retry: false } }), { status: 422 });
    const err = await errorFromResponse(res, "analysis");
    expect(isTransient(err)).toBe(false);
    expect(friendlyMessage(err)).toContain(CAUSE_MESSAGES.input_too_long);
  });
});
