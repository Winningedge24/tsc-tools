-- Add the 6 approved 1-of-1 meme-trading cosmetics to The Rift while preserving
-- all 7 existing Founders skins, existing owners, inventory, preferences, and the 30-credit price.
begin;

insert into public.rift_catalog (id, drop_id, name, edition, accent, asset_version, exclusive, published)
values
  ('fries-in-the-bag', 'founders', 'Fries in the Bag', 'Drive-Thru 1/1', '#f59e0b', 1, true, true),
  ('diamond-hands', 'founders', 'Diamond Hands', 'Vault 1/1', '#38bdf8', 1, true, true),
  ('exit-liquidity', 'founders', 'Exit Liquidity', 'Bagholder 1/1', '#ef4444', 1, true, true),
  ('printer-brrr', 'founders', 'Printer Go Brrr', 'Reserve 1/1', '#10b981', 1, true, true),
  ('clown-market', 'founders', 'Clown Market', 'Carnival 1/1', '#ec4899', 1, true, true),
  ('buy-high-sell-low', 'founders', 'Buy High Sell Low', 'Inverse 1/1', '#a855f7', 1, true, true)
on conflict (id) do update set
  drop_id = excluded.drop_id,
  name = excluded.name,
  edition = excluded.edition,
  accent = excluded.accent,
  asset_version = excluded.asset_version,
  exclusive = excluded.exclusive,
  published = excluded.published;

alter table public.rift_appearance drop constraint if exists rift_appearance_cosmetic_id_check;
alter table public.rift_appearance add constraint rift_appearance_cosmetic_id_check
  check (cosmetic_id in (
    'cosmic-huss','67-glitch','black-diamond','liquidated','sakura','starlight-muse','dink-dynasty',
    'fries-in-the-bag','diamond-hands','exit-liquidity','printer-brrr','clown-market','buy-high-sell-low'
  ));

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
    'appearance', coalesce((select jsonb_build_object('premium',a.premium,'animated',a.animated)
       from public.rift_appearance a join public.rift_equipped e on e.owner=a.owner and e.cosmetic_id=a.cosmetic_id
       where a.owner=uid and a.cosmetic_id in (
         'cosmic-huss','67-glitch','black-diamond','liquidated','sakura','starlight-muse','dink-dynasty',
         'fries-in-the-bag','diamond-hands','exit-liquidity','printer-brrr','clown-market','buy-high-sell-low'
       )),jsonb_build_object('premium',true,'animated',true)),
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

create or replace function public.rift_set_appearance(p_premium boolean,p_animated boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare uid uuid:=auth.uid();
        equipped_id text;
begin
  if uid is null then raise exception 'Sign in required'; end if;
  if p_premium is null or p_animated is null then raise exception 'Choose both appearance options'; end if;
  -- Same account lock as equip and draw. Only the owner of an equipped 1-of-1 skin can write.
  insert into public.rush_player(player) values(uid) on conflict do nothing;
  perform 1 from public.rush_player where player=uid for update;
  select e.cosmetic_id into equipped_id from public.rift_equipped e join public.rift_ownership o
      on o.owner=e.owner and o.cosmetic_id=e.cosmetic_id where e.owner=uid and e.cosmetic_id in (
        'cosmic-huss','67-glitch','black-diamond','liquidated','sakura','starlight-muse','dink-dynasty',
        'fries-in-the-bag','diamond-hands','exit-liquidity','printer-brrr','clown-market','buy-high-sell-low'
      );
  if equipped_id is null then raise exception 'Equip your 1-of-1 skin first'; end if;
  insert into public.rift_appearance(owner,cosmetic_id,premium,animated)
  values(uid,equipped_id,p_premium,p_animated)
  on conflict(owner,cosmetic_id) do update set premium=excluded.premium,animated=excluded.animated;
  return jsonb_build_object('premium',p_premium,'animated',p_animated);
end $$;

revoke all on function public.rift_state(text,text,boolean) from public,anon,authenticated;
grant execute on function public.rift_state(text,text,boolean) to authenticated;
revoke all on function public.rift_set_appearance(boolean,boolean) from public,anon,authenticated;
grant execute on function public.rift_set_appearance(boolean,boolean) to authenticated;

commit;
