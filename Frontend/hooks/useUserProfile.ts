'use client';

import { useEffect, useState } from 'react';
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';

export interface UserProfile {
  brand_name: string;
  industry: string;
  monthly_budget: string;
  target_market: string;
}

const EMPTY_PROFILE: UserProfile = {
  brand_name: '',
  industry: '',
  monthly_budget: '',
  target_market: '',
};

/**
 * Loads the current authenticated user's saved brand profile.
 *
 * SCHEMA FIX (pre-launch): this read `businesses`, which nothing in the
 * application ever writes — so it returned nothing for every user and every
 * consuming screen silently fell back to an empty profile. The onboarding
 * flow in app/brand-dna/page.tsx upserts to `user_profiles` (its own comment
 * calls that "primary source for useUserProfile hook"); the hook and the write
 * path simply disagreed about which table was authoritative.
 *
 * Round 2 (D2 remediation): `monthly_budget` used to come ONLY from that
 * legacy `user_profiles` table — written by the old brand-dna onboarding
 * flow, never by the new guided interview. Because strategy-engine/page.tsx
 * pre-fills and then LOCKS its budget field whenever `profile.monthly_budget`
 * is truthy, a user who stated a budget in the new interview but had any
 * (possibly stale/unrelated) legacy row had that old number used instead,
 * with the interview answer unreachable. `monthly_budget` now prefers the
 * interview-backed value from `/api/brand/profile` (same source
 * app/engines/plan_ledger.py:resolve_budget_source now prefers on the
 * backend) and falls back to the legacy table only when the interview has
 * no stated budget — so this hook and the Strategy Engine's own precedence
 * agree on which source wins.
 *
 * Returns an empty profile (never fabricated values) for anonymous users or
 * when no row exists yet.
 */
export function useUserProfile() {
  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          if (!cancelled) setLoading(false);
          return;
        }

        const legacyPromise = supabase
          .from('user_profiles')
          .select('brand_name, industry, monthly_budget, target_market')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        // Interview-backed Brand Profile (Round 2 D2 fix) — read-only,
        // best-effort: a failure here (network, auth, backend down) must
        // never block the legacy-table result, it just means this call
        // falls back to the legacy value below like before this fix.
        const interviewBudgetPromise = (async (): Promise<string> => {
          try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            if (!token) return '';
            const res = await fetch(`${MAA_CONSTANTS.BACKEND_URL}/api/brand/profile`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok) return '';
            const json = await res.json();
            const ib = json?.interview_budget;
            return ib != null && String(ib).trim() !== '' ? String(ib) : '';
          } catch {
            return '';
          }
        })();

        const [{ data, error }, interviewBudget] = await Promise.all([
          legacyPromise,
          interviewBudgetPromise,
        ]);

        if (!cancelled) {
          const legacyBudget = (!error && data?.monthly_budget != null) ? String(data.monthly_budget) : '';
          setProfile({
            brand_name: (!error && data?.brand_name) || '',
            industry: (!error && data?.industry) || '',
            // Interview-derived value wins when present — see docstring above.
            monthly_budget: interviewBudget || legacyBudget,
            target_market: (!error && data?.target_market) || '',
          });
        }
      } catch {
        /* stay with empty profile */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { profile, loading };
}

export default useUserProfile;
