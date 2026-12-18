-- Desktop Confluence credits RPC: idempotent credit deltas (-5, +1, +2) synced with public.rush_player.
-- Run once in the Supabase SQL editor for project uerrtweedpjnputjvjub. Safe to rerun.
begin;

create table if not exists public.confluence_credit_log (
  player uuid not null,
  round_id text not null,
  delta int not null,
  reason text not null,
  balance_after int not null,
  created_at timestamptz not null default now(),
  primary key (player, round_id)
);

alter table public.confluence_credit_log enable row level security;
revoke all on public.confluence_credit_log from public, anon, authenticated;

create or replace function public.confluence_credit_delta(
  p_delta int,
  p_reason text default 'confluence',
  p_round_id text default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  uid uuid := auth.uid();
  rid text := left(btrim(coalesce(p_round_id, '')), 120);
  clean_reason text := left(btrim(coalesce(p_reason, 'confluence')), 64);
  balance int;
  pool bigint;
  bank bigint;
  applied int := 0;
  penalty int := 0;
  existing_delta int;
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  if p_delta not in (-5, 1, 2) then
    raise exception 'Invalid Confluence credit delta';
  end if;
  if rid = '' then
    raise exception 'round_id is required';
  end if;
  if clean_reason = '' then
    clean_reason := 'confluence';
  end if;

  insert into public.rush_player(player) values (uid) on conflict do nothing;
  select credits into balance from public.rush_player where player = uid for update;

  select delta into existing_delta
    from public.confluence_credit_log
   where player = uid and round_id = rid;
  if found then
    select coalesce(returned, 0) into bank from public.rush_supply where singleton;
    return jsonb_build_object(
      'credits', balance,
      'delta', p_delta,
      'applied', 0,
      'repeat', true,
      'bank_returned', coalesce(bank, 0)
    );
  end if;

  select issued, coalesce(returned, 0) into pool, bank
    from public.rush_supply
   where singleton
   for update;

  if p_delta > 0 then
    applied := least(greatest(121626 - coalesce(pool, 0), 0), p_delta)::int;
    update public.rush_supply
       set issued = issued + applied
     where singleton;
    balance := greatest(balance, 0) + applied;
  else
    penalty := least(abs(p_delta), greatest(balance, 0));
    applied := -penalty;
    balance := greatest(balance - penalty, 0);
    update public.rush_supply
       set issued = greatest(issued - penalty, 0),
           returned = coalesce(returned, 0) + penalty
     where singleton;
    bank := coalesce(bank, 0) + penalty;
  end if;

  update public.rush_player set credits = balance where player = uid;

  insert into public.confluence_credit_log(player, round_id, delta, reason, balance_after)
  values (uid, rid, applied, clean_reason, balance);

  return jsonb_build_object(
    'credits', balance,
    'delta', p_delta,
    'applied', applied,
    'repeat', false,
    'bank_returned', coalesce(bank, 0)
  );
end $$;

revoke all on function public.confluence_credit_delta(int, text, text) from public, anon;
grant execute on function public.confluence_credit_delta(int, text, text) to authenticated;

commit;
