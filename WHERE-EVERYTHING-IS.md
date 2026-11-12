# Where everything is

A short map for someone who does not write code every day. Folder names below are the real names in this repository. For the reading order, start with [START-HERE.md](START-HERE.md). Details of each backend file stay in [backend/README.md](backend/README.md). How the Play page talks to the server stays in [backend/INTEGRATION.md](backend/INTEGRATION.md).

## Website / Play UI

This is what a visitor sees.

- `app/` puts the game onto the Play page.
- `components/ConnectedChallenge.tsx` is the signed-in game: sign-in, the session setup, the trade ticket, and the result.
- `components/meeple-client.ts` is the only browser file that calls the hosted game. It sends the signed-in player’s request and shows what the server sends back.
- `components/MeepleChallenge.tsx` is the guest demo. It does not save trades and does not use the signed-in server.
- `dist/` is the website as it is already built and served. `components/` and `app/` are the source of the game on that Play page.

The other website server, `api/` and `lib/`, runs news, markets, the contact form, and the Dashboard paper-bot view. That is separate from the signed-in game in `backend/`.

## Game rules

The rules of a round live in the JavaScript files directly inside `backend/`, not in the website screens.

- `game-core.js` — the $10,000 account, fills, positions, and closing a trade.
- `game-service.js` — start a game, accept a player action, run the opponent, and prepare a safe reply for the browser.
- `replay-clock.js` — turn real seconds into the historical market minute the round has reached.
- `strategy-game.js` — the opponent used for new games.
- `strategy-active.js` — the older opponent, kept so games that already started on it stay on it.
- `historical-pricing.js` — turn recorded option prices into clearly labeled practice bid/ask fills.
- `alpaca-import.js` — fetch the latest finished market session. It uses existing market-data access. It does not place brokerage orders.
- `daily-rules.js` — the plain rules for “first saved game of the day” and unlocks. The database is what actually stores them.

## Database tables and privacy

`backend/supabase/migrations/` holds six numbered setup files, `202611040001` through `202611040006`. They create the tables and the privacy rules. They do not contain player history or downloaded prices.

Private tables (the browser is not allowed to read them directly):

- `strategy_versions` — which opponent rule set is the current one.
- `market_days` — which recorded day is published for SPY, QQQ, or IWM. The price files themselves are stored by the host, not in Git.
- `games` — one run for one signed-in account, including the hidden state of that run.
- `game_commands` — a remembered button press, so a retry does not send the same trade twice.

Tables a signed-in player may read, and only for their own account:

- `meeple_results` — the first finished score kept for that person, that index, and that Eastern-time day.
- `meeple_daily_unlocks` — which indexes that person has unlocked today.

Nobody else can open those rows through the public database API. The hosted game checks the sign-in token and uses the account id from that check.

## Hosted API endpoints

`backend/supabase/functions/` is the code Supabase runs on the internet. Each folder is one endpoint.

- `game/` — the Play page. A signed-in player calls it. `source.js` is the editable entry. `index.ts` is the built copy that actually runs. Do not hand-edit `index.ts`.
- `alpaca-import/` — administrators only. Loads one finished market day. Same `source.js` / `index.ts` split.
- `alpaca-check/` — administrators only. A read-only check that the market-data login works. This one is a handwritten `index.ts`.

An ordinary visitor, or the public browser key alone, cannot run the import or the check.

## Tests

Checks that do not need a password, the internet, or a Supabase login:

- `backend/*.test.js` — one check file beside each rule file.
- `backend/fixtures/` — a small made-up sample used by those checks.
- `backend/supabase/tests/` — two database scripts, `account_rules.sql` and `game_api.sql`. They practice on throwaway rows and roll those rows back. They are not starter data for the live project, and they need a disposable database that already has the six setup files.

From the repository root, with Node 20 or newer:

```sh
npm ci --prefix backend
npm test --prefix backend
```

## Secrets

Real keys are never stored in Git.

- `backend/.env.example` lists names only. The values are blank. Do not fill them in and commit the file.
- On the hosted project, Alpaca access for the importer and the checker goes in **Supabase Edge Function Secrets**.
- The function host already provides its own project URL and its private server key. That private server key must never be copied into the website.
- `components/meeple-client.ts` may contain the public browser key. That key identifies the project in the browser. It is not a license to read other people’s games, and it is not a substitute for the private server key.

## What this is not

- **Not the Python Alpaca paper bot.** Grok’s separate paper-trading bot is not in this repository. The Play opponent is the rule files in `backend/`. It does not send brokerage orders.
- **Not downloaded market data.** Price files are fetched into hosted storage when an administrator runs the importer. Those downloads are not committed here.
- **Not user trade logs.** A player’s fills stay in the private database for that account. They are not exported as files in Git.
