-- Desktop MACD Pro Trainer credits RPC: idempotent whole-credit deltas synced with public.rush_player.
-- Fractional 1.5x streak payouts (.5 credits) are kept client-side as half chips and only whole
-- credits reach this function, so the integer rush_player.credits column is unchanged.
-- Run once in the Supabase SQL editor. Safe to rerun. Until applied, the game falls back to
-- the local shared credits wallet (same pattern as Hit or Fold and Confluence).
begin;

create table if not exists public.macd_trainer_credit_log (
  player uuid not null,
  round_id text not null,
  delta int not null,
  reason text not null,
  balance_after int not null,
  created_at timestamptz not null default now(),
  primary key (player, round_id)
);

alter table public.macd_trainer_credit_log enable row level security;
revoke all on public.macd_trainer_credit_log from public, anon, authenticated;

create or replace function public.macd_trainer_credit_delta(
  p_delta int,
  p_round_id text,
  p_reason text default 'macd-trainer'
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  uid uuid := auth.uid();
  rid text := left(btrim(coalesce(p_round_id, '')), 120);
  clean_reason text := left(btrim(coalesce(p_reason, 'macd-trainer')), 64);
  balance int;
  pool bigint;
  bank bigint;
  applied int := 0;
  penalty int := 0;
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  -- Largest single move: lose a 5-credit wager (-5), or win 5 x 3x Hot Streak (+15).
  if p_delta is null or p_delta < -5 or p_delta > 15 or p_delta = 0 then
    raise exception 'Invalid MACD Pro Trainer credit delta';
  end if;
  if rid = '' then
    raise exception 'round_id is required';
  end if;
  if clean_reason = '' then
    clean_reason := 'macd-trainer';
  end if;

  insert into public.rush_player(player) values (uid) on conflict do nothing;
  select credits into balance from public.rush_player where player = uid for update;

  if exists (select 1 from public.macd_trainer_credit_log where player = uid and round_id = rid) then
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
  insert into public.macd_trainer_credit_log(player, round_id, delta, reason, balance_after)
  values (uid, rid, applied, clean_reason, balance);

  return jsonb_build_object(
    'credits', balance,
    'delta', p_delta,
    'applied', applied,
    'repeat', false,
    'bank_returned', coalesce(bank, 0)
  );
end $$;

revoke all on function public.macd_trainer_credit_delta(int, text, text) from public, anon;
grant execute on function public.macd_trainer_credit_delta(int, text, text) to authenticated;

commit;
