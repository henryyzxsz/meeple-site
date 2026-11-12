# Start here

This repository holds two things side by side: the Meeple website, and the server code for the signed-in Play game. Open this file first. Nothing in these guides changes how the site or the game runs.

Read in this order:

1. **This file.** What the pieces are, and what not to move.
2. **[backend/README.md](backend/README.md).** A short map of each backend file, how to run the checks, and where secrets live.
3. **[backend/INTEGRATION.md](backend/INTEGRATION.md).** How the website is wired to the game server: sign-in, the buttons, and the answers the Play page expects.

For a folder-by-folder tour in everyday language, open **[WHERE-EVERYTHING-IS.md](WHERE-EVERYTHING-IS.md)**. The longer website guide is still [README.md](README.md).

## Which folder is which

- **Website and Play screen:** `app/` and `components/`. The signed-in game is `components/ConnectedChallenge.tsx`. The line from the browser to the server is `components/meeple-client.ts`.
- **Game rules:** the JavaScript files sitting directly in `backend/` (money, orders, the clock, and the opponent).
- **Database tables and privacy:** `backend/supabase/migrations/`. Six setup files, applied in filename order.
- **Hosted API endpoints:** `backend/supabase/functions/`. These are the addresses the Play page and the administrators call.
- **Tests:** `backend/*.test.js` and `backend/supabase/tests/`.

[BACKEND.md](BACKEND.md) is an older connection note from November 4, 2026. When it disagrees with `backend/README.md` or `backend/INTEGRATION.md`, follow those two.

## Leave the backend layout alone

Keep every file under `backend/` where it already is. The game pieces find each other by these paths, and the hosted functions are packed from this same layout. Do not flatten the folder, rename those files, or paste a bundled `index.ts` over the shared JavaScript.

Inside `game` and `alpaca-import`, `source.js` is the file a person edits. The matching `index.ts` is a built copy that Supabase runs. Do not edit those built copies by hand.

## Reading this does not deploy anything

The live project already has these six database files. Do not run them against the live database again just because they are in the repo. Copying this source does not publish a new version of the site or the server.

Passwords and keys stay out of Git. The only sample file is `backend/.env.example`, and its values are blank on purpose. Live keys belong in Supabase Edge Function Secrets.

The separate Python Alpaca paper-trading bot, downloaded market files, and player trade logs are not in this repository. That is on purpose.

Work still left (a daily import on a schedule, public email codes, and similar items) is listed at the bottom of `backend/README.md`. These guides do not finish that work.

Shared repository: https://github.com/henryyzxsz/meeple-site
