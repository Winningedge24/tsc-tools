-- The Rift: 1-of-1 Husbando / Waifu Profile Picture (PFP) Collection (20 anime PFPs).
-- Never applied to the live database; replaces the unpublished 10-piece meme PFP seed.
-- Strictly profile pictures (independent from dashboard skins/wallpapers/frames).
-- Idempotent; preserves all existing Founders drops, ownership, pricing, and preferences.
begin;

insert into public.rift_drop(id, price, enabled)
values ('meme-pfps', 30, false)
on conflict (id) do nothing;

insert into public.rift_catalog(id, drop_id, name, edition, exclusive, accent) values
  ('pfp-sakura-scalper',            'meme-pfps', 'Sakura Scalper',            'Waifu · Tape Sniper',            true, '#f9a8d4'),
  ('pfp-neko-bull-girl',            'meme-pfps', 'Neko Bull Girl',            'Waifu · Green Candle Charm',     true, '#34d399'),
  ('pfp-drive-thru-waifu',          'meme-pfps', 'Drive-Thru Waifu',          'Waifu · Shift Lead',             true, '#f59e0b'),
  ('pfp-matcha-maid-trader',        'meme-pfps', 'Matcha Maid Trader',        'Waifu · Calm Execution',         true, '#86efac'),
  ('pfp-kitsune-market-spirit',     'meme-pfps', 'Kitsune Market Spirit',     'Waifu · Shrine Whale',           true, '#67e8f9'),
  ('pfp-sleepy-3am-kawaii',         'meme-pfps', 'Sleepy 3AM Kawaii',         'Waifu · Midnight Glow',          true, '#c4b5fd'),
  ('pfp-boba-arcade-girl',          'meme-pfps', 'Boba Arcade Girl',          'Waifu · Arcade Scalper',         true, '#e879f9'),
  ('pfp-diamond-princess',          'meme-pfps', 'Diamond Princess',          'Waifu · Unbreakable Grip',       true, '#7dd3fc'),
  ('pfp-shiba-hoodie-cutie',        'meme-pfps', 'Shiba Hoodie Cutie',        'Waifu · Cozy Holder',            true, '#fb923c'),
  ('pfp-moon-witch-trader',         'meme-pfps', 'Moon Witch Trader',         'Waifu · Starlight Call',         true, '#a78bfa'),
  ('pfp-fries-in-the-bag',          'meme-pfps', 'Put the Fries in the Bag',  'Husbando · Drive-Thru Doom',     true, '#a855f7'),
  ('pfp-this-is-fine-trader',       'meme-pfps', 'This Is Fine Trader',       'Husbando · Calm in Flames',      true, '#f97316'),
  ('pfp-3am-chart-zombie',          'meme-pfps', '3AM Chart Zombie',          'Husbando · Zero Sleep',          true, '#ef4444'),
  ('pfp-bought-the-exact-top',      'meme-pfps', 'Bought the Exact Top',      'Husbando · Peak Entry',          true, '#facc15'),
  ('pfp-praying-at-support',        'meme-pfps', 'Praying at Support',        'Husbando · Bounce Believer',     true, '#22c55e'),
  ('pfp-100x-leverage-panic',       'meme-pfps', '100x Leverage Panic',       'Husbando · Full Port',           true, '#94a3b8'),
  ('pfp-unbreakable-diamond-hands', 'meme-pfps', 'Unbreakable Diamond Hands', 'Husbando · Smug Holder',         true, '#38bdf8'),
  ('pfp-cup-ramen-whale',           'meme-pfps', 'Cup Ramen Whale',           'Husbando · Budget Royalty',      true, '#10b981'),
  ('pfp-money-printer-go-brrr',     'meme-pfps', 'Money Printer Go Brrr',     'Husbando · Liquidity Lab',       true, '#84cc16'),
  ('pfp-exit-liquidity-salute',     'meme-pfps', 'Exit Liquidity Salute',     'Husbando · Going Down',          true, '#f43f5e')
on conflict (id) do nothing;

-- Remove the retired 10-piece animal/meme PFP seed if an earlier draft was applied.
-- Only unpublished, unowned rows are touched, so no ownership or inventory can be lost.
delete from public.rift_catalog c
 where c.drop_id = 'meme-pfps' and c.published = false
   and c.id in ('pfp-3am-chart-stare','pfp-drive-thru-legend','pfp-diamond-ape','pfp-this-is-fine-shiba','pfp-fed-printer-owl','pfp-galaxy-brain-cat','pfp-margin-call-reaper','pfp-ramen-bull','pfp-clown-bear','pfp-leverage-samurai')
   and not exists (select 1 from public.rift_ownership o where o.cosmetic_id = c.id);

-- Dedicated equipped PFP slot so equipping a 1-of-1 PFP never overwrites
-- the user's equipped Rift dashboard skin, borders, or avatar frame.
create table if not exists public.rift_equipped_pfp (
  owner uuid primary key,
  cosmetic_id text not null,
  foreign key (owner, cosmetic_id) references public.rift_ownership(owner, cosmetic_id)
);

