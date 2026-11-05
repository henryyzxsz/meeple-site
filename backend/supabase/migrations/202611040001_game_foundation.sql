begin;

-- Private game state is never exposed through the browser-facing Data API.
create schema if not exists meeple_private;
revoke all on schema meeple_private from public, anon, authenticated;
grant usage on schema meeple_private to service_role;

create table if not exists meeple_private.strategy_versions (
  id text primary key,
  created_at timestamptz not null default now(),
  code_digest text not null,
  active boolean not null default false,
  configuration jsonb not null default '{}'::jsonb
);
create unique index if not exists one_active_strategy
  on meeple_private.strategy_versions ((true)) where active;

create table if not exists meeple_private.market_days (
  id uuid primary key default gen_random_uuid(),
  index_symbol text not null check (index_symbol in ('SPY','QQQ','IWM')),
  market_date date not null,
  storage_path text not null unique,
  data_digest text not null,
  published_at timestamptz,
  unique (index_symbol, market_date, data_digest)
);

create table if not exists meeple_private.games (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  index_symbol text not null check (index_symbol in ('SPY','QQQ','IWM')),
  market_day_id uuid not null references meeple_private.market_days(id),
  strategy_version text not null references meeple_private.strategy_versions(id),
  status text not null default 'active' check (status in ('active','finished','abandoned','timed_out')),
  speed smallint not null check (speed in (1,2,5)),
  opening_window_minutes smallint not null check (opening_window_minutes in (30,60,90)),
  starting_balance numeric(14,2) not null default 10000 check (starting_balance = 10000),
  started_at timestamptz not null default now(),
  last_trade_at timestamptz not null default now(),
  finished_at timestamptz,
  revision bigint not null default 0,
  state jsonb not null default '{}'::jsonb
);
create index if not exists games_by_account on meeple_private.games(account_id, started_at desc);

-- Only the first full-day completion per index per Eastern day is kept as history.
create table if not exists public.meeple_results (
  game_id uuid primary key references meeple_private.games(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  index_symbol text not null check (index_symbol in ('SPY','QQQ','IWM')),
  played_on date not null,
  market_date date not null,
  strategy_version text not null,
  player_return numeric not null,
  meeple_return numeric not null,
  completed_at timestamptz not null,
  unique (account_id, index_symbol, played_on)
);
alter table public.meeple_results enable row level security;
revoke all on public.meeple_results from anon, authenticated;
grant select on public.meeple_results to authenticated;
create policy "Read own completed results" on public.meeple_results for select to authenticated
  using ((select auth.uid()) = account_id);

create table if not exists public.meeple_daily_unlocks (
  account_id uuid not null references auth.users(id) on delete cascade,
  index_symbol text not null check (index_symbol in ('SPY','QQQ','IWM')),
  played_on date not null,
  unlocked_at timestamptz not null default now(),
  primary key (account_id,index_symbol,played_on)
);
alter table public.meeple_daily_unlocks enable row level security;
revoke all on public.meeple_daily_unlocks from anon, authenticated;
grant select on public.meeple_daily_unlocks to authenticated;
create policy "Read current own unlocks" on public.meeple_daily_unlocks for select to authenticated
  using ((select auth.uid()) = account_id and played_on = (now() at time zone 'America/New_York')::date);

alter table meeple_private.strategy_versions enable row level security;
alter table meeple_private.market_days enable row level security;
alter table meeple_private.games enable row level security;
grant all on all tables in schema meeple_private to service_role;
grant all on public.meeple_results, public.meeple_daily_unlocks to service_role;

-- Called only by trusted game functions after computing the final balances.
-- The game row lock prevents duplicate finishing requests. The unique result
-- constraint handles two different games finishing for the same index at once.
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
  if finished - g.last_trade_at >= interval '1 hour' then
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

-- Files remain private, including future candles and future bot decisions.
insert into storage.buckets (id,name,public) values ('meeple-market-days','meeple-market-days',false)
on conflict (id) do nothing;

commit;
