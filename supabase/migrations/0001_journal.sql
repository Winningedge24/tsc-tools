-- Trading journal sync for Supabase Auth (Discord).
-- Run once in the Supabase SQL editor, or with `supabase db push`.
-- The anon key is public. Row Level Security is what keeps each
-- Discord account inside its own rows. Do not ship the service-role key.

create table public.trades (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  constraint trades_pkey primary key (user_id, id),
  constraint trades_id_check check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  constraint trades_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint trades_payload_size check (octet_length(payload::text) <= 100000)
);

create table public.daily_notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  constraint daily_notes_pkey primary key (user_id, id),
  constraint daily_notes_id_check check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  constraint daily_notes_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint daily_notes_payload_size check (octet_length(payload::text) <= 100000)
);

create table public.user_settings (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  constraint user_settings_pkey primary key (user_id, id),
  constraint user_settings_id_check check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  constraint user_settings_payload_object check (jsonb_typeof(payload) = 'object'),
  constraint user_settings_payload_size check (octet_length(payload::text) <= 100000)
);

comment on table public.trades is
  'Journal trades for the signed-in user. payload is the trade object. deleted marks a tombstone.';
comment on table public.daily_notes is
  'One daily note per id. payload holds the plan, review, and guided fields.';
comment on column public.user_settings.payload is
  'customChips, mappingPresets, and startingBalance for this account.';

-- Primary key (user_id, id) already indexes user_id. These cover
-- "my rows" and "changed since" pulls without indexing the jsonb body.
create index trades_user_id_idx on public.trades (user_id);
create index trades_updated_at_idx on public.trades (updated_at);
create index trades_user_updated_idx on public.trades (user_id, updated_at);

create index daily_notes_user_id_idx on public.daily_notes (user_id);
create index daily_notes_updated_at_idx on public.daily_notes (updated_at);
create index daily_notes_user_updated_idx on public.daily_notes (user_id, updated_at);

create index user_settings_user_id_idx on public.user_settings (user_id);
create index user_settings_updated_at_idx on public.user_settings (updated_at);
create index user_settings_user_updated_idx on public.user_settings (user_id, updated_at);

alter table public.trades enable row level security;
alter table public.daily_notes enable row level security;
alter table public.user_settings enable row level security;

-- authenticated is the signed-in role. auth.uid() is wrapped in a
-- subquery so Postgres can cache it per statement. UPDATE needs both
-- USING and WITH CHECK so a row cannot be reassigned to someone else.

create policy trades_select on public.trades
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy trades_insert on public.trades
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy trades_update on public.trades
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy trades_delete on public.trades
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy daily_notes_select on public.daily_notes
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy daily_notes_insert on public.daily_notes
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy daily_notes_update on public.daily_notes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy daily_notes_delete on public.daily_notes
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy user_settings_select on public.user_settings
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy user_settings_insert on public.user_settings
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy user_settings_update on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy user_settings_delete on public.user_settings
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Hosted projects often grant new public tables to anon. Take that
-- back. No policy above targets anon, so a leftover grant still
-- cannot read rows, and this revoke makes the intent obvious.
revoke all on table public.trades from public, anon;
revoke all on table public.daily_notes from public, anon;
revoke all on table public.user_settings from public, anon;

grant select, insert, update, delete on table public.trades to authenticated;
grant select, insert, update, delete on table public.daily_notes to authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;
