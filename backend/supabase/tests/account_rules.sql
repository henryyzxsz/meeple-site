-- A transaction-only fixture. ROLLBACK removes the test account and game rows.
begin;
-- Synthetic catalog only; no market-file contents or user trade logs.
insert into meeple_private.market_days(index_symbol,market_date,storage_path,data_digest,published_at)
values ('SPY','2000-01-03','tests/FIXTURE/SPY.json',repeat('a',64),now()),
       ('QQQ','2000-01-03','tests/FIXTURE/QQQ.json',repeat('b',64),now()),
       ('IWM','2000-01-03','tests/FIXTURE/IWM.json',repeat('c',64),now());
insert into auth.users(id) values('9a220292-d8bf-46a7-ac56-8d988ce19d12');
insert into meeple_private.strategy_versions(id,code_digest) values('sql-verification-only','test');
insert into meeple_private.games(id,account_id,index_symbol,market_day_id,strategy_version,speed,opening_window_minutes)
select '42aa4952-b900-4de2-86e9-b2d3718b1aa1','9a220292-d8bf-46a7-ac56-8d988ce19d12','SPY',id,'sql-verification-only',5,30
from meeple_private.market_days where index_symbol='SPY' order by published_at desc limit 1;
insert into meeple_private.games(id,account_id,index_symbol,market_day_id,strategy_version,speed,opening_window_minutes)
select '42aa4952-b900-4de2-86e9-b2d3718b1aa2','9a220292-d8bf-46a7-ac56-8d988ce19d12','SPY',id,'sql-verification-only',5,30
from meeple_private.market_days where index_symbol='SPY' order by published_at desc limit 1;
do $$
declare first_result jsonb; practice_result jsonb;
begin
  first_result := public.meeple_finish_game('42aa4952-b900-4de2-86e9-b2d3718b1aa1',11000,10500,true);
  practice_result := public.meeple_finish_game('42aa4952-b900-4de2-86e9-b2d3718b1aa2',12000,10500,true);
  if (first_result->>'saved')::boolean is distinct from true then raise exception 'First result was not saved'; end if;
  if (practice_result->>'saved')::boolean is distinct from false then raise exception 'Practice overwrote saved result'; end if;
  if has_function_privilege('authenticated','public.meeple_finish_game(uuid,numeric,numeric,boolean)','execute') then raise exception 'Players can forge scores'; end if;
  if has_function_privilege('anon','public.meeple_catalog()','execute') then raise exception 'Guest can access full catalog'; end if;
end $$;
select set_config('request.jwt.claim.sub','9a220292-d8bf-46a7-ac56-8d988ce19d12',true);
set local role authenticated;
do $$
declare summary jsonb; catalog jsonb;
begin
  summary := public.meeple_my_summary();
  catalog := public.meeple_catalog();
  if (summary#>>'{lifetime,games}')::integer <> 1 then raise exception 'Wrong saved result count'; end if;
  if (summary#>>'{lifetime,wins}')::integer <> 1 then raise exception 'Wrong win count'; end if;
  if summary->'unlockedIndexes' <> '["SPY"]'::jsonb then raise exception 'Wrong index unlock'; end if;
  if jsonb_array_length(catalog) <> 3 then raise exception 'Index catalog incomplete'; end if;
end $$;
-- Changing identity must not expose the first account's results.
select set_config('request.jwt.claim.sub','9a220292-d8bf-46a7-ac56-8d988ce19d13',true);
do $$
begin
  if (public.meeple_my_summary()#>>'{lifetime,games}')::integer <> 0 then raise exception 'Account privacy failed'; end if;
end $$;
rollback;
