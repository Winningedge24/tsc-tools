-- Run once in the TSC Supabase SQL editor. Reruns preserve balances and supply.
begin;
create table if not exists public.rush_supply (
 singleton boolean primary key default true check (singleton),
 issued integer not null default 0 check (issued between 0 and 121626)
);
insert into public.rush_supply(singleton) values(true) on conflict do nothing;
create table if not exists public.rush_player (
 player uuid primary key, credits int default 0, reads int default 0, hits int default 0,
 wins int default 0, losses int default 0, streak int default 0, best int default 0,
 score bigint default 0, ticket uuid, prices int[], trend int, started timestamptz,
 last_ticket uuid, receipt jsonb
);
alter table public.rush_supply enable row level security;
alter table public.rush_player enable row level security;
revoke all on public.rush_supply,public.rush_player from public,anon,authenticated;

create or replace function public.signal_rush(p_ticket uuid default null,p_pick integer default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog,public as $$
declare
 uid uuid := auth.uid();
 rec public.rush_player%rowtype;
 path int[]; direction int; i int; phase float8; drift float8;
 avg9 float8; prev float8; level int; entry int; atbar int;
 high_price int; low_price int; outcome text := 'none'; reward int; pool int;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 insert into public.rush_player(player) values(uid) on conflict do nothing;
 select * into rec from public.rush_player where player=uid for update;
 if p_ticket is null then
   if rec.ticket is null then
     direction := floor(random()*3)::int-1;
     phase := random()*6;
     drift := 4+random()*3;
     path := array[]::int[];
     for i in 1..36 loop
       path := array_append(path,round(85600+direction*drift*i+27*sin(i*0.61+phase)+random()*16-8)::int);
     end loop;
     for i in 37..48 loop
       path := array_append(path,path[i-1]+round(random()*56-28+direction*2)::int);
     end loop;
     update public.rush_player set ticket=gen_random_uuid(),prices=path,trend=direction,started=clock_timestamp()
       where player=uid returning * into rec;
   end if;
   return (to_jsonb(rec)-array['trend','prices','receipt','last_ticket','player','started']) ||
     jsonb_build_object('prices',rec.prices[1:36]);
 end if;
 if rec.last_ticket=p_ticket then return rec.receipt; end if;
 if rec.ticket is distinct from p_ticket or p_pick is null or p_pick not in (-1,0,1) then raise exception 'Invalid chart'; end if;
 if clock_timestamp()<rec.started+interval '1 second' then raise exception 'Try again'; end if;
 path:=rec.prices;
 avg9:=path[1];
 for i in 2..48 loop
   prev:=avg9;
   avg9:=0.8*prev+0.2*path[i];
   if i<=36 or p_pick=0 or rec.trend=0 then continue; end if;
   high_price:=greatest(path[i-1],path[i])+4;
   low_price:=least(path[i-1],path[i])-4;
   if entry is null then
     level:=round(prev)::int;
     if (path[i-1]-prev)*p_pick<=0 or level not between low_price and high_price then continue; end if;
     entry:=level; atbar:=i; outcome:='open';
   end if;
   if (case when p_pick=1 then entry-low_price else high_price-entry end)>=32 then outcome:='loss'; exit; end if;
   if (case when p_pick=1 then high_price-entry else entry-low_price end)>=32
     and (i>atbar or (path[i]-entry)*p_pick>=32) then outcome:='win'; exit; end if;
 end loop;
 reward:=(p_pick=rec.trend)::int+(outcome='win')::int;
 select issued into pool from public.rush_supply where singleton for update;
 reward:=least(reward,121626-pool);
 update public.rush_supply set issued=issued+reward where singleton;
 update public.rush_player set credits=credits+reward,reads=reads+1,hits=hits+(p_pick=trend)::int,
   wins=wins+(outcome='win')::int,losses=losses+(outcome='loss')::int,
   streak=case when p_pick=trend then streak+1 else 0 end,
   best=greatest(best,case when p_pick=trend then streak+1 else 0 end),
   score=score+100*(p_pick=trend)::int+50*(outcome='win')::int,
   last_ticket=ticket,ticket=null,receipt=jsonb_build_object('prices',path,'trend',trend,'reward',reward,
   'outcome',outcome,'entry',entry,'atbar',atbar,'pick',p_pick)
   where player=uid returning * into rec;
 return rec.receipt;
end $$;
revoke all on function public.signal_rush(uuid,integer) from public,anon;
grant execute on function public.signal_rush(uuid,integer) to authenticated;
commit;