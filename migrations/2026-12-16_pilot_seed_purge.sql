-- P0-3: remove the 28 Nov "Revolut" demo data and the LEFA-TEST residue from the pilot workspace.
-- Touches one account only. Every affected row is first copied to maa_backup.pilot_purge_20261216
-- (schema maa_backup is not exposed through PostgREST), so the purge can be undone.
do $$
declare
  uid uuid;
  hit constant text := 'revolut|monzo|1836250000|1,836,250,000|lefa';
  spec record;
  n bigint;
begin
  select id into uid from auth.users where lower(email) = 'root@biaaai.com';
  if uid is null then
    raise notice 'pilot account not found: nothing to do';
    return;
  end if;

  create schema if not exists maa_backup;
  create table if not exists maa_backup.pilot_purge_20261216 (
    tbl text not null, row_data jsonb not null, saved_at timestamptz not null default now());
  revoke all on schema maa_backup from anon, authenticated;

  insert into maa_backup.pilot_purge_20261216 (tbl, row_data)
    select 'brands', to_jsonb(b) from public.brands b where b.user_id::text = uid::text;

  for spec in
    select * from (values
      ('onboarding_answers',          $c$updated_at::date = date '2026-11-28'$c$),
      ('intelligence',                $c$true$c$),
      ('audience_personas',           $c$industry = 'Finance & Investment'$c$),
      ('strategies',                  $c$industry = 'Finance & Investment'$c$),
      ('swot_history',                $c$industry = 'Finance & Investment'$c$),
      ('market_opportunity_analyses', $c$t::text ~* %L$c$),
      ('landing_pages',               $c$slug ~* 'revolut|lefa'$c$),
      ('kpi_snapshots',               $c$metrics->>'demo_seed' = 'true'$c$),
      ('businesses',                  $c$t::text ~* 'One app, all things money'$c$),
      ('onboarding_builds',           $c$t::text ~* %L$c$),
      ('logs',                        $c$t::text ~* %L$c$),
      ('skb_learning_corpus',         $c$t::text ~* %L$c$),
      ('skb_reasoning_traces',        $c$t::text ~* %L$c$)
    ) as s(tbl, cond)
  loop
    -- landing_pages has no user_id: scope it by the account's brands.
    execute format(
      'with gone as (delete from public.%I t where %s and (%s) returning to_jsonb(t) j) '
      'insert into maa_backup.pilot_purge_20261216 (tbl, row_data) select %L, j from gone',
      spec.tbl,
      case when spec.tbl = 'landing_pages'
           then format('t.brand_id::text in (select id::text from public.brands where user_id::text = %L)', uid)
           else format('t.user_id::text = %L', uid) end,
      format(spec.cond, hit),
      spec.tbl);
    get diagnostics n = row_count;
    raise notice '% : % rows removed', spec.tbl, n;
  end loop;

  update public.brands set ai_context = ai_context - array[
      'interview','social_media_links','last_valid_brand_dna','competitor_fact_sheet','last_valid_audience',
      'personas_index','content_pillars_index','competitors','competitor_names','product_service','target_market',
      'primary_platform','audience_goals','audience_offer','audience_drivers','audience_channels',
      'audience_geographic','audience_pain_points','audience_business_type','audience_customer_type',
      'audience_technographics','audience_buying_behavior','audience_target_description']
   where user_id::text = uid::text and ai_context::text ~* hit;
end $$;
