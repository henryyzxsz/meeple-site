-- All fixtures are temporary and rolled back in this transaction.
begin;
-- Synthetic catalog only; no market-file contents or user trade logs.
insert into meeple_private.market_days(index_symbol,market_date,storage_path,data_digest,published_at)
values ('SPY','2000-01-03','tests/FIXTURE/SPY.json',repeat('a',64),now()),
       ('QQQ','2000-01-03','tests/FIXTURE/QQQ.json',repeat('b',64),now()),
       ('IWM','2000-01-03','tests/FIXTURE/IWM.json',repeat('c',64),now());
insert into auth.users(id) values('9a220292-d8bf-46a7-ac56-8d988ce19d12');
do $$
declare
  a uuid := '9a220292-d8bf-46a7-ac56-8d988ce19d12';
  command uuid := '33333333-3333-4333-8333-333333333333';
  order_command uuid := '44444444-4444-4444-8444-444444444444';
  m uuid; g jsonb; duplicate jsonb; r jsonb; state jsonb;
  denied boolean := false;
begin
  select id into m from meeple_private.market_days where index_symbol='SPY' order by published_at desc limit 1;
  state := '{"player":{"cash":10000},"meeple":{"cash":10000}}'::jsonb;
  g := public.meeple_create_game(a,m,'meeple-game-active-v2',60::smallint,60::smallint,state,60,command);
  duplicate := public.meeple_create_game(a,m,'meeple-game-active-v2',60::smallint,60::smallint,state,60,command);
  if g->>'id' <> duplicate->>'id' then raise exception 'Start not idempotent'; end if;
  if public.meeple_load_game('9a220292-d8bf-46a7-ac56-8d988ce19d13',(g->>'id')::uuid) is not null then raise exception 'Ownership isolation failed'; end if;
  r := public.meeple_commit_game(a,(g->>'id')::uuid,0,order_command,state,true,'active','{}');
  r := public.meeple_commit_game(a,(g->>'id')::uuid,0,order_command,state,true,'active','{}');
  if (select revision from meeple_private.games where id=(g->>'id')::uuid) <> 1 then raise exception 'Duplicate order applied twice'; end if;
  begin
    perform public.meeple_commit_game(a,(g->>'id')::uuid,0,null,state,false,'active','{}');
  exception when others then denied := true;
  end;
  if not denied then raise exception 'Stale revision accepted'; end if;
  -- Recorded close occurred before the one-hour idle deadline.
  update meeple_private.games set last_trade_at=now()-interval '2 hours',replay_close_at=now()-interval '90 minutes' where id=(g->>'id')::uuid;
  r := public.meeple_commit_game(a,(g->>'id')::uuid,1,null,state,false,'finished','{}');
  if (r#>>'{savedResult,saved}')::boolean is distinct from true then raise exception 'Completed day was incorrectly timed out'; end if;
  if has_function_privilege('authenticated','public.meeple_commit_game(uuid,uuid,bigint,uuid,jsonb,boolean,text,jsonb)','execute') then raise exception 'Player can forge game state'; end if;
  if has_function_privilege('anon','public.meeple_load_market(text)','execute') then raise exception 'Guest can load private market'; end if;
end $$;
rollback;
