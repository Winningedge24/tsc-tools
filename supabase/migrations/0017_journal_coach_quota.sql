-- Reserve AI calls atomically before calling the provider. No journal content is stored.
create table if not exists public.journal_coach_usage (
  day date not null,
  user_id uuid not null,
  calls integer not null default 0 check (calls >= 0),
  primary key (day, user_id)
);
alter table public.journal_coach_usage enable row level security;
revoke all on public.journal_coach_usage from anon, authenticated;
create or replace function public.reserve_journal_coach_call(p_user uuid, p_user_limit integer, p_global_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'UTC')::date;
  used integer;
  total bigint;
begin
  if p_user is null or p_user_limit < 1 or p_global_limit < 1 then return false; end if;
  -- Serialize requests for the same UTC day to enforce a true global cap.
  perform pg_catalog.pg_advisory_xact_lock(617352, (d - date '2000-01-01')::integer);
  select coalesce(sum(calls),0) into total from public.journal_coach_usage where day = d;
  if total >= p_global_limit then return false; end if;
  select calls into used from public.journal_coach_usage where day = d and user_id = p_user;
  if coalesce(used,0) >= p_user_limit then return false; end if;
  insert into public.journal_coach_usage(day,user_id,calls) values(d,p_user,1)
  on conflict (day,user_id) do update set calls = public.journal_coach_usage.calls + 1;
  return true;
end;
$$;
revoke execute on function public.reserve_journal_coach_call(uuid,integer,integer) from public, anon, authenticated;
grant execute on function public.reserve_journal_coach_call(uuid,integer,integer) to service_role;
