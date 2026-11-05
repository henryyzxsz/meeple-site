begin;
create or replace function public.meeple_publish_market_day(p_index text, p_date date, p_path text, p_digest text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result uuid;
begin
  if p_index not in ('SPY','QQQ','IWM') or p_date > (now() at time zone 'America/New_York')::date
    or p_path is null or p_digest is null or p_digest !~ '^[a-f0-9]{64}$'
    or p_path <> p_index || '/' || p_date::text || '/' || p_digest || '.json' then
    raise exception 'Invalid market day';
  end if;
  insert into meeple_private.market_days(index_symbol,market_date,storage_path,data_digest,published_at)
  values(p_index,p_date,p_path,p_digest,now())
  on conflict(index_symbol,market_date,data_digest) do update set published_at = excluded.published_at
  returning id into result;
  return result;
end;
$$;
revoke all on function public.meeple_publish_market_day(text,date,text,text) from public, anon, authenticated;
grant execute on function public.meeple_publish_market_day(text,date,text,text) to service_role;
commit;
