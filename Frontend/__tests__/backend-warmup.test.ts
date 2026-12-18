import { describe, it, expect } from "vitest";
import { WARMUP_PATHS, SLOW_MS } from "@/components/BackendWarmup";

describe("backend warm-up", () => {
  it("only runs on the pre-sign-in pages and waits 5s before saying anything", () => {
    expect(WARMUP_PATHS).toEqual(["/", "/login"]);
    expect(SLOW_MS).toBe(5000);
  });
});
