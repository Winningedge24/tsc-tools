begin;
create table if not exists public.rush_csv_log (
 player uuid not null, stamp bigint not null, receipt jsonb not null, primary key(player,stamp)
);
alter table public.rush_csv_log enable row level security;
revoke all on public.rush_csv_log from public,anon,authenticated;
create or replace function public.signal_rush_csv(p_window jsonb default null,p_pick int default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 uid uuid:=auth.uid(); bars jsonb; marks int[]; t bigint; i int; j int;
 highs numeric[]; lows numeric[]; closes numeric[]; opens numeric[];
 trend int:=0; pivot int; avg9 numeric; level numeric; entry numeric; atbar int;
 outcome text:='none'; reward int; pool int; response jsonb; balance int;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 insert into public.rush_player(player) values(uid) on conflict do nothing;
 select credits into balance from public.rush_player where player=uid for update;
 if p_window is null then
   return (select jsonb_build_object('credits',balance,'reads',count(*),
    'hits',count(*) filter(where receipt->>'trend'=receipt->>'pick'),
    'wins',count(*) filter(where receipt->>'outcome'='win'),
    'losses',count(*) filter(where receipt->>'outcome'='loss'))
    from public.rush_csv_log where player=uid);
 end if;
 bars:=p_window->'bars'; t:=(p_window->>'time')::bigint;
 if p_pick is null or p_pick not in (-1,0,1) or jsonb_array_length(bars) is distinct from 48
   or t is null or t%300000<>0 or t>extract(epoch from now())*1000 then raise exception 'Invalid window'; end if;
 select receipt into response from public.rush_csv_log where player=uid and stamp=t;
 if found then return response||'{"repeat":true}'::jsonb; end if;
 for i in 1..48 loop
   opens[i]:=(bars->(i-1)->>0)::numeric; highs[i]:=(bars->(i-1)->>1)::numeric;
   lows[i]:=(bars->(i-1)->>2)::numeric; closes[i]:=(bars->(i-1)->>3)::numeric;
   if num_nulls(opens[i],highs[i],lows[i],closes[i])>0 or lows[i]<=0 or highs[i]>10000000
     or lows[i]>least(opens[i],closes[i]) or highs[i]<greatest(opens[i],closes[i]) then raise exception 'Invalid candle'; end if;
 end loop;
 select array_agg(v::int order by n) into marks from jsonb_array_elements_text(p_window->'marks') with ordinality a(v,n);
 if cardinality(marks) is distinct from 4 or marks[1]>=marks[2] or marks[3]>=marks[4] then raise exception 'Invalid swings'; end if;
 for i in 1..4 loop
   j:=marks[i];
   if j is null or j not between 2 and 35 or
     (i<=2 and highs[j]<greatest(highs[j-1],highs[j+1])) or
     (i>2 and lows[j]>least(lows[j-1],lows[j+1])) then raise exception 'Invalid pivot'; end if;
 end loop;
 if highs[marks[2]]>highs[marks[1]] and lows[marks[4]]>lows[marks[3]] then trend:=1;
 elsif highs[marks[2]]<highs[marks[1]] and lows[marks[4]]<lows[marks[3]] then trend:=-1; end if;
 pivot:=case when trend=1 then marks[4] else marks[2] end;
 for i in (pivot+1)..36 loop
   if (trend=1 and closes[i]<lows[pivot]) or (trend=-1 and closes[i]>highs[pivot]) then trend:=0; end if;
 end loop;
 avg9:=closes[1];
 for i in 2..48 loop
   if i>36 and trend<>0 and p_pick<>0 and entry is null then
     level:=round(avg9*4)/4;
     if (closes[i-1]-avg9)*p_pick>0 and (opens[i]-level)*p_pick>=0 and level between lows[i] and highs[i] then
       entry:=level;atbar:=i;outcome:='open';
     end if;
   end if;
   if entry is not null then
     if (case when p_pick=1 then entry-lows[i] else highs[i]-entry end)>=8 then outcome:='loss';exit;end if;
     if (case when p_pick=1 then highs[i]-entry else entry-lows[i] end)>=8 and (i>atbar or (closes[i]-entry)*p_pick>=8) then outcome:='win';exit;end if;
   end if;
   avg9:=avg9*0.8+closes[i]*0.2;
 end loop;
 select issued into pool from public.rush_supply where singleton for update;
 reward:=least(121626-pool,(p_pick=trend)::int+(outcome='win')::int);
 update public.rush_supply set issued=issued+reward where singleton;
 update public.rush_player set credits=credits+reward where player=uid;
 response:=jsonb_build_object('pick',p_pick,'trend',trend,'outcome',outcome,'entry',entry*4,'atbar',atbar,'reward',reward);
 insert into public.rush_csv_log values(uid,t,response);
 return response;
end $$;
revoke all on function public.signal_rush_csv(jsonb,int) from public,anon;
grant execute on function public.signal_rush_csv(jsonb,int) to authenticated;
commit;