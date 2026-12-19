import { afterEach, describe, expect, it, vi } from "vitest";
import { SLOW_MS } from "@/components/BackendWarmup";
import { fetchReadWithRetry, RETRY_DELAYS_MS } from "@/lib/api/authedFetch";

describe("cold start", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("shows the waking state after 5s", () => expect(SLOW_MS).toBe(5000));

  it("repeats a read until the backend answers", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError("failed to fetch"))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const result = fetchReadWithRetry("/x", {});
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0] + RETRY_DELAYS_MS[1]);
    expect((await result).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("never repeats a write", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    expect((await fetchReadWithRetry("/x", { method: "POST" })).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
