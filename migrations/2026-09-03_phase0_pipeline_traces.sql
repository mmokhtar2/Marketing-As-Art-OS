-- Phase 0 observability, added 2026-09-03.
--
-- One row per governed generation. This is the evidence base Phase 1 needs:
-- the escalation triggers cannot be tuned, and SKB_STRICT cannot be turned on,
-- until real traffic has been measured here. Writes are best-effort and never
-- block a response (see app/pipeline.py::_persist).
create table if not exists public.maa_pipeline_traces (
    id                        bigserial primary key,
    request_id                text        not null,
    user_id                   uuid,
    feature                   text        not null,
    task_type                 text        not null,
    complexity                text,
    skb_status                text,
    skb_coverage              numeric,
    selected_model            text,
    model_source              text,          -- router | complexity | default
    validation_result         text,          -- pass | flag | regenerate | fail | ikp
    validation_score          integer,
    validation_failure_reason text,
    judge_score               numeric,       -- null = NOT COMPUTED, never fabricated
    judge_model               text,
    judge_independent         boolean,
    escalation_required       boolean default false,
    governance_mode           text,          -- shadow | enforce
    latency_ms                integer,
    blocked                   boolean default false,
    created_at                timestamptz not null default now()
);

-- The two queries Phase 1 will actually run: "what is the escalation rate?"
-- and "which features are failing validation?"
create index if not exists maa_pipeline_traces_escalation_idx
    on public.maa_pipeline_traces (created_at desc, escalation_required);
create index if not exists maa_pipeline_traces_feature_idx
    on public.maa_pipeline_traces (feature, validation_result, created_at desc);

alter table public.maa_pipeline_traces enable row level security;
