-- The Rift: lower the Founders retrieval cost from 100 to 30 earned credits.
-- Apply after 0011-0015. Additive: only changes the server-side drop price.
-- The draw RPC (rift_draw) already charges and checks rift_drop.price, so no
-- function changes are needed. Existing ownership and credits are untouched.
begin;

update public.rift_drop set price = 30 where id = 'founders';

commit;
