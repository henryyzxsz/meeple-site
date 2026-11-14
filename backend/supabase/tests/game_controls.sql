-- Synthetic fixtures only, removed by rollback. Run after migration 008.
begin;
insert into auth.users(id) values ('9a220292-d8bf-46a7-ac56-8d988ce19d22');
insert into meeple_private.owners(account_id) values ('9a220292-d8bf-46a7-ac56-8d988ce19d22');
insert into meeple_private.market_days(index_symbol,market_date,storage_path,data_digest,published_at)
values('SPY','2000-01-03','tests/CONTROLS/SPY.json',repeat('e',64),now());
do $$
declare a uuid:='9a220292-d8bf-46a7-ac56-8d988ce19d22'; m uuid; g jsonb; r jsonb; v text; denied boolean:=false; n integer;
begin
  select id into m from meeple_private.market_days where storage_path='tests/CONTROLS/SPY.json';
  v:=public.meeple_active_strategy();
  if public.meeple_admin_status('9a220292-d8bf-46a7-ac56-8d988ce19d23')->>'isOwner'<>'false' then raise exception 'Non-owner saw admin status'; end if;
  begin perform public.meeple_approve_strategy('9a220292-d8bf-46a7-ac56-8d988ce19d23',v,'anything'); exception when others then denied:=true; end;
  if not denied then raise exception 'Non-owner activated strategy'; end if;
  g:=public.meeple_create_game(a,m,v,60::smallint,60::smallint,'{"competitiveEligible":false,"player":{"cash":11000},"meeple":{"cash":10000}}',60,gen_random_uuid());
  r:=public.meeple_finish_game((g->>'id')::uuid,11000,10000,true);
  if (r->>'saved')::boolean or exists(select 1 from public.meeple_daily_unlocks where account_id=a) then raise exception 'Estimated round counted or unlocked'; end if;
  g:=public.meeple_create_game(a,m,v,60::smallint,60::smallint,'{"competitiveEligible":true,"player":{"cash":11000,"trades":[{}]},"meeple":{"cash":10000,"trades":[]}}',60,gen_random_uuid());
  r:=public.meeple_finish_game((g->>'id')::uuid,11000,10000,true);
  if not (r->>'saved')::boolean then raise exception 'Practice consumed official attempt'; end if;
  update meeple_private.games set finished_at=now()-interval '91 days' where id=(g->>'id')::uuid;
  perform meeple_private.compact_game_history();
  if not (select (state->>'detailsExpired')::boolean from meeple_private.games where id=(g->>'id')::uuid) then raise exception 'Retention did not compact details'; end if;
  if not exists(select 1 from public.meeple_results where game_id=(g->>'id')::uuid) then raise exception 'Retention erased lifetime result'; end if;
  if has_function_privilege('authenticated','public.meeple_admin_status(uuid)','execute') or has_function_privilege('anon','public.meeple_my_history(timestamptz)','execute') then raise exception 'Access grant is too broad'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  if jsonb_array_length(public.meeple_my_history())<>1 then raise exception 'Owner history missing'; end if;
  perform set_config('request.jwt.claim.sub','9a220292-d8bf-46a7-ac56-8d988ce19d23',true);
  if jsonb_array_length(public.meeple_my_history())<>0 then raise exception 'History crossed account boundary'; end if;
end $$;
rollback;
