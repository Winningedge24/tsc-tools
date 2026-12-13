-- Optional avatar border and Backtesting Replay time on public.profiles.
-- Run once after 0007. The dashboard keeps both values in this browser
-- (tsc-profile-v1 and tsc-replay-active-v1) when these columns are missing.
-- A missing column must not block display_name and bio.

alter table public.profiles
  add column if not exists avatar_border text not null default 'default';

alter table public.profiles
  add column if not exists replay_seconds integer not null default 0;

alter table public.profiles
  drop constraint if exists profiles_avatar_border_known;

alter table public.profiles
  add constraint profiles_avatar_border_known
  check (avatar_border in (
    'default',
    'course-starter',
    'academy-scholar',
    'replay-apprentice',
    'replay-grinder',
    'journal-disciplined',
    'consistent-trader'
  ));

alter table public.profiles
  drop constraint if exists profiles_replay_seconds_range;

alter table public.profiles
  add constraint profiles_replay_seconds_range
  check (replay_seconds >= 0 and replay_seconds <= 100000000);

comment on column public.profiles.avatar_border is
  'Unlockable avatar ring chosen on the dashboard. Unknown values are ignored by the client.';

comment on column public.profiles.replay_seconds is
  'Active seconds on Backtesting Replay. The client keeps the higher of this browser and the cloud.';
