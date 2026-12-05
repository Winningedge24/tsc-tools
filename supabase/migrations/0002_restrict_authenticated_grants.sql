-- Match the grants applied on the live project.
-- Drop every privilege authenticated inherited from default privileges,
-- then give back only the four row operations Row Level Security allows.

revoke all on table public.trades from authenticated;
revoke all on table public.daily_notes from authenticated;
revoke all on table public.user_settings from authenticated;

grant select, insert, update, delete on table public.trades to authenticated;
grant select, insert, update, delete on table public.daily_notes to authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;
