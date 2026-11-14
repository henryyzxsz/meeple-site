begin;
create table if not exists meeple_private.owners (
  account_id uuid primary key references auth.users(id) on delete cascade
);
alter table meeple_private.owners enable row level security;
revoke all on meeple_private.owners from public,anon,authenticated;
grant select on meeple_private.owners to service_role;
alter table meeple_private.strategy_versions add column if not exists approved_by uuid references auth.users(id);
alter table meeple_private.strategy_versions add column if not exists approved_at timestamptz;

create or replace function public.meeple_active_strategy()
returns text language sql stable security definer set search_path='' as $$
  select id from meeple_private.strategy_versions where active;
$$;
revoke all on function public.meeple_active_strategy() from public,anon,authenticated;
grant execute on function public.meeple_active_strategy() to service_role;

create or replace function public.meeple_admin_status(p_account uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from meeple_private.owners where account_id=p_account) then
    return jsonb_build_object('isOwner',false);
  end if;
  return jsonb_build_object('isOwner',true,'retentionDays',90,'checkedAt',now(),
    'databaseBytes',pg_database_size(current_database()),
    'marketDays',(select coalesce(jsonb_agg(t),'[]'::jsonb) from
      (select index_symbol,max(market_date) as latest from meeple_private.market_days where published_at is not null group by index_symbol) t),
    'imports',(select coalesce(jsonb_agg(t),'[]'::jsonb) from
      (select index_symbol,requested_at,http_status,completed_at,published_date from meeple_private.market_import_requests order by requested_at desc limit 12) t),
    'schedules',(select coalesce(jsonb_agg(t),'[]'::jsonb) from
      (select jobname,schedule,active from cron.job where jobname like 'meeple-%') t),
    'strategies',(select coalesce(jsonb_agg(t),'[]'::jsonb) from
      (select id,code_digest,active,configuration,approved_at from meeple_private.strategy_versions order by created_at desc) t));
end;
$$;
revoke all on function public.meeple_admin_status(uuid) from public,anon,authenticated;
grant execute on function public.meeple_admin_status(uuid) to service_role;

create or replace function public.meeple_approve_strategy(p_account uuid,p_version text,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from meeple_private.owners where account_id=p_account) then raise exception 'Owner access required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('meeple-strategy-approval',0));
  if not exists(select 1 from meeple_private.strategy_versions where id=p_version and code_digest=p_digest) then raise exception 'Strategy changed; review again'; end if;
  update meeple_private.strategy_versions set active=false where active and id<>p_version;
  update meeple_private.strategy_versions set active=true,approved_by=p_account,approved_at=now() where id=p_version;
  return jsonb_build_object('activeStrategy',p_version);
end;
$$;
revoke all on function public.meeple_approve_strategy(uuid,text,text) from public,anon,authenticated;
grant execute on function public.meeple_approve_strategy(uuid,text,text) to service_role;

-- Explicit account filtering protects both summary rows and the hidden game state.
create or replace function public.meeple_my_history(p_before timestamptz default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(t order by t.completed_at desc),'[]'::jsonb) from (
    select r.index_symbol,r.played_on,r.market_date,r.player_return,r.meeple_return,r.completed_at,
      r.strategy_version, r.completed_at > now()-interval '90 days' and not coalesce((g.state->>'detailsExpired')::boolean,false) as details_available,
      case when r.completed_at > now()-interval '90 days' then g.state#>'{player,trades}' else null end as player_trades,
      case when r.completed_at > now()-interval '90 days' then g.state#>'{meeple,trades}' else null end as meeple_trades
    from public.meeple_results r join meeple_private.games g on g.id=r.game_id
    where r.account_id=(select auth.uid()) and g.status='finished'
      and (p_before is null or r.completed_at<p_before)
    order by r.completed_at desc limit 30
  ) t;
$$;
revoke all on function public.meeple_my_history(timestamptz) from public,anon;
grant execute on function public.meeple_my_history(timestamptz) to authenticated;

-- Keep result rows and their game IDs so lifetime summaries cannot lose counts.
create or replace function meeple_private.compact_game_history()
returns integer language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
  update meeple_private.games set state=jsonb_build_object('detailsExpired',true,'result',state->'result',
    'marketPath',state->'marketPath','pricingMode',state->'pricingMode','strategyVersion',strategy_version)
  where status<>'active' and finished_at<now()-interval '90 days' and not coalesce((state->>'detailsExpired')::boolean,false);
  get diagnostics affected=row_count;
  delete from meeple_private.game_commands c using meeple_private.games g
    where c.game_id=g.id and g.status<>'active' and g.finished_at<now()-interval '90 days';
  delete from meeple_private.market_import_requests where requested_at<now()-interval '90 days';
  return affected;
end;
$$;
revoke all on function meeple_private.compact_game_history() from public,anon,authenticated;
select cron.schedule('meeple-history-retention','30 9 * * *',$job$select meeple_private.compact_game_history();$job$);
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
  if p_reached_market_close and coalesce((g.state->>'competitiveEligible')::boolean,true) then
    insert into public.meeple_results
      (game_id,account_id,index_symbol,played_on,market_date,strategy_version,player_return,meeple_return,completed_at)
    select g.id,g.account_id,g.index_symbol,d,m.market_date,g.strategy_version,player_pct,meeple_pct,finished
      from meeple_private.market_days m where m.id = g.market_day_id
    on conflict (account_id,index_symbol,played_on) do nothing;
    get diagnostics inserted = row_count;
    saved := inserted = 1;
  end if;
  if player_pct > meeple_pct and coalesce((g.state->>'competitiveEligible')::boolean,true) then
    insert into public.meeple_daily_unlocks (account_id,index_symbol,played_on,unlocked_at)
    values (g.account_id,g.index_symbol,d,finished) on conflict do nothing;
  end if;
  update meeple_private.games set status = 'finished', finished_at = finished,
    state = state || jsonb_build_object('result',coalesce(state->'result','{}'::jsonb) || jsonb_build_object(
      'playerReturn',player_pct,'meepleReturn',meeple_pct,'saved',saved)),
    revision = revision + 1 where id = g.id;
  return jsonb_build_object('saved',saved,'beatMeeple',player_pct > meeple_pct,
    'playerReturn',player_pct,'meepleReturn',meeple_pct,'playedOn',d);
end;
$$;
commit;
