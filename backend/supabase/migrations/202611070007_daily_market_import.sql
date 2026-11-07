-- Automatic market-day publication. Run as the project database owner.
-- Prerequisite: use Dashboard Cron > Edge Function > alpaca-import > Add secret key
-- to create meeple-market-import-spy once. This moves that EXISTING credential
-- into Vault entirely inside Postgres; no key is printed or committed.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $bootstrap$
declare template text; headers jsonb; existing_key text;
begin
  if not exists (select 1 from vault.secrets where name = 'meeple_daily_import_key') then
    select command into template from cron.job where jobname = 'meeple-market-import-spy';
    headers := substring(template from 'headers:=''([^'']+)''::jsonb')::jsonb;
    existing_key := headers->>'apikey';
    if existing_key is null or length(existing_key) < 20 then
      raise exception 'Select the existing project secret in the prerequisite Dashboard Cron job first';
    end if;
    perform vault.create_secret(existing_key, 'meeple_daily_import_key', 'Existing project credential for private daily market imports');
  end if;
end;
$bootstrap$;

create table if not exists meeple_private.market_import_requests (
  request_id bigint primary key,
  index_symbol text not null check (index_symbol in ('SPY','QQQ','IWM')),
  requested_at timestamptz not null default now(),
  http_status integer,
  completed_at timestamptz,
  published_date date,
  error text
);
alter table meeple_private.market_import_requests enable row level security;
revoke all on meeple_private.market_import_requests from public, anon, authenticated;

create or replace function meeple_private.collect_market_import_results()
returns void language sql security definer set search_path = '' as $fn$
  update meeple_private.market_import_requests r
  set http_status = h.status_code, completed_at = now(),
      published_date = case when h.status_code = 200 then (h.content::jsonb->>'date')::date else null end,
      error = case when h.status_code = 200 then null
        else left(coalesce(h.error_msg, h.content, 'HTTP request failed'), 180) end
  from net._http_response h
  where h.id = r.request_id and r.completed_at is null;
$fn$;
revoke all on function meeple_private.collect_market_import_results() from public, anon, authenticated;

create or replace function meeple_private.queue_market_import(p_symbol text, p_force boolean default false)
returns bigint language plpgsql security definer set search_path = '' as $fn$
declare key_value text; request_id bigint; local_day date := (now() at time zone 'America/New_York')::date;
begin
  if p_symbol not in ('SPY','QQQ','IWM') or p_symbol is null then raise exception 'Unsupported index'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('meeple-daily-import-' || p_symbol));
  perform meeple_private.collect_market_import_results();
  if not p_force then
    if exists(select 1 from meeple_private.market_days where index_symbol = p_symbol and market_date >= local_day) then return null; end if;
    if exists(select 1 from meeple_private.market_import_requests where index_symbol = p_symbol and requested_at > now() - interval '5 minutes' and completed_at is null) then return null; end if;
  end if;
  select decrypted_secret into key_value from vault.decrypted_secrets where name = 'meeple_daily_import_key';
  if key_value is null then raise exception 'Daily import credential missing from Vault'; end if;
  select net.http_post(
    url := 'https://eiakzdguykdioacednlz.supabase.co/functions/v1/alpaca-import',
    headers := jsonb_build_object('Content-Type','application/json','apikey',key_value),
    body := jsonb_build_object('symbol',p_symbol), timeout_milliseconds := 120000
  ) into request_id;
  insert into meeple_private.market_import_requests(request_id,index_symbol) values(request_id,p_symbol);
  return request_id;
end;
$fn$;
revoke all on function meeple_private.queue_market_import(text,boolean) from public, anon, authenticated;

-- UTC schedules: first attempt 16:15 EST / 17:15 EDT, retry one hour later.
-- Offset indexes by a minute. The importer itself selects completed exchange
-- sessions, including holidays and early closes; already-published days skip.
select cron.schedule('meeple-market-import-spy','15 22,23 * * 1-5', $job$select meeple_private.queue_market_import('SPY');$job$);
select cron.schedule('meeple-market-import-qqq','16 22,23 * * 1-5', $job$select meeple_private.queue_market_import('QQQ');$job$);
select cron.schedule('meeple-market-import-iwm','17 22,23 * * 1-5', $job$select meeple_private.queue_market_import('IWM');$job$);
select cron.schedule('meeple-market-import-results','*/10 * * * *', $job$select meeple_private.collect_market_import_results();$job$);
commit;
