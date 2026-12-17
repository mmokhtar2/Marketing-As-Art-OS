/**
 * BIAA AI OS — Entitlements client (Day 1, step 1.5 | WS1).
 * Single source: backend /api/entitlements/me (config table in Supabase).
 * The backend's structured 402/403 is the enforcement authority; this layer
 * renders precise gated states and routes users to /upgrade.
 */
import { MAA_CONSTANTS } from "@/lib/supabase";
import { authedFetch } from "@/lib/api/authedFetch";

// Plans as the backend reports them (Backend/app/services/plans.py).
// `early_access` is the free, no-card, 3-day state every new account starts in.
export const TIER_ORDER = ["early_access", "growth", "pro", "enterprise"] as const;
export type Tier = (typeof TIER_ORDER)[number];

export const TIER_LABELS: Record<Tier, string> = {
  early_access: "Early Access",
  growth: "Growth",
  pro: "Pro",
  enterprise: "Enterprise",
};

/** Cookie the middleware reads (UX-layer gate; backend still 403s). */
export const TIER_COOKIE = "maa_tier";

export interface FeatureEntitlement {
  enabled: boolean;
  limit: number | null;
  mode: "standard" | "metered" | "unlimited" | "addon";
  /** Calls made in the current window (metered features only). */
  used?: number;
  /** Calls left in the current window; null when unlimited. */
  remaining?: number | null;
  window?: "early_access" | "day" | "month";
  required_plan?: Tier | null;
}

/** The account's access window. `active: false` means every generation is
 *  refused by the server until the user chooses a plan. */
export interface AccessWindow {
  plan: Tier;
  plan_label: string;
  active: boolean;
  reason: "early_access_expired" | "early_access_closed" | null;
  expires_at: string | null;
  seconds_left: number | null;
  is_admin: boolean;
}

export interface MyEntitlements {
  user_id: string;
  tier: Tier;
  features: Record<string, FeatureEntitlement>;
  atu: { used_this_month: number; limit: number | null };
  access?: AccessWindow;
  is_admin?: boolean;
}

/** Dashboard routes gated above a given feature (middleware + UI share this). */
export const ROUTE_FEATURE_MAP: Record<string, string> = {
  "/intelligence": "intelligence",
  "/market-opportunity": "market_opportunity",
  "/forecast": "forecast",
  "/automation": "automation",
  "/crm": "crm_sync",
  "/landing-pages": "landing_pages",
  "/evolution": "evolution",
  "/live-stream": "live_stream",
};

export function tierRank(tier: string): number {
  const i = TIER_ORDER.indexOf(tier as Tier);
  return i === -1 ? 0 : i;
}

export function tierAllows(userTier: string, requiredTier: string): boolean {
  return tierRank(userTier) >= tierRank(requiredTier);
}

/** Fetch caller's tier + feature matrix. Returns null on any failure — the
 *  caller (EntitlementsProvider) must treat null as fail-CLOSED, not
 *  fail-open (fixed 2026-08-17; see EntitlementsProvider.tsx). */
export async function fetchMyEntitlements(userId: string): Promise<MyEntitlements | null> {
  try {
    // AUTH FIX (2026-09-14). This used a bare fetch() with no Authorization
    // header. /api/entitlements/me requires a verified bearer token, so the
    // call returned 401 on EVERY page load, this function returned null, and
    // EntitlementsProvider — which fails CLOSED by design — denied every
    // gated feature for every user. The symptom was screens rendering empty
    // with no error: the data was never requested because the gate said no.
    // Observed live in the browser Network tab: "me?user_id=... 401 Missing
    // Authorization header".
    // No user_id in the URL: the server takes identity from the bearer token
    // only, and a personal id must not be placed in a query string.
    void userId;
    const res = await authedFetch(
      `${MAA_CONSTANTS.BACKEND_URL}/api/entitlements/me`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    return (await res.json()) as MyEntitlements;
  } catch {
    return null;
  }
}

/** Structured backend denial (Guide 13.2) → upgrade prompt payload. */
export type DenialCode =
  | "feature_not_in_plan"
  | "quota_exceeded"
  | "early_access_limit"
  | "early_access_expired"
  | "early_access_closed"
  | "atu_budget_exceeded"
  | "rate_limited"
  | "resource_limit"
  | "metering_unavailable"
  // T03: the account is still onboarding or waiting for the founder's approval.
  | "account_in_review";

export interface EntitlementDenial {
  error: DenialCode | "unauthenticated";
  feature?: string;
  feature_label?: string;
  message?: string;
  required_plan?: Tier | null;
  current_plan?: Tier;
  limit?: number;
  used?: number;
  retry_after?: number;
  upgrade_url?: string;
}

const DENIAL_CODES: ReadonlySet<string> = new Set<DenialCode>([
  "feature_not_in_plan", "quota_exceeded", "early_access_limit",
  "early_access_expired", "early_access_closed", "atu_budget_exceeded",
  "rate_limited", "resource_limit", "metering_unavailable", "account_in_review",
]);

export function parseEntitlementDenial(body: unknown): EntitlementDenial | null {
  const detail = (body as { detail?: unknown })?.detail ?? body;
  const d = detail as EntitlementDenial;
  if (d && typeof d === "object" && DENIAL_CODES.has(String(d.error))) return d;
  return null;
}

/** Window event raised by authedFetch when the server refuses a call for a
 *  plan reason. AccessBanner listens for it. */
export const ACCESS_DENIED_EVENT = "maa:access-denied";
