-- Execute only against a disposable Supabase test project after all migrations.
-- Rolls back every fixture; never intentionally run on production.
begin;
do $$
declare
 a uuid:='11111111-aaaa-4000-8000-111111111111';
 b uuid:='22222222-bbbb-4000-8000-222222222222';
 c uuid:='33333333-cccc-4000-8000-333333333333';
 request uuid:='44444444-dddd-4000-8000-444444444444';
 first_receipt jsonb;
 retry_receipt jsonb;
 state jsonb;
 failed boolean;
begin
 if exists(select 1 from public.rift_ownership) then raise exception 'Use an empty test database'; end if;
 -- 0016 lowers the Founders retrieval cost to 30 earned credits.
 if (select price from public.rift_drop where id='founders')<>30 then raise exception 'rift cost is not 30'; end if;
 update public.rift_drop set enabled=true where id='founders';
 update public.rift_catalog set published=(id='cosmic-huss');
 insert into public.rush_player(player,credits) values(a,60),(b,30),(c,29) on conflict(player) do update set credits=excluded.credits;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 first_receipt:=public.rift_draw(request);
 if first_receipt->'item'->>'id'<>'cosmic-huss' or (first_receipt->>'credits')::int<>30 then raise exception 'wrong claim'; end if;
 retry_receipt:=public.rift_draw(request);
 if retry_receipt->'item'->>'ownership_id'<>first_receipt->'item'->>'ownership_id' or (retry_receipt->>'credits')::int<>30 then raise exception 'retry charged twice'; end if;
 state:=public.rift_equip('cosmic-huss');
 if state->'equipped'->>'id' is distinct from 'cosmic-huss' then raise exception 'equip sync failed'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 failed:=false;
 begin perform public.rift_draw(gen_random_uuid()); exception when raise_exception then failed:=true; end;
 if not failed then raise exception 'duplicate award'; end if;
 if (select credits from public.rush_player where player=b)<>30 then raise exception 'sold-out draw charged'; end if;
 failed:=false;
 begin perform public.rift_equip('cosmic-huss'); exception when raise_exception then failed:=true; end;
 if not failed then raise exception 'unowned item equipped'; end if;
 state:=public.rift_state();
 if jsonb_array_length(state->'inventory')<>0 or state->'equipped'<>'null'::jsonb then raise exception 'account data leak'; end if;
 update public.rift_catalog set published=true where id='sakura';
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
 failed:=false;
 begin perform public.rift_draw(gen_random_uuid()); exception when raise_exception then failed:=true; end;
 if not failed or (select credits from public.rush_player where player=c)<>99 then raise exception 'insufficient credit handling failed'; end if;
 if has_table_privilege('authenticated','public.rift_ownership','INSERT') then raise exception 'unsafe table grant'; end if;
 if has_function_privilege('anon','public.rift_draw(uuid)','EXECUTE') then raise exception 'anon may draw'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 -- Preference writes must not affect ownership, credits or other accounts.
 update public.rift_catalog set published=(id='liquidated');
 first_receipt:=public.rift_draw(gen_random_uuid());
 if first_receipt->'item'->>'id'<>'liquidated' then raise exception 'wrong liquidated claim'; end if;
 state:=public.rift_equip('liquidated');
 if state->'appearance' is distinct from '{"premium":true,"animated":true}'::jsonb then raise exception 'wrong defaults'; end if;
 perform public.rift_set_appearance(false,false);
 if public.rift_state()->'appearance' is distinct from '{"premium":false,"animated":false}'::jsonb then raise exception 'preferences not synced'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
 failed:=false;
 begin perform public.rift_set_appearance(true,true); exception when raise_exception then failed:=true; end;
 if not failed then raise exception 'unowned preference write'; end if;
 if public.rift_state()->'appearance' is distinct from '{"premium":true,"animated":true}'::jsonb then raise exception 'preferences leaked'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 if public.rift_equip('liquidated')->'appearance' is distinct from '{"premium":false,"animated":false}'::jsonb then raise exception 'preferences did not survive equip'; end if;
 -- Separate preference rows for each equipped founder skin.
 state:=public.rift_equip('cosmic-huss');
 if state->'appearance' is distinct from '{"premium":true,"animated":true}'::jsonb then raise exception 'preferences crossed skins'; end if;
 perform public.rift_set_appearance(false,true);
 if public.rift_state()->'appearance' is distinct from '{"premium":false,"animated":true}'::jsonb then raise exception 'founder preference write failed'; end if;
 if public.rift_equip('liquidated')->'appearance' is distinct from '{"premium":false,"animated":false}'::jsonb then raise exception 'liquidated preferences changed'; end if;
 if public.rift_equip('cosmic-huss')->'appearance' is distinct from '{"premium":false,"animated":true}'::jsonb then raise exception 'founder preferences not retained'; end if;
 if (select name from public.rift_catalog where id='starlight-muse') <> 'Waifu' then raise exception 'waifu display name not updated'; end if;
 state:=public.rift_equip(null);
 if state->'equipped'<>'null'::jsonb then raise exception 'unequip failed'; end if;
end $$;
rollback;
