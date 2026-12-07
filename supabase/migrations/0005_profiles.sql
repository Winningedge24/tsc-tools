-- Optional profile name and bio for Supabase Auth (Discord).
-- Run once after 0004. The home page stores the same fields in
-- localStorage (tsc-profile-v1) and keeps working when this table
-- is missing. Do not ship the service-role key.
-- public.visions is a goal sentence plus a banner seed. It is not
-- a profile, and the editor does not write to it.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  bio text not null default '',
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(display_name) <= 32),
  constraint profiles_bio_length check (char_length(bio) <= 150)
);

comment on table public.profiles is
  'One profile per signed-in user. display_name is optional. bio is plain text.';

-- user_id is the primary key, so the row-level lookup is already indexed.

alter table public.profiles enable row level security;

-- authenticated is the signed-in role. auth.uid() is wrapped in a
-- subquery so Postgres can cache it per statement. UPDATE needs both
-- USING and WITH CHECK so a row cannot be reassigned to someone else.

create policy profiles_select on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy profiles_insert on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy profiles_update on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy profiles_delete on public.profiles
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Same hardening as 0002: drop every privilege authenticated inherited
-- from default privileges, then give back only the four row operations.
-- anon and public are revoked too. No policy above targets anon.
revoke all on table public.profiles from public;
revoke all on table public.profiles from anon;
revoke all on table public.profiles from authenticated;

grant select, insert, update, delete on table public.profiles to authenticated;
