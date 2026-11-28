-- Run once in Supabase: SQL Editor > New query > paste > Run
drop table if exists public.app_state;   -- old table from the insecure version (safe to remove)
create table if not exists public.app_data (
  id text primary key,
  data jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz default now()
);
-- Lock the table: with RLS on and NO policies, the public/anon key can do nothing.
-- Only your Vercel server (using the secret key) can read or write.
alter table public.app_data enable row level security;
