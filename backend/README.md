# Meeple backend

November 13 update: see [the plain-English update guide](docs/november-13-update.md) for the responsive opponent, automatic exits, estimated-price practice, 90-day history and owner controls.

This folder is the server-side half of Meeple's game. It contains the code deployed to Supabase, the database migrations, the historical-price importer, and tests. It does not include brokerage keys, user data, market-data downloads, or the separate Python/Alpaca bot that Grok runs.

The website and Claude's UI live elsewhere in this same repository. The browser adapter is `components/meeple-client.ts`; the game screen is `components/ConnectedChallenge.tsx`. This backend export does not change either.

## Plain-English map

| Location | What it does |
| --- | --- |
| `game-core.js` | The money and order rules: $10,000, fills, positions, collateral, closing and returns. |
| `game-service.js` | Starts a game, processes player actions, runs Meeple, and prepares safe browser responses. |
| `replay-clock.js` | Converts real elapsed seconds into the reached historical market minute. |
| `strategy-game.js` | Frozen v2 game opponent for existing games. |
| `strategy-responsive.js` | The v3 minute-by-minute opponent with historical-news position sizing. |
| `strategy-active.js` | Legacy v1 strategy, retained for games already pinned to it. |
| `historical-pricing.js` | Converts historical option bars into clearly labeled simulated bid/ask fills. |
| `alpaca-import.js` | Downloads the latest completed exchange session using existing Alpaca data access. |
| `daily-rules.js` | Pure helper for daily saving and unlock rules; the database enforces persistence. |
| `supabase/migrations/` | Ordered SQL defining tables, privacy policies and trusted database functions. |
| `supabase/functions/game/` | The signed-in HTTP game endpoint deployed to Supabase. |
| `supabase/functions/alpaca-import/` | Administrator-only market-day importer. |
| `supabase/functions/alpaca-check/` | Administrator-only read test of existing Alpaca data access. |
| `supabase/tests/` | Transaction-only database tests; synthetic fixtures roll back. |
| `*.test.js`, `fixtures/` | Node tests and synthetic strategy baseline fixtures. |
| `scripts/build-functions.cjs` | Bundles the game/importer into deployable standalone `index.ts` files. |
| `supabase/project.json` | A non-secret deployment snapshot, not a credential or live health check. |
| `INTEGRATION.md` | The frontend API and behavior contract. |

## Run tests and verify the export

Node 20 or newer is required. From the repository/export root:

```sh
npm ci --prefix backend
npm test --prefix backend
npm run check:functions --prefix backend
```

Ordinary backend tests require no keys, network, Python bot, or Supabase account. The optional live Python-parity test skips when the separate private Python source is absent. A captured synthetic baseline still runs. To opt into the live comparison, set `MEEPLE_PYTHON_BOT_PATH` to that separate project, and optionally `MEEPLE_TEST_PYTHON` to its Python interpreter.

After changing a shared backend module, rebuild before deploying:

```sh
npm run build:functions --prefix backend
```

`source.js` is the editable entry for `game` and `alpaca-import`. Their committed `index.ts` files are standalone bundles for Supabase's Deno runtime. Do not edit bundles directly. `alpaca-check/index.ts` is handwritten.

## Hosted setup

Production project: `eiakzdguykdioacednlz`, https://eiakzdguykdioacednlz.supabase.co, Supabase Free, Oregon. Browser site: https://themeeple.vercel.app. The hard budget is $0; do not activate paid services or market-data plans.

All six migrations, `202611040001` through `202611040006`, were applied to the existing hosted project through its dashboard. They are now backed up here. **Do not blindly run them against production again.** They include non-idempotent policy creation. Adopting the existing project into CLI migration tracking requires checking its recorded migration history first.

For a new, separate Supabase project, apply migrations in filename order. A Supabase project supplies `auth`, `storage`, standard roles and extensions; these are not standalone vanilla-Postgres migrations. Configure Google Auth and the site/redirect URLs separately: OAuth client secrets are not part of SQL or this export.

The config is under `backend/supabase/`. Supabase CLI projects can use `backend` as their working directory. For example, after authentication and linking to the intended project:

```sh
cd backend
supabase functions deploy game
supabase functions deploy alpaca-import
supabase functions deploy alpaca-check
```

