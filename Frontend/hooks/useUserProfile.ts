'use client';
/**
 * useUserProfile — global hook that loads the current user's brand profile
 * from Supabase on mount. Provides brand_name, industry, plan_tier, etc.
 * so pages never need to ask for info already entered during signup.
 *
 * Tables checked (in order):
 *  1. user_profiles  — plan_tier, brand_name, industry, monthly_budget, social_media_links
 *  2. brand_profiles — full brand DNA data (fallback for brand_name/industry)
 */
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface UserProfile {
  user_id:            string;
  email:              string | null;
  brand_name:         string;
  industry:           string;
  plan_tier:          'free_trial' | 'creator' | 'growth' | 'pro' | null;
  monthly_budget:     string;
  target_market:      string;
  social_media_links: Record<string, string>;
  // Brand DNA extras
  product_service:    string;
  tone:               string;
  slogan:             string;
}

const EMPTY_PROFILE: UserProfile = {
  user_id:            '',
  email:              null,
  brand_name:         '',
  industry:           '',
  plan_tier:          null,
  monthly_budget:     '',
  target_market:      '',
  social_media_links: {},
  product_service:    '',
  tone:               '',
  slogan:             '',
};

export function useUserProfile() {
  const [profile, setProfile]   = useState<UserProfile>(EMPTY_PROFILE);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        setError(null);

        // 1. Get authenticated user
        const { data: { user }, error: authErr } = await supabase.auth.getUser();
        if (authErr || !user) {
          setLoading(false);
          return;
        }

        const uid = user.id;
        const result: UserProfile = { ...EMPTY_PROFILE, user_id: uid, email: user.email ?? null };

        // 2. Load user_profiles table
        const { data: up } = await supabase
          .from('user_profiles')
          .select('brand_name, industry, plan_tier, monthly_budget, target_market, social_media_links, slogan, tone, product_service')
          .eq('user_id', uid)
          .maybeSingle();

        if (up) {
          if (up.brand_name)         result.brand_name         = up.brand_name;
          if (up.industry)           result.industry           = up.industry;
          if (up.plan_tier)          result.plan_tier          = up.plan_tier;
          if (up.monthly_budget)     result.monthly_budget     = up.monthly_budget;
          if (up.target_market)      result.target_market      = up.target_market;
          if (up.social_media_links) result.social_media_links = up.social_media_links as Record<string, string>;
          if (up.slogan)             result.slogan             = up.slogan;
          if (up.tone)               result.tone               = up.tone;
          if (up.product_service)    result.product_service    = up.product_service;
        }

        // 3. Fallback to brand_profiles if user_profiles missing key fields
        if (!result.brand_name || !result.industry) {
          const { data: bp } = await supabase
            .from('brand_profiles')
            .select('brand_name, industry, tone, product_service, target_market')
            .eq('user_id', uid)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (bp) {
            if (!result.brand_name && bp.brand_name)         result.brand_name     = bp.brand_name;
            if (!result.industry   && bp.industry)           result.industry       = bp.industry;
            if (!result.tone       && bp.tone)               result.tone           = bp.tone;
            if (!result.product_service && bp.product_service) result.product_service = bp.product_service;
            if (!result.target_market   && bp.target_market)  result.target_market  = bp.target_market;
          }
        }

        if (!cancelled) setProfile(result);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Profile load failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, []);

  return { profile, loading, error };
}
