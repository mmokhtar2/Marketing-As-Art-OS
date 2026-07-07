/**
 * MAA OS — Next.js middleware tier gate (Day 1, step 1.5 | WS1).
 * Reads the maa_tier cookie (set by EntitlementsProvider after login) and
 * redirects users below a route's required tier to /upgrade?feature=…
 *
 * NOTE: UX-layer gate only — the FastAPI entitlements dependency returns
 * structured 402/403 server-side, which is the enforcement authority.
 * No cookie → pass through (fresh logins settle client-side; data stays
 * protected by the backend).
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ROUTE_FEATURE_MAP, TIER_COOKIE, tierRank } from "@/lib/entitlements";

/** Minimum tier per gated feature — mirrors entitlements config defaults.
 *  (Config SSOT lives in Supabase; middleware uses this static mirror to stay
 *  edge-fast. /api/entitlements/me remains the runtime truth for UI states.) */
const FEATURE_MIN_TIER: Record<string, string> = {
  intelligence: "creator",
  market_opportunity: "growth",
  forecast: "growth",
  automation: "growth",
  crm_sync: "growth",
  landing_pages: "creator",
  evolution: "creator",
  live_stream: "creator",
};

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const routeKey = Object.keys(ROUTE_FEATURE_MAP).find(
    (r) => pathname === r || pathname.startsWith(`${r}/`)
  );
  if (!routeKey) return NextResponse.next();

  const tier = request.cookies.get(TIER_COOKIE)?.value;
  if (!tier) return NextResponse.next(); // no signal — client + backend gates decide

  const feature = ROUTE_FEATURE_MAP[routeKey];
  const minTier = FEATURE_MIN_TIER[feature];
  if (!minTier || tierRank(tier) >= tierRank(minTier)) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/upgrade";
  url.searchParams.set("feature", feature);
  url.searchParams.set("required_tier", minTier);
  url.searchParams.set("from", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/intelligence/:path*",
    "/market-opportunity/:path*",
    "/forecast/:path*",
    "/automation/:path*",
    "/crm/:path*",
    "/landing-pages/:path*",
    "/evolution/:path*",
    "/live-stream/:path*",
  ],
};
