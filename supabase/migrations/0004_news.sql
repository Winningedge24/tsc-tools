-- Public news alerts mirrored from the Discord news feed.
-- Run once in the Supabase SQL editor, after 0001, 0002, and 0003.
-- The anon key is public. Row Level Security lets anyone read.
-- There is no insert, update, or delete policy. The service role writes.
-- Do not ship the service-role key.

create table public.news_items (
  id bigint generated always as identity primary key,
  channel text not null,
  title text not null,
  url text,
  source text,
  published_at timestamptz,
  summary text,
  image_url text,
  posted_at timestamptz not null default now(),
  constraint news_items_channel_check check (
    channel in ('market', 'crypto', 'world', 'leadership', 'earnings', 'events', 'outlook')
  ),
  constraint news_items_url_key unique (url)
);

comment on table public.news_items is
  'Public news alerts. channel is the feed tab. summary is the AI briefing. url is null when there is no link, because a unique column treats an empty string as one value.';

comment on column public.news_items.summary is
  'AI briefing shown on the news card.';

-- "All" sorts by posted_at. One tab filters channel, then posted_at.
-- id is the tie-break in the page query. posted_at alone is the index
-- the feed asked for; a batch insert can share one posted_at.
create index news_items_channel_posted_at_idx
  on public.news_items (channel, posted_at desc);

create index news_items_posted_at_idx
  on public.news_items (posted_at desc);

alter table public.news_items enable row level security;

-- anon is a visitor. authenticated is a signed-in visitor.
-- Both may read every row. using (true) is the whole rule.
create policy news_items_select on public.news_items
  for select
  to anon, authenticated
  using (true);

-- Same hardening as 0002 and 0003: drop inherited privileges, then
-- grant only what the page needs. No insert, update, or delete grant
-- for anon or authenticated, and no policy for those writes.
revoke all on table public.news_items from public;
revoke all on table public.news_items from anon;
revoke all on table public.news_items from authenticated;

grant select on table public.news_items to anon;
grant select on table public.news_items to authenticated;

-- New public tables are not in the Data API until a role is granted.
-- The service role is the writer (it bypasses row level security).
-- The identity column writes through news_items_id_seq.
revoke all on sequence public.news_items_id_seq from public;
revoke all on sequence public.news_items_id_seq from anon;
revoke all on sequence public.news_items_id_seq from authenticated;

grant select, insert, update, delete on table public.news_items to service_role;
grant usage, select on sequence public.news_items_id_seq to service_role;
