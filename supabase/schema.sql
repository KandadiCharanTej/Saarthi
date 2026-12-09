-- Saarthi Shared Serverless Session Storage (Supabase Postgres)
-- Run this once in the Supabase SQL Editor before deploying with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY.

create table if not exists public.saarthi_sessions (
  session_id text primary key,
  revision integer not null default 1,
  scenario jsonb not null,
  receipts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists saarthi_sessions_updated_at_idx
  on public.saarthi_sessions (updated_at);

-- Lock down direct public/anon browser access; all access goes through server-side service_role only.
alter table public.saarthi_sessions enable row level security;
