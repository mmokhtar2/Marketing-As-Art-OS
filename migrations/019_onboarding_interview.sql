-- 019_onboarding_interview.sql
-- Guided profile interview answers. One row per user and question.
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.onboarding_answers (
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  key         TEXT        NOT NULL,
  value       JSONB,
  skipped     BOOLEAN     NOT NULL DEFAULT FALSE,
  -- "stated": the user typed or chose it. "connected": read from a connected account.
  source      TEXT        NOT NULL DEFAULT 'stated' CHECK (source IN ('stated', 'connected')),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, key)
);

ALTER TABLE public.onboarding_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "onboarding_answers_owner" ON public.onboarding_answers;
CREATE POLICY "onboarding_answers_owner" ON public.onboarding_answers
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.touch_onboarding_answers()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_onboarding_answers ON public.onboarding_answers;
CREATE TRIGGER trg_touch_onboarding_answers
  BEFORE UPDATE ON public.onboarding_answers
  FOR EACH ROW EXECUTE FUNCTION public.touch_onboarding_answers();
