-- My Vision sync for Supabase Auth (Discord).
-- Run once in the Supabase SQL editor, after 0001 and 0002.
-- The anon key is public. Row Level Security keeps each account
-- inside its own row. Do not ship the service-role key.

create table public.visions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  text text not null,
  seed integer not null,
  updated_at timestamptz not null default now(),
  constraint visions_text_length check (char_length(text) between 1 and 300),
  constraint visions_seed_range check (seed between 1 and 2147483647)
);

comment on table public.visions is
  'One vision per signed-in user. text is what they wrote. seed picks the banner.';

-- user_id is the primary key, so the row-level lookup is already indexed.

alter table public.visions enable row level security;

-- authenticated is the signed-in role. auth.uid() is wrapped in a
-- subquery so Postgres can cache it per statement. UPDATE needs both
-- USING and WITH CHECK so a row cannot be reassigned to someone else.

create policy visions_select on public.visions
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy visions_insert on public.visions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy visions_update on public.visions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy visions_delete on public.visions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Same hardening as 0002: drop every privilege authenticated inherited
-- from default privileges, then give back only the four row operations.
-- anon and public are revoked too. No policy above targets anon.
revoke all on table public.visions from public;
revoke all on table public.visions from anon;
revoke all on table public.visions from authenticated;

grant select, insert, update, delete on table public.visions to authenticated;