alter table public.rift_equipped_pfp enable row level security;
revoke all on public.rift_equipped_pfp from public, anon, authenticated;
grant select, insert, update, delete on public.rift_equipped_pfp to service_role;

create or replace function public.rift_state(
  p_catalog_after text default '',
  p_owned_after text default '',
  p_full boolean default true
)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  select jsonb_build_object(
    'credits', coalesce((select credits from public.rush_player where player = uid), 0),
    'bank_returned', coalesce((select returned from public.rush_supply where singleton), 0),
    'appearance', coalesce((
      select jsonb_build_object('premium', a.premium, 'animated', a.animated)
      from public.rift_appearance a
      join public.rift_equipped e on e.owner = a.owner and e.cosmetic_id = a.cosmetic_id
      where a.owner = uid
    ), jsonb_build_object('premium', true, 'animated', true)),
    'price', d.price,
    'enabled', d.enabled,
    'remaining', case when p_full then (
      select count(*) from public.rift_catalog c
      where c.drop_id = d.id and c.published
        and not exists (
          select 1 from public.rift_ownership o
          where o.cosmetic_id = c.id and (c.exclusive or o.owner = uid)
        )
    ) else 0 end,
    'equipped', (
      select jsonb_build_object(
        'id', c.id, 'drop_id', c.drop_id, 'name', c.name, 'edition', c.edition,
        'accent', c.accent, 'asset_version', c.asset_version,
        'exclusive', c.exclusive, 'ownership_id', o.id
      )
      from public.rift_equipped e
      join public.rift_catalog c on c.id = e.cosmetic_id
      join public.rift_ownership o on o.owner = e.owner and o.cosmetic_id = e.cosmetic_id
      where e.owner = uid and c.drop_id <> 'meme-pfps'
    ),
    'catalog', case when p_full then coalesce((
      select jsonb_agg(to_jsonb(q) order by q.id) from (
        select c.id, c.drop_id, c.name, c.edition, c.accent, c.asset_version, c.exclusive, c.published,
          exists (select 1 from public.rift_ownership o where o.cosmetic_id = c.id and o.owner = uid) as owned,
          exists (select 1 from public.rift_ownership o where o.cosmetic_id = c.id and c.exclusive) as claimed
        from public.rift_catalog c
        where c.drop_id = d.id and c.id > coalesce(p_catalog_after, '')
        order by c.id limit 50
      ) q
    ), '[]'::jsonb) else '[]'::jsonb end,
    'inventory', case when p_full then coalesce((
      select jsonb_agg(to_jsonb(q) order by q.id) from (
        select c.id, c.drop_id, c.name, c.edition, c.accent, c.asset_version, c.exclusive,
          o.id as ownership_id, o.acquired_at
        from public.rift_ownership o
        join public.rift_catalog c on c.id = o.cosmetic_id
        where o.owner = uid and c.drop_id <> 'meme-pfps' and c.id > coalesce(p_owned_after, '')
        order by c.id limit 50
      ) q
    ), '[]'::jsonb) else '[]'::jsonb end,
    'pfp', (
      select jsonb_build_object(
        'price', pd.price,
        'enabled', pd.enabled,
        'remaining', case when p_full then (
          select count(*) from public.rift_catalog c
          where c.drop_id = pd.id and c.published
            and not exists (
              select 1 from public.rift_ownership o
              where o.cosmetic_id = c.id and (c.exclusive or o.owner = uid)
            )
        ) else 0 end,
        'equipped', (
          select jsonb_build_object(
            'id', c.id, 'drop_id', c.drop_id, 'name', c.name, 'edition', c.edition,
            'accent', c.accent, 'asset_version', c.asset_version,
            'exclusive', c.exclusive, 'ownership_id', o.id
          )
          from public.rift_equipped_pfp ep
          join public.rift_catalog c on c.id = ep.cosmetic_id
          join public.rift_ownership o on o.owner = ep.owner and o.cosmetic_id = ep.cosmetic_id
          where ep.owner = uid and c.drop_id = 'meme-pfps'
        ),
        'catalog', case when p_full then coalesce((
          select jsonb_agg(to_jsonb(q) order by q.id) from (
            select c.id, c.drop_id, c.name, c.edition, c.accent, c.asset_version, c.exclusive, c.published,
              exists (select 1 from public.rift_ownership o where o.cosmetic_id = c.id and o.owner = uid) as owned,
              exists (select 1 from public.rift_ownership o where o.cosmetic_id = c.id and c.exclusive) as claimed
            from public.rift_catalog c
            where c.drop_id = pd.id and c.id > coalesce(p_catalog_after, '')
            order by c.id limit 50
          ) q
        ), '[]'::jsonb) else '[]'::jsonb end,
        'inventory', case when p_full then coalesce((
          select jsonb_agg(to_jsonb(q) order by q.id) from (
            select c.id, c.drop_id, c.name, c.edition, c.accent, c.asset_version, c.exclusive,
              o.id as ownership_id, o.acquired_at
            from public.rift_ownership o
            join public.rift_catalog c on c.id = o.cosmetic_id
            where o.owner = uid and c.drop_id = pd.id and c.id > coalesce(p_owned_after, '')
            order by c.id limit 50
          ) q
        ), '[]'::jsonb) else '[]'::jsonb end
      )
      from public.rift_drop pd where pd.id = 'meme-pfps'
    )
  ) into result from public.rift_drop d where d.id = 'founders';
  return result;
