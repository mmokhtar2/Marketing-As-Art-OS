"use client";

/**
 * AccessBanner — tells the user where they stand with their plan.
 *
 * Two inputs, both from the server:
 *   1. the access window in GET /api/entitlements/me (early access countdown,
 *      or "ended"), read through EntitlementsProvider;
 *   2. refusals raised by authedFetch when a call is stopped for a plan reason
 *      (limit reached, not in plan, rate limit).
 *
 * Before this existed a refused call just failed inside whichever screen made
 * it, each in its own way, and the user was never told why.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useEntitlements } from "@/components/entitlements/EntitlementsProvider";
import { ACCESS_DENIED_EVENT, type EntitlementDenial } from "@/lib/entitlements";

function timeLeft(seconds: number): string {
  if (seconds <= 0) return "less than a minute";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (days >= 1) return `${days} day${days === 1 ? "" : "s"}${hours ? ` ${hours}h` : ""}`;
  if (hours >= 1) return `${hours} hour${hours === 1 ? "" : "s"}`;
  return `${Math.max(Math.floor(seconds / 60), 1)} min`;
}

export default function AccessBanner() {
  const { entitlements, refresh } = useEntitlements();
  const [denial, setDenial] = useState<EntitlementDenial | null>(null);

  useEffect(() => {
    const onDenied = (e: Event) => {
      const detail = (e as CustomEvent<EntitlementDenial>).detail;
      if (!detail?.error) return;
      setDenial(detail);
      // Usage changed on the server; bring the counters up to date.
      void refresh();
    };
    window.addEventListener(ACCESS_DENIED_EVENT, onDenied);
    return () => window.removeEventListener(ACCESS_DENIED_EVENT, onDenied);
  }, [refresh]);

  const access = entitlements?.access;
  const ended = access && !access.active;

  let tone: "info" | "warn" = "info";
  let text: string | null = null;
  let cta = "View plans";

  if (denial) {
    tone = "warn";
    text = denial.message ?? "This action is not available on your plan.";
    // Rate limits and review mode (T03) are not fixed by changing plan.
    if (denial.error === "rate_limited" || denial.error === "account_in_review") cta = "";
    else if (denial.required_plan) cta = `Upgrade to ${denial.required_plan === "pro" ? "Pro" : denial.required_plan === "enterprise" ? "Enterprise" : "Growth"}`;
  } else if (ended) {
    tone = "warn";
    text =
      access.reason === "early_access_closed"
        ? "Early access is closed. Choose a plan to continue."
        : "Your 3-day early access has ended. Choose a plan to keep generating.";
    cta = "Choose a plan";
  } else if (access?.plan === "early_access" && access.seconds_left !== null) {
    text = `Early access: ${timeLeft(access.seconds_left)} left · one generation per output type.`;
  }

  if (!text) return null;

  return (
    <div
      role={tone === "warn" ? "alert" : "status"}
      className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-2.5 text-[12px] ${
        tone === "warn"
          ? "border-[rgba(232,176,75,0.45)] bg-[rgba(232,176,75,0.10)] text-white"
          : "border-white/10 bg-white/[0.03] text-white/70"
      }`}
    >
      <span>{text}</span>
      <span className="flex items-center gap-3">
        {cta ? (
          <Link
            href="/upgrade"
            className="rounded-md border border-[rgba(232,176,75,0.6)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#E8B04B] hover:bg-[rgba(232,176,75,0.12)]"
          >
            {cta}
          </Link>
        ) : null}
        {denial ? (
          <button
            type="button"
            onClick={() => setDenial(null)}
            aria-label="Dismiss"
            className="font-mono text-[11px] text-white/50 hover:text-white"
          >
            ✕
          </button>
        ) : null}
      </span>
    </div>
  );
}
