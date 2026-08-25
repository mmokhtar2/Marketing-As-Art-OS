'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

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

        const { data, error } = await supabase
          .from('user_profiles')
          .select('brand_name, industry, monthly_budget, target_market')
          .eq('user_id', user.id)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!cancelled && !error && data) {
          setProfile({
            brand_name: data.brand_name || '',
            industry: data.industry || '',
            monthly_budget: data.monthly_budget != null ? String(data.monthly_budget) : '',
            target_market: data.target_market || '',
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
