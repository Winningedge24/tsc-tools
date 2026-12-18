-- The Rift: account-bound cosmetic inventory; no client-side credit spending.
-- Apply after 0009/0010. The drop is closed until cloud art is uploaded/verified.
begin;

create table if not exists public.rift_drop (
  id text primary key check (id ~ '^[a-z0-9-]{1,64}$'),
  price integer not null check (price between 0 and 121626),
  enabled boolean not null default false
);
insert into public.rift_drop(id,price) values ('founders',100) on conflict do nothing;

create table if not exists public.rift_catalog (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  drop_id text not null references public.rift_drop(id),
  name text not null check (length(name) between 1 and 100),
  edition text not null,
  exclusive boolean not null default true,
  accent text not null check (accent ~ '^#[0-9a-fA-F]{6}$'),
  asset_version integer not null default 1 check (asset_version > 0),
  published boolean not null default false,
  asset_digest text unique check (asset_digest is null or asset_digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
create index if not exists rift_catalog_drop on public.rift_catalog(drop_id,published,id);

create table if not exists public.rift_ownership (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  cosmetic_id text not null references public.rift_catalog(id),
  request_id uuid not null,
  exclusive boolean not null,
  credits_paid integer not null check (credits_paid >= 0),
  acquired_at timestamptz not null default now(),
  unique(owner,cosmetic_id),
  unique(owner,request_id)
);
-- Redundant with the serialized draw; protects even from a future writer.
create unique index if not exists rift_single_edition on public.rift_ownership(cosmetic_id) where exclusive;
create index if not exists rift_owner_inventory on public.rift_ownership(owner,cosmetic_id);

create table if not exists public.rift_equipped (
  owner uuid primary key,
  cosmetic_id text not null,
  foreign key (owner,cosmetic_id) references public.rift_ownership(owner,cosmetic_id)
);

alter table public.rift_drop enable row level security;
alter table public.rift_catalog enable row level security;
alter table public.rift_ownership enable row level security;
alter table public.rift_equipped enable row level security;
revoke all on public.rift_drop,public.rift_catalog,public.rift_ownership,public.rift_equipped from public,anon,authenticated;
grant select,insert,update,delete on public.rift_drop,public.rift_catalog,public.rift_ownership,public.rift_equipped to service_role;

insert into public.rift_catalog(id,drop_id,name,edition,accent) values
 ('cosmic-huss','founders','Cosmic Huss','The Celestial King','#b66afa'),
 ('67-glitch','founders','67','Glitch in the Universe','#a6ee18'),
 ('black-diamond','founders','Black Diamond','Diamond Hands','#e5b85c'),
 ('liquidated','founders','Liquidated','The Last Margin Call','#f56b4b'),
 ('sakura','founders','Sakura','Midnight Hanami','#fdb0ca'),
 ('starlight-muse','founders','Starlight Muse','Waifu','#b6a5fa'),
 ('dink-dynasty','founders','Dink Dynasty','Mythic Champion','#34d9cf')
on conflict(id) do nothing;

-- Public read-only artwork; entitlement is never based on access to image bytes.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('rift-art','rift-art',true,4194304,array['image/webp'])
on conflict(id) do nothing;

-- Only the caller's identity and inventory leave the database. Catalog pages
-- are keyset paginated rather than returning thousands of images/records.
create or replace function public.rift_state(p_catalog_after text default '',p_owned_after text default '',p_full boolean default true)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  select jsonb_build_object(
    'credits', coalesce((select credits from public.rush_player where player=uid),0),
    'bank_returned', coalesce((select returned from public.rush_supply where singleton),0),
    'price', d.price,
    'enabled',d.enabled,
    'remaining', case when p_full then (select count(*) from public.rift_catalog c where c.drop_id=d.id and c.published
       and not exists(select 1 from public.rift_ownership o where o.cosmetic_id=c.id and (c.exclusive or o.owner=uid))) else 0 end,
    'equipped', (select jsonb_build_object('id',c.id,'name',c.name,'edition',c.edition,'accent',c.accent,'asset_version',c.asset_version,
                      'exclusive',c.exclusive,'ownership_id',o.id)
       from public.rift_equipped e join public.rift_catalog c on c.id=e.cosmetic_id
       join public.rift_ownership o on o.owner=e.owner and o.cosmetic_id=e.cosmetic_id where e.owner=uid),
    'catalog', case when p_full then coalesce((select jsonb_agg(to_jsonb(q) order by q.id) from (
      select c.id,c.name,c.edition,c.accent,c.asset_version,c.exclusive,c.published,
       exists(select 1 from public.rift_ownership o where o.cosmetic_id=c.id and o.owner=uid) as owned,
       exists(select 1 from public.rift_ownership o where o.cosmetic_id=c.id and c.exclusive) as claimed
      from public.rift_catalog c where c.drop_id=d.id and c.id>coalesce(p_catalog_after,'') order by c.id limit 50
     ) q),'[]'::jsonb) else '[]'::jsonb end,
    'inventory', case when p_full then coalesce((select jsonb_agg(to_jsonb(q) order by q.id) from (
      select c.id,c.name,c.edition,c.accent,c.asset_version,c.exclusive,o.id as ownership_id,o.acquired_at
       from public.rift_ownership o join public.rift_catalog c on c.id=o.cosmetic_id
       where o.owner=uid and c.id>coalesce(p_owned_after,'') order by c.id limit 50
     ) q),'[]'::jsonb) else '[]'::jsonb end
  ) into result from public.rift_drop d where d.id='founders';
  return result;
end $$;

create or replace function public.rift_draw(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  uid uuid := auth.uid();
  balance integer;
  drop_row public.rift_drop%rowtype;
  item public.rift_catalog%rowtype;
  receipt public.rift_ownership%rowtype;
  bank bigint;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  if p_request_id is null then raise exception 'Request ID required'; end if;
  -- All existing credit RPCs lock player first. Keep lock ordering consistent.
  insert into public.rush_player(player) values(uid) on conflict do nothing;
  select coalesce(credits,0) into balance from public.rush_player where player=uid for update;
  select * into receipt from public.rift_ownership where owner=uid and request_id=p_request_id;
  if not found then
    select * into drop_row from public.rift_drop where id='founders' for update;
    if not found or not drop_row.enabled then raise exception 'The Rift is not open yet'; end if;
    if balance<drop_row.price then raise exception 'Not enough earned credits'; end if;
    -- Drop row lock serializes all draws. Each eligible item has equal probability.
    select c.* into item from public.rift_catalog c
     where c.drop_id=drop_row.id and c.published
       and not exists(select 1 from public.rift_ownership o
        where o.cosmetic_id=c.id and (c.exclusive or o.owner=uid))
     order by random() limit 1;
    if not found then raise exception 'No unclaimed cosmetics remain'; end if;
    insert into public.rift_ownership(owner,cosmetic_id,request_id,exclusive,credits_paid)
      values(uid,item.id,p_request_id,item.exclusive,drop_row.price) returning * into receipt;
    balance := balance-drop_row.price;
    update public.rush_player set credits=balance where player=uid;
    -- Spent earned credits are returned to the existing ecosystem credit pool.
    update public.rush_supply set issued=greatest(issued-drop_row.price,0),
       returned=coalesce(returned,0)+drop_row.price where singleton;
  end if;
  select * into item from public.rift_catalog where id=receipt.cosmetic_id;
  select returned into bank from public.rush_supply where singleton;
  return jsonb_build_object('credits',balance,'bank_returned',coalesce(bank,0),
    'item',jsonb_build_object('id',item.id,'name',item.name,'edition',item.edition,'accent',item.accent,
     'asset_version',item.asset_version,'exclusive',item.exclusive,'ownership_id',receipt.id,
     'acquired_at',receipt.acquired_at),'charged',receipt.credits_paid);
end $$;

create or replace function public.rift_equip(p_cosmetic_id text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required'; end if;
  -- Serialize equips with draws and with other equip requests for the account.
  insert into public.rush_player(player) values(uid) on conflict do nothing;
  perform 1 from public.rush_player where player=uid for update;
  if p_cosmetic_id is null then
    delete from public.rift_equipped where owner=uid;
  else
    if not exists(select 1 from public.rift_ownership where owner=uid and cosmetic_id=p_cosmetic_id)
      then raise exception 'You do not own this cosmetic'; end if;
    insert into public.rift_equipped(owner,cosmetic_id) values(uid,p_cosmetic_id)
    on conflict(owner) do update set cosmetic_id=excluded.cosmetic_id;
  end if;
  return public.rift_state('', '', false);
end $$;

revoke all on function public.rift_state(text,text,boolean),public.rift_draw(uuid),public.rift_equip(text) from public,anon,authenticated;
grant execute on function public.rift_state(text,text,boolean),public.rift_draw(uuid),public.rift_equip(text) to authenticated;
commit;
