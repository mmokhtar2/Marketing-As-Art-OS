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
 * Loads the current authenticated user's saved brand profile from the
 * `businesses` table (the same table Backend/main.py's brand endpoints
 * read/write) so pages like strategy-engine and intelligence can
 * pre-fill known fields instead of asking again. Returns an empty profile
 * (never fabricated values) for anonymous/unauthenticated users or if no
 * row exists yet.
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
          .from('businesses')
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