These commands are documentation, not an instruction to redeploy the current project. A complete local Supabase/Docker bootstrap was not exercised during this export. Node tests and bundle verification are independent of that setup.

## Secrets stay outside Git

Hosted Edge Function Secrets must contain `APCA_API_KEY_ID` and `APCA_API_SECRET_KEY` for the importer/checker. The Supabase runtime supplies its own URL and service-role credentials. The code also recognizes runtime-provided modern secret-key mappings for administrator calls.

`.env.example` contains names with blank values only. Real `.env` files, downloaded market sessions, Supabase temporary/link files, user trade logs and the separate Python bot are excluded from the archive and Git upload. Never send a service-role key, Alpaca key, or Google client secret to the browser.

The legacy gateway verifier is disabled in `config.toml` because each handler performs its own authentication. `game` verifies the user's bearer token with Supabase Auth and uses that verified account ID. Import/check functions require an administrator server credential; an ordinary signed-in user or publishable browser key is insufficient. The private market bucket is not public.

## Current game rules

- Signed-in players choose SPY/QQQ/IWM, a recorded start time, and a 60/90/120-market-minute window.
- Speed values are 60/120/300: 1/2/5 market-minute candles per real second. No pause. A round ends at its selected window, not at the rest of the trading day.
- Every new session starts with $10,000. Multiple positions, calls/puts and two-leg vertical spreads are supported. Cash/collateral checks apply; no margin.
- Both players use the same historical prices, available contracts and fill engine. The browser cannot submit its own fills, balance, account identity or clock.
- The approved v3 profile checks each completed minute, normally confirms two candles, and uses a fixed 10% equity budget (5% with conflicting historical news). Its exact entry and exit rules are in the update guide. Existing v1/v2 games keep their pinned strategy.
- The first completed session per account/index/Eastern day is saved. Later practice does not overwrite it. Early finish is retryable and unsaved. A practice win can unlock that index until midnight Eastern.
- The winner has the higher whole-session percentage return. Own result comes first; Meeple's actual trade history is available only after finishing.
- One active run per account. Starting another abandons the prior run. Leaving is a best-effort abandon from the UI; server clock/expiry still enforce the run.
- One hour without an accepted placing/closing action times out a run if the selected window has not already finished. The handler then returns `/404`.
- Guests use one fixed resettable browser demo, outside this authenticated server endpoint. Guest trades/results are not saved.

## Historical pricing

Alpaca underlying and option bars are real historical observations; the bid/ask spread is simulated. A bar's close is not revealed until its minute has completed. Half-spread is max($0.01, 2.5% of the last observed option close). Quotes older than five minutes cannot execute a voluntary order, but older observations remain valuation marks. Forced window exits use the last available mark. Both sides follow these rules.

The initial importer offers up to five calls and five puts nearest the opening price. Missing IEX minutes are not fabricated. Label the game **Historical prices · simulated fills**. Animated intrabar candle paths in the UI are visual OHLC reconstructions, not historical tick data or execution prices.

## Database tests

`supabase/tests/account_rules.sql` and `game_api.sql` must run against a disposable/local Supabase database with all six migrations installed. They create synthetic catalog/account/game fixtures inside `BEGIN`/`ROLLBACK`, including privacy, idempotency and first-save checks. Do not remove their rollback or turn their fixtures into production seed data. They do not need downloaded market files.

## Automatic daily imports

Daily SPY/QQQ/IWM imports and an evening retry are enabled through Supabase Cron. Existing project authentication is stored in Vault; requests and HTTP outcomes are logged privately. See [daily-imports.md](docs/daily-imports.md) for schedules, setup, status checks and pause instructions. The deployment migration is `202611070007_daily_market_import.sql`.

## Work still outstanding

- Public email-code delivery; owner Google sign-in was tested, but email OTP delivery is not configured/verified for public visitors.
- Expanded unlocked daily Meeple statistics beyond current own-account results and unlock flags.
- Human demonstration collection, training, backtesting approval and bot-learning pipeline. The game opponent is rule-based, not a self-training model.
- A complete local Supabase bootstrap and reviewed adoption of hosted dashboard migrations into CLI history.

Verified before export: signed-in game flow, actual SPY opponent entry/exit, fast session completion, account privacy, retries, daily saving and lifetime summaries. This source backup itself does not alter the deployed backend, UI, or separate paper bot.
