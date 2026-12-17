"use client";

/**
 * BIAA AI OS — Entitlements context (Day 1, step 1.5 | WS1).
 * Server-layout pattern for a client app: tier + feature matrix fetched ONCE
 * per session at dashboard mount, shared via context, and mirrored into the
 * maa_tier cookie so middleware can route-gate without extra fetches.
 */
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { supabase } from "@/lib/supabase";
import {
  fetchMyEntitlements,
  MyEntitlements,
  TIER_COOKIE,
  Tier,
} from "@/lib/entitlements";

interface EntitlementsState {
  loading: boolean;
  tier: Tier | null;
  entitlements: MyEntitlements | null;
  /**
   * true only when entitlements were successfully fetched AND the feature
   * is enabled for the user's tier. SECURITY FIX (2026-08-17, launch
   * blocker per Mohamed): this previously defaulted to `true` ("fail-open
   * UX") whenever entitlements hadn't loaded yet or the fetch failed —
   * meaning any 404/500/timeout/malformed-response/unauthenticated state
   * granted access to gated features. Entitlement uncertainty must mean
   * DENY, not grant; the backend route itself is the real enforcement
   * point, but the UI must not lie in the meantime.
   */
  can: (featureKey: string) => boolean;
  refresh: () => Promise<void>;
}

const EntitlementsContext = createContext<EntitlementsState>({
  loading: true,
  tier: null,
  entitlements: null,
  can: () => false,
  refresh: async () => {},
});

export function useEntitlements(): EntitlementsState {
  return useContext(EntitlementsContext);
}

export default function EntitlementsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<{
    loading: boolean;
    entitlements: MyEntitlements | null;
  }>({ loading: true, entitlements: null });

  const load = async () => {
    try {
      const { data } = await supabase.auth.getUser();
      const userId = data?.user?.id;
      if (!userId) {
        setState({ loading: false, entitlements: null });
        return;
      }
      const ent = await fetchMyEntitlements(userId);
      if (ent?.tier) {
        // Mirror tier for middleware route gating (30 min, refreshed each mount)
        document.cookie = `${TIER_COOKIE}=${ent.tier}; path=/; max-age=1800; samesite=lax`;
      }
      setState({ loading: false, entitlements: ent });
    } catch {
      setState({ loading: false, entitlements: null });
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<EntitlementsState>(
    () => ({
      loading: state.loading,
      tier: (state.entitlements?.tier as Tier) ?? null,
      entitlements: state.entitlements,
      can: (featureKey: string) => {
        // Fail CLOSED: no entitlements loaded yet, or the fetch failed/
        // returned unauthenticated/malformed data → deny. Only an
        // explicit, successfully-fetched `enabled: true` grants access.
        if (state.loading) return false;
        if (!state.entitlements) return false;
        return Boolean(state.entitlements.features?.[featureKey]?.enabled);
      },
      refresh: load,
    }),
    [state]
  );

  return (
    <EntitlementsContext.Provider value={value}>
      {children}
    </EntitlementsContext.Provider>
  );
}