end $$;

create or replace function public.rift_draw_pfp(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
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
  -- Lock player first for consistent lock ordering across credit RPCs.
  insert into public.rush_player(player) values (uid) on conflict do nothing;
  select coalesce(credits, 0) into balance from public.rush_player where player = uid for update;
  select * into receipt from public.rift_ownership where owner = uid and request_id = p_request_id;
  if not found then
    select * into drop_row from public.rift_drop where id = 'meme-pfps' for update;
    if not found or not drop_row.enabled then raise exception 'The PFP collection is not open yet'; end if;
    if balance < drop_row.price then raise exception 'Not enough earned credits'; end if;
    -- Drop row lock serializes all draws. Each eligible 1-of-1 PFP has equal odds.
    select c.* into item from public.rift_catalog c
    where c.drop_id = drop_row.id and c.published
      and not exists (
        select 1 from public.rift_ownership o
        where o.cosmetic_id = c.id and (c.exclusive or o.owner = uid)
      )
    order by random() limit 1;
    if not found then raise exception 'No unclaimed profile pics remain'; end if;
    insert into public.rift_ownership(owner, cosmetic_id, request_id, exclusive, credits_paid)
      values (uid, item.id, p_request_id, item.exclusive, drop_row.price)
      returning * into receipt;
    balance := balance - drop_row.price;
    update public.rush_player set credits = balance where player = uid;
    update public.rush_supply
      set issued = greatest(issued - drop_row.price, 0),
          returned = coalesce(returned, 0) + drop_row.price
      where singleton;
  end if;
  select * into item from public.rift_catalog where id = receipt.cosmetic_id;
  select returned into bank from public.rush_supply where singleton;
  return jsonb_build_object(
    'credits', balance,
    'bank_returned', coalesce(bank, 0),
    'item', jsonb_build_object(
      'id', item.id, 'drop_id', item.drop_id, 'name', item.name, 'edition', item.edition,
      'accent', item.accent, 'asset_version', item.asset_version,
      'exclusive', item.exclusive, 'ownership_id', receipt.id,
      'acquired_at', receipt.acquired_at
    ),
    'charged', receipt.credits_paid
  );
end $$;

create or replace function public.rift_equip(p_cosmetic_id text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required'; end if;
  insert into public.rush_player(player) values (uid) on conflict do nothing;
  perform 1 from public.rush_player where player = uid for update;
  if p_cosmetic_id is null then
    delete from public.rift_equipped where owner = uid;
  else
    if not exists (
      select 1 from public.rift_ownership o
      join public.rift_catalog c on c.id = o.cosmetic_id
      where o.owner = uid and o.cosmetic_id = p_cosmetic_id and c.drop_id <> 'meme-pfps'
    ) then raise exception 'You do not own this dashboard cosmetic'; end if;
    insert into public.rift_equipped(owner, cosmetic_id) values (uid, p_cosmetic_id)
    on conflict (owner) do update set cosmetic_id = excluded.cosmetic_id;
  end if;
  return public.rift_state('', '', false);
end $$;

create or replace function public.rift_equip_pfp(p_cosmetic_id text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required'; end if;
  insert into public.rush_player(player) values (uid) on conflict do nothing;
  perform 1 from public.rush_player where player = uid for update;
  if p_cosmetic_id is null then
    delete from public.rift_equipped_pfp where owner = uid;
  else
    if not exists (
      select 1 from public.rift_ownership o
      join public.rift_catalog c on c.id = o.cosmetic_id
      where o.owner = uid and o.cosmetic_id = p_cosmetic_id and c.drop_id = 'meme-pfps'
    ) then raise exception 'You do not own this profile pic'; end if;
    insert into public.rift_equipped_pfp(owner, cosmetic_id) values (uid, p_cosmetic_id)
    on conflict (owner) do update set cosmetic_id = excluded.cosmetic_id;
  end if;
  return public.rift_state('', '', false);
end $$;

revoke all on function
  public.rift_state(text, text, boolean),
  public.rift_draw_pfp(uuid),
  public.rift_equip(text),
  public.rift_equip_pfp(text)
from public, anon, authenticated;

grant execute on function
  public.rift_state(text, text, boolean),
  public.rift_draw_pfp(uuid),
  public.rift_equip(text),
  public.rift_equip_pfp(text)
to authenticated;

commit;
