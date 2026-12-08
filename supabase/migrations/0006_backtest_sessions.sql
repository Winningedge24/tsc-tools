-- Replay sessions for Supabase Auth (Discord).
-- Run once in the Supabase SQL editor, after 0005. Do not ship a
-- service-role key. The browser uses the public anon key already in
-- assets/supabase-config.js. Row Level Security keeps each account
-- inside its own rows. This file is not applied by the app.

create table public.backtest_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint backtest_sessions_name_length check (char_length(name) <= 80),
  constraint backtest_sessions_data_object check (jsonb_typeof(data) = 'object'),
  constraint backtest_sessions_data_size check (octet_length(data::text) <= 1000000)
);

comment on table public.backtest_sessions is
  'One replay session per row for the signed-in user. data is the session object, including bookActiveId for the active session. Bars stay in the browser.';

-- RLS and "my sessions" both filter on user_id. Postgres does not
-- index a foreign key by itself.
create index backtest_sessions_user_id_idx on public.backtest_sessions (user_id);
create index backtest_sessions_user_updated_idx on public.backtest_sessions (user_id, updated_at);

alter table public.backtest_sessions enable row level security;

-- authenticated is the signed-in role. auth.uid() is wrapped in a
-- subquery so Postgres can cache it per statement. UPDATE needs both
-- USING and WITH CHECK so a row cannot be reassigned to someone else.

create policy backtest_sessions_select on public.backtest_sessions
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy backtest_sessions_insert on public.backtest_sessions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy backtest_sessions_update on public.backtest_sessions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy backtest_sessions_delete on public.backtest_sessions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Same hardening as 0005: drop every privilege authenticated inherited
-- from default privileges, then give back only the four row operations.
-- anon and public are revoked too. No policy above targets anon.
revoke all on table public.backtest_sessions from public;
revoke all on table public.backtest_sessions from anon;
revoke all on table public.backtest_sessions from authenticated;

grant select, insert, update, delete on table public.backtest_sessions to authenticated;
