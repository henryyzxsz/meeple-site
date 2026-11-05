begin;
-- Authenticated players can discover dates and indexes, never unrevealed prices.
create or replace function public.meeple_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'index', d.index_symbol, 'date', d.market_date,
    'pricing', 'Historical prices · simulated fills', 'publishedAt', d.published_at
  ) order by d.index_symbol), '[]'::jsonb)
  from (
    select distinct on (index_symbol) id,index_symbol,market_date,published_at
    from meeple_private.market_days
    where published_at is not null and market_date <= (now() at time zone 'America/New_York')::date
    order by index_symbol,market_date desc,published_at desc
  ) d
  where (select auth.uid()) is not null;
$$;
revoke all on function public.meeple_catalog() from public, anon;
grant execute on function public.meeple_catalog() to authenticated;

-- Explicit account filtering and table RLS both protect these summaries.
create or replace function public.meeple_my_summary()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'day', (now() at time zone 'America/New_York')::date,
    'timezone', 'America/New_York',
    'today', coalesce((select jsonb_agg(to_jsonb(r) order by r.index_symbol)
      from public.meeple_results r where r.account_id = (select auth.uid())
      and r.played_on = (now() at time zone 'America/New_York')::date), '[]'::jsonb),
    'unlockedIndexes', coalesce((select jsonb_agg(u.index_symbol order by u.index_symbol)
      from public.meeple_daily_unlocks u where u.account_id = (select auth.uid())
      and u.played_on = (now() at time zone 'America/New_York')::date), '[]'::jsonb),
    'lifetime', (select jsonb_build_object(
      'games', count(*), 'wins', count(*) filter (where player_return > meeple_return),
      'losses', count(*) filter (where player_return < meeple_return),
      'ties', count(*) filter (where player_return = meeple_return),
      'meanReturn', coalesce(avg(player_return),0)
    ) from public.meeple_results where account_id = (select auth.uid()))
  );
$$;
revoke all on function public.meeple_my_summary() from public, anon;
grant execute on function public.meeple_my_summary() to authenticated;
commit;
