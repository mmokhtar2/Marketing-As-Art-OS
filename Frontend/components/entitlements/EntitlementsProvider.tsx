"use client";

/**
 * MAA OS — Entitlements context (Day 1, step 1.5 | WS1).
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
  /** true when the feature is enabled for the user's tier (fail-open UX). */
  can: (featureKey: string) => boolean;
  refresh: () => Promise<void>;
}

const EntitlementsContext = createContext<EntitlementsState>({
  loading: true,
  tier: null,
  entitlements: null,
  can: () => true,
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
        if (!state.entitlements) return true; // fail-open UX; backend enforces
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
