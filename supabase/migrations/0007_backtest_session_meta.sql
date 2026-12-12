-- Optional metadata columns for public.backtest_sessions.
-- Run once in the Supabase SQL editor, after 0006. The app does not
-- apply this file. Listing still works without it: the browser reads
-- id, name, and tiny data->> fields, and downloads data for one session
-- only when that session is opened.
-- Generated columns stay in sync with data, including rows saved before
-- this migration. They are not written by the client.

alter table public.backtest_sessions
  add column if not exists symbol text generated always as (data->>'symbol') stored,
  add column if not exists status text generated always as (data->>'status') stored,
  add column if not exists trade_count integer generated always as (
    case
      when coalesce(data->>'tradeCount', '') ~ '^[0-9]+$' then (data->>'tradeCount')::integer
      when coalesce(data#>>'{summary,trades}', '') ~ '^[0-9]+$' then (data#>>'{summary,trades}')::integer
      else null
    end
  ) stored,
  add column if not exists account_count integer generated always as (
    case
      when coalesce(data->>'accountCount', '') ~ '^[0-9]+$' then (data->>'accountCount')::integer
      else null
    end
  ) stored,
  add column if not exists total_spent numeric generated always as (
    case
      when coalesce(data->>'totalSpent', '') ~ '^[0-9]+(\.[0-9]+)?$' then (data->>'totalSpent')::numeric
      else null
    end
  ) stored;

comment on column public.backtest_sessions.symbol is
  'Session symbol copied from data for list queries. Bars stay out of this column.';
