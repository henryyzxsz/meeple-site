# Meeple

**A paper-trading game and learning site.** Replay real market minutes with practice money, learn how options work in plain English, and compare your decisions with the Meeple bot.

[![Live site](https://img.shields.io/badge/live-themeeple.vercel.app-4F46E5?style=flat-square)](https://themeeple.vercel.app) · Practice money only · Not financial advice

**Live site: [themeeple.vercel.app](https://themeeple.vercel.app)**

![Meeple homepage](docs/themeeple-home.png)

## What it is

Meeple is a student-built project about decision-making, not about picking stocks. [Henry Zhang](https://github.com/henryyzxsz), a psychology student at Mt. San Antonio College, studied his own options-trading habits and built a paper-only bot that follows the rules he could not always stick to himself. This repository is the website for that project, designed with [Reese](https://github.com/reechi741-debug).

Visitors can:

- **Learn** with a short guided first trade — made-up prices, a new lesson each day
- **Play** a recorded 60-, 90-, or 120-minute stretch of SPY, QQQ, or IWM with $10,000 of practice money, then see how Meeple traded the same window
- **Follow the dashboard** for a published snapshot of the paper bot (practice money only)
- **Read** options basics, market news, and why Meeple bought, waited, or sold — in plain English

Everything here uses practice money or clearly labeled teaching examples. Meeple is not a broker, is not an investment adviser, and does not place live trades.

## Features

- **Beat the bot.** You play first. Meeple's trades stay sealed until the round ends, then you see where it bought, where it sold, and how it scored on the same market hour.
- **Guided lessons.** A short first trade with made-up prices, plus a new lesson each day. Terms are explained the first time they appear.
- **Every trade explained.** In the game, Meeple writes down its case before it buys: what it expects, and what would prove it wrong. After it sells, it reviews what actually happened. It also lists setups it saw and skipped, with the reason.
- **Paper bot dashboard.** A published, sanitized snapshot of the Alpaca paper account. This is practice money, and it is separate from the game's teaching replay.
- **Fair, paced rounds.** Candles arrive one market minute at a time, at one, two, or five a second. The server ends the round at the window you picked. Candles are real historical market data; option prices in the game are simulated and labeled that way.
- **Privacy-conscious.** Guest demo trades are not saved. Signed-in game results stay on the player's account. Brokerage secrets and the paper bot's private trading logic never ship in the browser.

## Who built it

- **[Henry Zhang](https://github.com/henryyzxsz)** — project lead; the psychology study, the paper-trading bot, and the learning thesis
- **[Reese](https://github.com/reechi741-debug)** (`reechi741-debug`) — website UI and product design

## Tech stack

- Static site and game UI, deployed on [Vercel](https://vercel.com)
- Game built with TypeScript and React (`app/`, `components/`)
- Optional signed-in features via Supabase (Google sign-in, saved sessions)
- Paper-bot dashboard reads a published practice-money snapshot — no secrets, no strategy internals
- Node.js 20 or later

## Getting started

Requires Node 20 or later.

```sh
npm ci              # site and server dependencies
npm run setup       # the game's build tools, in ui-build/
npm run dev         # preview at http://localhost:4173
npm test            # every test in tests/
npm run typecheck   # the game's TypeScript
npm run build       # rebuilds the game into dist/assets/
npm run dark        # rebuilds the dark theme after any stylesheet change
```

The preview serves `dist/` the way Vercel does, with the redirects and security headers from `vercel.json`, and runs the API routes that need no keys (news, markets, replay, and the request form, which only logs locally). The Dashboard and paper-bot data need Vercel's private keys, so they are empty locally. Never put keys in this repository.

## How the site is organized

| Address | What it is |
|---|---|
| [`/`](https://themeeple.vercel.app/) | Home: what Meeple is, options basics, the game walkthrough, then Dashboard, News, and About as sections of the same page |
| [`/learn`](https://themeeple.vercel.app/learn) | The guided first trade: one practice trade in five steps, with a different lesson each day |
| [`/challenge`](https://themeeple.vercel.app/challenge) | The game: trade an hour of recorded market data, then the reveal |
| [`/bot`](https://themeeple.vercel.app/bot) | The paper bot's published practice-money snapshot |
| [`/contact`](https://themeeple.vercel.app/contact) | The contact form |
| [`/privacy`](https://themeeple.vercel.app/privacy), [`/terms`](https://themeeple.vercel.app/terms) | The fine print |

Every page's menu is Home, Play, Dashboard, News, About, and Contact. Disclosures, Privacy, Terms, and Versions are in the footers. The guided lesson at `/learn` is reached from Home and from the Play sign-in card. Older addresses (`/home`, `/play`, `/about`, and others) redirect in `vercel.json`.

Older versions of the site are kept on the [`past-versions`](https://github.com/henryyzxsz/meeple-site/tree/past-versions) branch and in this repository's history.

## For contributors

Vercel serves `dist/` as it is checked in, except the game bundle, which it rebuilds on every deploy (see [Deployment](#deployment)).

### Frontend: `dist/`

- `index.html` with `assets/index-brain-*.js` and `assets/index-graphite-*.css`: Home and the main site. Its sections switch by the address hash (`#scoreboard`, `#news`, `#about`).
- `shared/intro.css`, `shared/intro.js`: Home's top section. The hero chart is a drawn illustration, not market data, and says so. The example trade card is a real replay from November 2, 2026.
- `learn.html` with `shared/learn-engine.js`, `shared/learn.js`, and `shared/learn.css`: the guided first trade. Prices are made up and say so on the page. Finished lessons and a day streak stay in the browser (`localStorage` key `meeple-learn`), nowhere else.
- `shared/cinema.css`, `shared/cinema.js`: the shared look for every page.
- `shared/contact.js`: sends the Contact form to `/api/request`.
- `shared/site-extras.css`, `shared/site-extras.js`: the cookie banner, analytics that load only after Accept, form messages, and the light/dark button.
- `shared/theme.js`: light or dark. Every page loads it in the `<head>` before any stylesheet, so a saved choice is applied before the page paints. The choice is kept in the browser (`localStorage` key `meeple-theme`).
- `shared/dark-*.css`: the dark rules for the stylesheets in `assets/`. Generated; don't edit.
- `shared/news-desk.*`, `shared/headlines.js`: the News section.
- `shared/play.css`: the Play page around the game.

When you change a file in `dist/assets/`, give it a new name and update the pages that load it; those files are cached for a day.

### The game

- `components/ConnectedChallenge.tsx`: the signed-in game and the sign-in choice. It shows only what the server returns (fills, balances, errors); the trade estimate is labeled as a guide.
- `components/MeepleChallenge.tsx`: the fixed guest demo and its reveal.
- `components/PlayChart.tsx`: the chart both modes share, with beginner-friendly indicators and a live candle that moves within its recorded range.
- `components/PlanSession.tsx`: the plan step before a round starts (choose a lean, mark levels, write a trigger, set reminders).
- `components/indicators.ts`: chart math and the six on-screen reads of the revealed candles. Meeple's own decisions and notes come from the server.
- `components/replay-engine.ts`: positions, fills, balances, and results.
- `app/`: mounts the game into `challenge.html`.
- `build-replay.mjs`: bundles the game into `dist/assets/arena-*.js` and updates `challenge.html`. Remove the previous `arena-*.js` after building.
- `ui-build/`: the game's own dependencies (React, esbuild, TypeScript).

The signed-in game offers 60-, 90-, and 120-market-minute sessions. Normal playback reveals a 1-minute candle each second; 2 and 5 candles/second are optional. Candle movement is an animated reconstruction of recorded bars, not a live tick stream. New signed-in games use Meeple's replay profile on the server. It explains its entry and wait decisions and reveals its actual fills after the game. This is separate from the Alpaca paper bot. Existing runs keep their original strategy version.

### Server: `api/` and `lib/`

These run as Vercel functions. Keys live in Vercel's environment settings only.

- `api/replay.js`, `lib/replay.js`, `lib/brain.js`: game scenes from recent hours on SPY, QQQ, and IWM, with real 1-minute candles and simulated option prices. The game opponent is a rule-based teaching strategy on closed candles. It never sees later candles. The game features hours it made money and says so.
- `api/markets.js`, `lib/markets.js`: index levels, the VIX, and year-to-date moves, from Yahoo Finance with FRED as a fallback. No keys.
- `api/news.js`, `lib/news.js`: the news briefing.
- `api/premarket.js`, `lib/premarket.js`: premarket candles for a recent game day, from Yahoo Finance. No keys.
- Dashboard and paper-bot routes read a published practice-money snapshot from private Blob storage. The real trade-picking logic is private and is never committed. A stand-in client lives in this repo only so the Dashboard can be developed without that private code.
- `api/request.js`: the access-request form and the Contact form, with basic spam protection.

`backend-references.json` records where the backend files originally came from. See [BACKEND.md](BACKEND.md) for the signed-in game contract and remaining limitations. Only the public Supabase browser key is bundled. Brokerage secrets stay on the server.

### Scripts and tests

- `scripts/preview.cjs`: the local preview (`npm run dev`).
- `scripts/test.mjs`: runs every `tests/*.test.cjs` and `*.test.mjs`.
- `scripts/make-brand-images.mjs`: redraws the icons and `dist/og-image.jpg` (`npm run images`).
- `scripts/make-dark.cjs`, `scripts/dark-colors.cjs`: build the dark theme (`npm run dark`).
- `scripts/fetch-sessions.mjs`: fetches recorded sessions.

## Rules worth keeping

- **Colors:** a calm, light palette: page `#f7f8fc`, ink `#1b2030`, secondary text `#535b6c`, blue `#2f62d6`, amber text `#985708`, green `#1f7a5c`, red `#b4433c`, with soft sky, peach, mint, and lavender tints. Keep text at 4.5:1 contrast or better; the page audit checks it.
- **Dark mode is generated, not hand-written.** Design in light only, then run `npm run dark`.
  - For every rule in every stylesheet, `scripts/make-dark.cjs` writes a partner rule under `:root[data-theme=dark]` holding only that rule's colors. Stylesheets in `shared/` get the dark rules appended after a marker line; stylesheets in `assets/` get a `shared/dark-<name>` partner file.
  - It cannot change the layout: only color properties are copied. `tests/dark.test.cjs` fails if a generated rule contains a size, or applies outside dark mode.
  - After editing any stylesheet, run `npm run dark` and commit the result. `npm test` fails with "run: npm run dark" if you forget. Never edit below the marker line or in `shared/dark-*.css`.
  - A new page needs `<script src="/shared/theme.js"></script>` before its first stylesheet and `<button type="button" class="x-theme" data-theme-toggle></button>` in its header; the test checks both.
- **Fonts:** only Space Grotesk and IBM Plex Mono, both open source under the SIL Open Font License. Don't add system font names such as `-apple-system`, `system-ui`, `ui-monospace`, `SFMono-Regular`, or `Menlo`; on Apple devices they load Apple's own fonts.
- **Security:** `vercel.json` sets HTTPS, security headers, and a Content Security Policy. Browsers only run scripts from this site, plus inline scripts listed by fingerprint. If you edit an inline `<script>`, `npm test` fails and prints the new `sha256-…` value for `script-src`. `zod` is pinned through `overrides` because `@vercel/blob` pulls in an older one with a known issue; run `npm audit --omit=dev` before deploying.
- **Honesty:** keep "simulated", "practice money", and "not investment advice" labels, label the featured scenes as Meeple's best trades, and keep the game strategy separate from the paper bot's record.
- **Search and sharing:** `dist/robots.txt`, `dist/sitemap.xml`, and each page's `<head>`. Add any new public page to the sitemap.
- **Analytics** need Web Analytics turned on in the Vercel project.

## Deployment

Vercel deploys `main`. Its build command, `npm run setup && npm run build`, installs the game's build tools in `ui-build/`, then rebuilds the game from `app/mount.tsx` and `components/` into `dist/assets/arena-*.js` and points `challenge.html` at the new file. Everything else in `dist/` is served exactly as committed, including the generated dark theme, and the build runs no tests. Before deploying:

1. If any stylesheet changed, run `npm run dark`.
2. Run `npm run build` and remove the previous `arena-*.js`. The local preview serves the committed bundle, and `npm test` checks that `challenge.html` points at a file that exists.
3. Run `npm test`.
4. Commit the results.

## Disclaimer

This is an educational project, not financial advice. Rounds use practice money. When a round replays a real session, it says so; otherwise it uses made-up numbers and is labeled as a simulated example. Options can lose all of their value quickly, especially ones that expire the same day. The Meeple you play against is a rule-based teaching strategy. Its results are hypothetical, it often loses, and they are separate from the paper bot's record on the Dashboard. The game features hours Meeple made money, so what you see there is not its overall record. Meeple is not a broker-dealer or a registered investment adviser.
