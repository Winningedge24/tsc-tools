-- Account-bound appearance preferences, separate from the exclusive ownership.
begin;
create table if not exists public.rift_appearance (
  owner uuid not null,
  cosmetic_id text not null check (cosmetic_id='liquidated'),
  premium boolean not null default true,
  animated boolean not null default true,
  primary key(owner,cosmetic_id),
  foreign key(owner,cosmetic_id) references public.rift_ownership(owner,cosmetic_id) on delete cascade
);
alter table public.rift_appearance enable row level security;
revoke all on public.rift_appearance from public,anon,authenticated;
grant select,insert,update,delete on public.rift_appearance to service_role;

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
       where a.owner=uid and a.cosmetic_id='liquidated'),jsonb_build_object('premium',true,'animated',true)),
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
begin
  if uid is null then raise exception 'Sign in required'; end if;
  if p_premium is null or p_animated is null then raise exception 'Choose both appearance options'; end if;
  -- Same account lock as equip and draw. Only an owner with Liquidated equipped can write.
  insert into public.rush_player(player) values(uid) on conflict do nothing;
  perform 1 from public.rush_player where player=uid for update;
  if not exists(select 1 from public.rift_equipped e join public.rift_ownership o
      on o.owner=e.owner and o.cosmetic_id=e.cosmetic_id where e.owner=uid and e.cosmetic_id='liquidated')
    then raise exception 'Equip your Liquidated skin first'; end if;
  insert into public.rift_appearance(owner,cosmetic_id,premium,animated)
  values(uid,'liquidated',p_premium,p_animated)
  on conflict(owner,cosmetic_id) do update set premium=excluded.premium,animated=excluded.animated;
  return jsonb_build_object('premium',p_premium,'animated',p_animated);
end $$;
revoke all on function public.rift_set_appearance(boolean,boolean) from public,anon,authenticated;
grant execute on function public.rift_set_appearance(boolean,boolean) to authenticated;
commit;
