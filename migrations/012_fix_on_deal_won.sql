-- 012_fix_on_deal_won.sql
-- Marketing As Art — 2026-09-16
--
-- WHY — THIS IS A LIVE, USER-FACING BREAKAGE
-- ------------------------------------------
-- The trigger on_deal_won() fires when a deal moves to stage 'won'. It does:
--
--     INSERT INTO strategy_outcomes
--       (campaign_id, outcome_type, outcome_value, reward_signal, metadata)
--
-- `strategy_outcomes` has NONE of campaign_id, outcome_value, reward_signal or
-- metadata. Its actual columns are brand_id, user_id, strategy_id,
-- strategy_title, avg_content_score, total_campaigns, total_revenue_lift,
-- avg_engagement, outcome_type — a STRATEGY-LEVEL AGGREGATE, not a per-deal
-- event log. The trigger was written against a table that was never created.
--
-- Consequence, confirmed in production on 2026-09-16:
--
--     ERROR: 42703: column "campaign_id" of relation "strategy_outcomes"
--            does not exist
--     CONTEXT: PL/pgSQL function on_deal_won() line 14
--
-- A trigger error aborts the statement that fired it. So MARKING ANY DEAL AS
-- WON FAILS — the single most important action in the CRM. Not an edge case:
-- every close, for every tenant, every time. It also means the RLHF reward
-- loop has never once received a deal_won signal, because the write that
-- would have carried it could never succeed.
--
-- WHAT THIS MIGRATION DOES
-- ------------------------
-- 1. Creates `deal_outcomes`, the per-deal event table the trigger always
--    assumed. Forcing a per-deal event into the strategy aggregate table
--    would corrupt the meaning of that table's rows, so it gets its own.
--
-- 2. Rewrites on_deal_won() so the ANALYTICS SIDE-EFFECTS CAN NEVER BLOCK THE
--    BUSINESS ACTION. Attribution and reward-signal bookkeeping are useful;
--    they are not worth refusing to let a salesperson close a deal. Each is
--    wrapped so a failure logs a WARNING and the deal still saves. That is
--    the design fault underneath the bug: a reporting write was made a hard
--    dependency of a core write.
--
-- The stamping of won_at/closed_at happens FIRST and outside every guarded
-- block, because that is part of the business action rather than analytics.
--
-- SAFETY
-- ------
-- Adds one table, replaces one function in place. The trigger binding itself
-- is untouched. Existing rows are not read or modified. Re-runnable.

CREATE TABLE IF NOT EXISTS public.deal_outcomes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id       uuid,
  campaign_id   uuid,
  brand_id      uuid,
  outcome_type  text NOT NULL,
  outcome_value numeric,
  reward_signal numeric,
  metadata      jsonb DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS deal_outcomes_campaign_idx ON public.deal_outcomes (campaign_id);
CREATE INDEX IF NOT EXISTS deal_outcomes_brand_idx    ON public.deal_outcomes (brand_id, created_at);

ALTER TABLE public.deal_outcomes ENABLE ROW LEVEL SECURITY;

-- NOTE: CREATE POLICY IF NOT EXISTS is NOT valid PostgreSQL — it silently
-- broke three earlier migration files in this project. Drop then create.
DROP POLICY IF EXISTS deal_outcomes_brand_owner ON public.deal_outcomes;
CREATE POLICY deal_outcomes_brand_owner ON public.deal_outcomes
  FOR ALL USING (
    brand_id IN (SELECT b.id FROM public.brands b WHERE b.user_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.on_deal_won()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.stage = 'won' AND (OLD.stage IS DISTINCT FROM 'won') THEN

    -- ── Business action. Unguarded on purpose: if this cannot be recorded,
    --    the close genuinely did not happen and the error should surface.
    NEW.won_at    = NOW();
    NEW.closed_at = NOW();

    -- ── Analytics side-effects. Each guarded independently so one failing
    --    table cannot take down a deal close, and cannot take down the other
    --    two either.
    BEGIN
      UPDATE campaigns
         SET attributed_revenue_aed = COALESCE(attributed_revenue_aed, 0) + COALESCE(NEW.value_aed, 0),
             attributed_deals       = COALESCE(attributed_deals, 0) + 1
       WHERE id = NEW.source_campaign_id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'on_deal_won: campaign attribution failed for deal % (%): %',
        NEW.id, SQLSTATE, SQLERRM;
    END;

    BEGIN
      UPDATE content_performance
         SET revenue_from_content = COALESCE(revenue_from_content, 0) + COALESCE(NEW.value_aed, 0)
       WHERE id = NEW.source_content_id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'on_deal_won: content attribution failed for deal % (%): %',
        NEW.id, SQLSTATE, SQLERRM;
    END;

    BEGIN
      INSERT INTO public.deal_outcomes
        (deal_id, campaign_id, brand_id, outcome_type, outcome_value, reward_signal, metadata)
      VALUES (
        NEW.id,
        NEW.source_campaign_id,
        NEW.brand_id,
        'deal_won',
        NEW.value_aed,
        1.0,
        jsonb_build_object(
          'deal_id',   NEW.id,
          'platform',  NEW.source_platform,
          'stage_from', OLD.stage
        )
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'on_deal_won: reward signal write failed for deal % (%): %',
        NEW.id, SQLSTATE, SQLERRM;
    END;

  END IF;
  RETURN NEW;
END;
$function$;

-- Verification — one statement, because the Supabase SQL editor shows only
-- the LAST result when a file contains several.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'deal_outcomes'
ORDER BY ordinal_position;
