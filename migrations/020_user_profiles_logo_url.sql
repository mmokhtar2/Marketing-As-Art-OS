-- 020_user_profiles_logo_url.sql
-- /api/brand/upload-logo writes user_profiles.logo_url, but the column did not
-- exist (PostgREST PGRST204), so every logo upload returned 502.
-- Idempotent: safe to run more than once.
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS logo_url text;
NOTIFY pgrst, 'reload schema';
