-- SHOPLINE integration, added 2026-09-03.
-- Inbound webhook events. Rows are written only after the X-Shopline-Hmac-Sha256
-- signature has been verified against the app secret, so an unsigned or forged
-- delivery never lands here -- the rejection is logged instead, which is the
-- detection path the 2-business-day breach-reporting SLA (DRA §7.5) relies on.
create table if not exists public.shopline_events (
    id          bigserial primary key,
    topic       text        not null,
    shop_domain text        not null default '',
    payload     jsonb       not null default '{}'::jsonb,
    received_at timestamptz not null default now()
);

create index if not exists shopline_events_shop_received_idx
    on public.shopline_events (shop_domain, received_at desc);

-- Service role only: no merchant-facing client reads this table.
alter table public.shopline_events enable row level security;
