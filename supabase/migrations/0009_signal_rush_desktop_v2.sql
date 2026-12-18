-- Desktop Signal Rush v2: manual TP/SL and a 5-credit penalty for a wrong read.
-- Run once in the Supabase SQL editor for project uerrtweedpjnputjvjub. Safe to rerun.
-- Adds public.signal_rush_csv_v2. The original signal_rush_csv (web/mobile) is unchanged.
begin;
alter table public.rush_supply add column if not exists returned bigint not null default 0;

create table if not exists public.rush_csv_v2_log (
 player uuid not null,
 stamp bigint not null,
 receipt jsonb not null,
 primary key (player, stamp)
);
alter table public.rush_csv_v2_log enable row level security;
revoke all on public.rush_csv_v2_log from public, anon, authenticated;

create or replace function public.signal_rush_csv_v2(
 p_window jsonb default null,
 p_pick int default null,
 p_tp numeric default 8,
 p_sl numeric default 8
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
 uid uuid := auth.uid();
 bars jsonb; marks int[]; t bigint; i int; j int;
 highs numeric[]; lows numeric[]; closes numeric[]; opens numeric[];
 trend int := 0; pivot int; avg9 numeric; level numeric; entry numeric; atbar int;
 outcome text := 'none'; reward int; penalty int := 0; pool int; response jsonb; balance int;
 tp numeric; sl numeric; bank bigint;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 insert into public.rush_player(player) values (uid) on conflict do nothing;
 select credits into balance from public.rush_player where player = uid for update;

 if p_window is null then
   select coalesce(returned, 0) into bank from public.rush_supply where singleton;
   return (select jsonb_build_object(
     'credits', balance,
     'bank_returned', bank,
     'reads', count(*),
     'hits', count(*) filter (where receipt->>'trend' = receipt->>'pick'),
     'wins', count(*) filter (where receipt->>'outcome' = 'win'),
     'losses', count(*) filter (where receipt->>'outcome' = 'loss'))
     from (
       select receipt from public.rush_csv_log where player = uid
       union all
       select v.receipt from public.rush_csv_v2_log v
        where v.player = uid
          and not exists (select 1 from public.rush_csv_log l where l.player = uid and l.stamp = v.stamp)
     ) scored);
 end if;

 tp := coalesce(p_tp, 8); sl := coalesce(p_sl, 8);
 if tp < 0.25 or tp > 500 or sl < 0.25 or sl > 500 or tp * 4 <> round(tp * 4) or sl * 4 <> round(sl * 4) then
   raise exception 'Invalid TP/SL';
 end if;

 bars := p_window->'bars'; t := (p_window->>'time')::bigint;
 if p_pick is null or p_pick not in (-1, 0, 1) or jsonb_array_length(bars) is distinct from 48
   or t is null or t % 300000 <> 0 or t > extract(epoch from now()) * 1000 then
   raise exception 'Invalid window';
 end if;

 -- A chart scored before (either version) is a replay: return it without changing credits.
 select receipt into response from public.rush_csv_v2_log where player = uid and stamp = t;
 if found then return response || '{"repeat":true}'::jsonb; end if;
 select receipt into response from public.rush_csv_log where player = uid and stamp = t;
 if found then return response || '{"repeat":true}'::jsonb; end if;

 for i in 1..48 loop
   opens[i] := (bars->(i-1)->>0)::numeric; highs[i] := (bars->(i-1)->>1)::numeric;
   lows[i] := (bars->(i-1)->>2)::numeric; closes[i] := (bars->(i-1)->>3)::numeric;
   if num_nulls(opens[i], highs[i], lows[i], closes[i]) > 0 or lows[i] <= 0 or highs[i] > 10000000
     or lows[i] > least(opens[i], closes[i]) or highs[i] < greatest(opens[i], closes[i]) then
     raise exception 'Invalid candle';
   end if;
 end loop;
 select array_agg(v::int order by n) into marks from jsonb_array_elements_text(p_window->'marks') with ordinality a(v, n);
 if cardinality(marks) is distinct from 4 or marks[1] >= marks[2] or marks[3] >= marks[4] then raise exception 'Invalid swings'; end if;
 for i in 1..4 loop
   j := marks[i];
   if j is null or j not between 2 and 35 or
     (i <= 2 and highs[j] < greatest(highs[j-1], highs[j+1])) or
     (i > 2 and lows[j] > least(lows[j-1], lows[j+1])) then raise exception 'Invalid pivot'; end if;
 end loop;
 if highs[marks[2]] > highs[marks[1]] and lows[marks[4]] > lows[marks[3]] then trend := 1;
 elsif highs[marks[2]] < highs[marks[1]] and lows[marks[4]] < lows[marks[3]] then trend := -1; end if;
 pivot := case when trend = 1 then marks[4] else marks[2] end;
 for i in (pivot+1)..36 loop
   if (trend = 1 and closes[i] < lows[pivot]) or (trend = -1 and closes[i] > highs[pivot]) then trend := 0; end if;
 end loop;
 avg9 := closes[1];
 for i in 2..48 loop
   if i > 36 and trend <> 0 and p_pick <> 0 and entry is null then
     level := round(avg9*4)/4;
     if (closes[i-1]-avg9)*p_pick > 0 and (opens[i]-level)*p_pick >= 0 and level between lows[i] and highs[i] then
       entry := level; atbar := i; outcome := 'open';
     end if;
   end if;
   if entry is not null then
     if (case when p_pick = 1 then entry - lows[i] else highs[i] - entry end) >= sl then outcome := 'loss'; exit; end if;
     if (case when p_pick = 1 then highs[i] - entry else entry - lows[i] end) >= tp
        and (i > atbar or (closes[i] - entry) * p_pick >= tp) then outcome := 'win'; exit; end if;
   end if;
   avg9 := avg9*0.8 + closes[i]*0.2;
 end loop;

 select issued into pool from public.rush_supply where singleton for update;
 reward := least(121626 - pool, (p_pick = trend)::int + (outcome = 'win')::int);
 update public.rush_supply set issued = issued + reward where singleton;
 balance := balance + reward;

 if p_pick <> trend then
   penalty := least(5, greatest(balance, 0));
   balance := balance - penalty;
   -- Return exactly what was deducted to the global coin bank.
   update public.rush_supply
      set issued = greatest(issued - penalty, 0), returned = coalesce(returned, 0) + penalty
    where singleton;
 end if;
 update public.rush_player set credits = balance where player = uid;

 response := jsonb_build_object('pick', p_pick, 'trend', trend, 'outcome', outcome,
   'entry', entry*4, 'atbar', atbar, 'reward', reward, 'penalty', penalty,
   'credits', balance, 'tp', tp, 'sl', sl);
 insert into public.rush_csv_v2_log values (uid, t, response);
 -- Keep the original log in step so older clients also treat this chart as scored.
 insert into public.rush_csv_log values (uid, t, response) on conflict do nothing;
 return response;
end $$;
revoke all on function public.signal_rush_csv_v2(jsonb, int, numeric, numeric) from public, anon;
grant execute on function public.signal_rush_csv_v2(jsonb, int, numeric, numeric) to authenticated;
commit;

-- Signal Rush leaderboard (desktop). Returns only public fields: rank, trader display
-- name, credits, wins, decided trades and win rate, plus a "me" flag for the caller.
-- No emails, user ids or other private data are returned. Safe to rerun.
begin;
create or replace function public.signal_rush_leaderboard(p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
 uid uuid := auth.uid();
 lim int := least(greatest(coalesce(p_limit, 25), 1), 100);
 scored_sql text := '';
 names_sql text := 'null::text';
 rows jsonb;
begin
 if to_regclass('public.rush_player') is null then
   return jsonb_build_object('rows', '[]'::jsonb, 'signed_in', uid is not null);
 end if;
 if to_regclass('public.rush_csv_log') is not null then
   scored_sql := 'select l.player, l.stamp, l.receipt from public.rush_csv_log l';
 end if;
 if to_regclass('public.rush_csv_v2_log') is not null then
   scored_sql := scored_sql || case when scored_sql = '' then '' else ' union all ' end
     || 'select v.player, v.stamp, v.receipt from public.rush_csv_v2_log v'
     || case when to_regclass('public.rush_csv_log') is not null then
          ' where not exists (select 1 from public.rush_csv_log l where l.player = v.player and l.stamp = v.stamp)'
        else '' end;
 end if;
 if scored_sql = '' then
   scored_sql := 'select null::uuid as player, null::bigint as stamp, null::jsonb as receipt where false';
 end if;
 if to_regclass('public.profiles') is not null then
   names_sql := '(select nullif(btrim(pr.display_name), '''') from public.profiles pr where pr.user_id = r.player)';
 end if;

 execute format($q$
   with scored as (%s),
   tally as (
     select player,
            count(*) filter (where receipt->>'outcome' = 'win') as wins,
            count(*) filter (where receipt->>'outcome' in ('win', 'loss')) as decided
       from scored group by player
   ), ranked as (
     select p.player,
            greatest(coalesce(p.credits, 0), 0) as credits,
            coalesce(t.wins, 0) as wins,
            coalesce(t.decided, 0) as decided,
            rank() over (order by greatest(coalesce(p.credits, 0), 0) desc,
                                  coalesce(t.wins, 0) desc, p.player) as rnk
       from public.rush_player p
       left join tally t on t.player = p.player
   ), named as (
     select r.*, %s as display_name from ranked r
   ), shown as (
     select * from named where rnk <= $2 or player = $1
   )
   select coalesce(jsonb_agg(jsonb_build_object(
            'rank', n.rnk,
            'name', coalesce(n.display_name, 'Trader ' || upper(substr(md5(n.player::text), 1, 4))),
            'credits', n.credits,
            'wins', n.wins,
            'trades', n.decided,
            'win_rate', case when n.decided > 0 then round(100.0 * n.wins / n.decided, 1) end,
            'me', coalesce(n.player = $1, false)
          ) order by n.rnk), '[]'::jsonb)
     from shown n
 $q$, scored_sql, names_sql) into rows using uid, lim;
 return jsonb_build_object('rows', rows, 'signed_in', uid is not null);
end $$;
revoke all on function public.signal_rush_leaderboard(int) from public;
grant execute on function public.signal_rush_leaderboard(int) to anon, authenticated;
commit;
