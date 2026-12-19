-- Bandit's Dojo: creator-led analysis video library under Learn.
-- Public read for published videos; writes strictly locked to the platform owner.

create or replace function public.is_dojo_owner()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select auth.uid()) = '16a07294-4006-4a43-8d54-7256f47520ee'::uuid, false);
$$;

revoke all on function public.is_dojo_owner() from public;
grant execute on function public.is_dojo_owner() to anon, authenticated;

create table if not exists public.dojo_videos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 140),
  video_url text not null check (char_length(btrim(video_url)) between 1 and 2048 and video_url ~ '^https://'),
  youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  thumbnail_url text check (thumbnail_url is null or (char_length(btrim(thumbnail_url)) <= 2048 and thumbnail_url ~ '^https://')),
  category text not null default 'Chart Breakdown' check (
    category in ('Chart Breakdown', 'Session Recap', 'Trade Review', 'Price Action', 'Risk & Mindset')
  ),
  duration text check (duration is null or char_length(btrim(duration)) <= 24),
  notes text not null default '' check (char_length(notes) <= 4000),
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null default auth.uid()
);

comment on table public.dojo_videos is
  'Bandit''s Dojo analysis videos. Publicly readable when published; only the platform owner can post, edit, or delete.';

create index if not exists dojo_videos_published_created_at_idx
  on public.dojo_videos (published, created_at desc);

create index if not exists dojo_videos_created_by_idx
  on public.dojo_videos (created_by);

create or replace function public.dojo_videos_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists dojo_videos_set_updated_at on public.dojo_videos;
create trigger dojo_videos_set_updated_at
  before update on public.dojo_videos
  for each row
  execute function public.dojo_videos_touch_updated_at();

alter table public.dojo_videos enable row level security;

revoke all on table public.dojo_videos from public, anon, authenticated;
grant select on table public.dojo_videos to anon, authenticated;
grant insert, update, delete on table public.dojo_videos to authenticated;

drop policy if exists "dojo_videos_select" on public.dojo_videos;
create policy "dojo_videos_select"
  on public.dojo_videos
  for select
  to anon, authenticated
  using (published = true or (select public.is_dojo_owner()));

drop policy if exists "dojo_videos_insert_owner" on public.dojo_videos;
create policy "dojo_videos_insert_owner"
  on public.dojo_videos
  for insert
  to authenticated
  with check ((select public.is_dojo_owner()));

drop policy if exists "dojo_videos_update_owner" on public.dojo_videos;
create policy "dojo_videos_update_owner"
  on public.dojo_videos
  for update
  to authenticated
  using ((select public.is_dojo_owner()))
  with check ((select public.is_dojo_owner()));

drop policy if exists "dojo_videos_delete_owner" on public.dojo_videos;
create policy "dojo_videos_delete_owner"
  on public.dojo_videos
  for delete
  to authenticated
  using ((select public.is_dojo_owner()));
