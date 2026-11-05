begin;
alter table meeple_private.games add column if not exists replay_close_at timestamptz;
alter table meeple_private.games add column if not exists start_command uuid;
create unique index if not exists game_start_once on meeple_private.games(account_id,start_command) where start_command is not null;
create table if not exists meeple_private.game_commands (
  game_id uuid not null references meeple_private.games(id) on delete cascade,
  command_id uuid not null,
  response jsonb not null,
  primary key(game_id,command_id)
);
alter table meeple_private.game_commands enable row level security;
grant all on meeple_private.game_commands to service_role;

create or replace function public.meeple_load_market(p_index text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(d) from meeple_private.market_days d
  where index_symbol = p_index and published_at is not null
  order by market_date desc,published_at desc limit 1;
$$;
create or replace function public.meeple_create_game(p_account uuid,p_day uuid,p_strategy text,p_speed smallint,p_window smallint,p_state jsonb,p_close_seconds numeric,p_command uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g meeple_private.games%rowtype; m meeple_private.market_days%rowtype;
begin
  select * into m from meeple_private.market_days where id=p_day and published_at is not null;
  if not found then raise exception 'Market day unavailable'; end if;
  if not exists(select 1 from meeple_private.strategy_versions where id=p_strategy and active) then raise exception 'Strategy unavailable'; end if;
  if p_close_seconds is null or p_close_seconds <= 0 or p_close_seconds > 86400 then raise exception 'Invalid replay duration'; end if;
  -- Leaving an unfinished game resets it. Only one run is active per account.
  perform pg_advisory_xact_lock(hashtextextended(p_account::text,0));
  select * into g from meeple_private.games where account_id=p_account and start_command=p_command;
  if found then return to_jsonb(g); end if;
  update meeple_private.games set status='abandoned',finished_at=clock_timestamp() where account_id=p_account and status='active';
  insert into meeple_private.games(account_id,index_symbol,market_day_id,strategy_version,speed,opening_window_minutes,state,replay_close_at,start_command)
  values(p_account,m.index_symbol,p_day,p_strategy,p_speed,p_window,p_state,now() + p_close_seconds * interval '1 second',p_command) returning * into g;
  return to_jsonb(g);
end;
$$;
create or replace function public.meeple_load_game(p_account uuid,p_game uuid,p_command uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(g) || jsonb_build_object('receipt',(select c.response from meeple_private.game_commands c where c.game_id=g.id and c.command_id=p_command))
  from meeple_private.games g where g.id=p_game and g.account_id=p_account;
$$;

-- A compare-and-save transaction prevents concurrent requests and retries
-- from applying an order or completed result twice.
create or replace function public.meeple_commit_game(p_account uuid,p_game uuid,p_revision bigint,p_command uuid,p_state jsonb,p_traded boolean,p_end text,p_response jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g meeple_private.games%rowtype; receipt jsonb; result jsonb; final_response jsonb;
begin
  select * into g from meeple_private.games where id=p_game and account_id=p_account for update;
  if not found then raise exception 'Game unavailable'; end if;
  if p_command is not null then
    select response into receipt from meeple_private.game_commands where game_id=p_game and command_id=p_command;
    if found then return receipt; end if;
  end if;
  if g.status <> 'active' or g.revision <> p_revision then raise exception 'Game changed; retry the request'; end if;
  if p_end not in ('active','finished','timed_out','abandoned') or p_end is null then raise exception 'Invalid game state'; end if;
  update meeple_private.games set state=p_state,revision=revision+1,
    last_trade_at=case when p_traded then clock_timestamp() else last_trade_at end where id=g.id;
  if p_end='finished' then
    result := public.meeple_finish_game(g.id,(p_state#>>'{player,cash}')::numeric,(p_state#>>'{meeple,cash}')::numeric,
      clock_timestamp() >= g.replay_close_at);
  elsif p_end in ('timed_out','abandoned') then
    update meeple_private.games set status=p_end,finished_at=clock_timestamp() where id=g.id;
  end if;
  final_response := p_response || jsonb_build_object('savedResult',result);
  if p_command is not null then
    insert into meeple_private.game_commands(game_id,command_id,response) values(g.id,p_command,jsonb_build_object('requestId',p_command,'accepted',true,'savedResult',result));
  end if;
  return final_response;
end;
$$;

-- A day that completed before the inactivity deadline remains a completed run.
-- This replaces the original unconditional one-hour test in the finish RPC.
create or replace function public.meeple_finish_game(
  p_game_id uuid, p_player_balance numeric, p_meeple_balance numeric,
  p_reached_market_close boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g meeple_private.games%rowtype;
  d date;
  player_pct numeric;
  meeple_pct numeric;
  saved boolean := false;
  finished timestamptz := clock_timestamp();
  inserted integer;
begin
  if p_player_balance is null or p_meeple_balance is null
    or p_player_balance::text in ('NaN','Infinity','-Infinity')
    or p_meeple_balance::text in ('NaN','Infinity','-Infinity')
    or p_reached_market_close is null then
    raise exception 'Invalid completion';
  end if;
  select * into g from meeple_private.games where id = p_game_id for update;
  if not found or g.status <> 'active' then raise exception 'Game is not active'; end if;
  if finished - g.last_trade_at >= interval '1 hour' and (g.replay_close_at is null or g.last_trade_at + interval '1 hour' < g.replay_close_at) then
    update meeple_private.games set status = 'timed_out', finished_at = finished where id = g.id;
    return jsonb_build_object('status','timed_out');
  end if;
  d := (finished at time zone 'America/New_York')::date;
  player_pct := (p_player_balance / g.starting_balance - 1) * 100;
  meeple_pct := (p_meeple_balance / g.starting_balance - 1) * 100;
  if p_reached_market_close then
    insert into public.meeple_results
      (game_id,account_id,index_symbol,played_on,market_date,strategy_version,player_return,meeple_return,completed_at)
    select g.id,g.account_id,g.index_symbol,d,m.market_date,g.strategy_version,player_pct,meeple_pct,finished
      from meeple_private.market_days m where m.id = g.market_day_id
    on conflict (account_id,index_symbol,played_on) do nothing;
    get diagnostics inserted = row_count;
    saved := inserted = 1;
  end if;
  if player_pct > meeple_pct then
    insert into public.meeple_daily_unlocks (account_id,index_symbol,played_on,unlocked_at)
    values (g.account_id,g.index_symbol,d,finished) on conflict do nothing;
  end if;
  update meeple_private.games set status = 'finished', finished_at = finished,
    state = state || jsonb_build_object('result',jsonb_build_object(
      'playerReturn',player_pct,'meepleReturn',meeple_pct,'saved',saved)),
    revision = revision + 1 where id = g.id;
  return jsonb_build_object('saved',saved,'beatMeeple',player_pct > meeple_pct,
    'playerReturn',player_pct,'meepleReturn',meeple_pct,'playedOn',d);
end;
$$;
revoke all on function public.meeple_finish_game(uuid,numeric,numeric,boolean) from public, anon, authenticated;
grant execute on function public.meeple_finish_game(uuid,numeric,numeric,boolean) to service_role;

revoke all on function public.meeple_load_market(text) from public,anon,authenticated;
grant execute on function public.meeple_load_market(text) to service_role;
revoke all on function public.meeple_create_game(uuid,uuid,text,smallint,smallint,jsonb,numeric,uuid) from public,anon,authenticated;
grant execute on function public.meeple_create_game(uuid,uuid,text,smallint,smallint,jsonb,numeric,uuid) to service_role;
revoke all on function public.meeple_load_game(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.meeple_load_game(uuid,uuid,uuid) to service_role;
revoke all on function public.meeple_commit_game(uuid,uuid,bigint,uuid,jsonb,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.meeple_commit_game(uuid,uuid,bigint,uuid,jsonb,boolean,text,jsonb) to service_role;
-- Pin published runs to this immutable strategy artifact.
do $$ begin
  if exists(select 1 from meeple_private.strategy_versions where id='meeple-replay-active-v1' and code_digest <> 'e5932db4b91c7c4c0050f422436ea7dc18166222c02996f730d7e280d77dd894') then
    raise exception 'Strategy version already has a different artifact';
  end if;
end $$;
update meeple_private.strategy_versions set active=false where active and id <> 'meeple-replay-active-v1';
insert into meeple_private.strategy_versions(id,code_digest,active,configuration)
values('meeple-replay-active-v1','e5932db4b91c7c4c0050f422436ea7dc18166222c02996f730d7e280d77dd894',true,'{"pricing":"historical-bars-simulated-fills-v1","adapter":"prototype"}'::jsonb)
on conflict(id) do update set active=true;
commit;
