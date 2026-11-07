# Automatic daily market imports

Enabled in hosted Supabase project `eiakzdguykdioacednlz`. No separate host or paid data plan was added.

## When it runs
- SPY: 22:15 and 23:15 UTC, Monday–Friday.
- QQQ: 22:16 and 23:16 UTC, Monday–Friday.
- IWM: 22:17 and 23:17 UTC, Monday–Friday.
- The first attempt is 4:15–4:17 p.m. Eastern Standard Time or 5:15–5:17 p.m. Eastern Daylight Time. The second is one hour later.
- An index already published for the current Eastern date is skipped.
- Alpaca's exchange calendar selects the latest completed market session. Holidays do not create fake trading days. Partial source data never replaces a valid published session.
- Requests time out after 120 seconds. A separate ten-minute SQL-only collector records HTTP success/failure; a cron SQL success alone does not mean data was published.
- Old recorded days remain immutable and playable; failed imports leave the last valid day available.

## Deployment
Migration `202611070007_daily_market_import.sql` is idempotent. On a fresh project, create the prerequisite Dashboard Cron Edge Function job named `meeple-market-import-spy`, choose `alpaca-import`, and select **Add secret key** using the existing project credential. The migration moves that existing key into Vault inside Postgres and replaces the job command with a private function. Never paste a key into Git or this document.

The deployed importer bundle is the version from GitHub commit `76e422ca2b71598aef52a3b50dcae38842746896`, including premarket candle collection. No Alpaca trading orders are sent by this importer.

## Operator checks
Run as the database owner, without selecting credentials:

```sql
select jobname, schedule, active from cron.job
where jobname like 'meeple-market-import-%' order by jobname;
select meeple_private.collect_market_import_results();
select index_symbol, requested_at, http_status, published_date, error
from meeple_private.market_import_requests order by requested_at desc limit 12;
select index_symbol, max(market_date) as latest_day
from meeple_private.market_days group by index_symbol;
```

To request a fresh import manually:
```sql
select meeple_private.queue_market_import('SPY', true);
```
A request ID acknowledges queuing only; inspect the later HTTP result and catalog date.

To pause imports reversibly, set their `cron.job.active` flags to false in Dashboard Cron. Keep the collector active to finish recording outstanding responses.

## Limits
This uses existing Supabase Free resources and Alpaca entitlements. It cannot guarantee provider availability or indefinite free storage; no billing upgrade or paid fallback is enabled. There is no outbound alert integration yet; inspect the private import log for failures.
