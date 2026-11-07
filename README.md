## Active game opponent

New games run Meeple’s active replay profile on the server. It uses completed-candle signals, explains its entry/wait decisions, and reveals its actual fills after the game. This is separate from Grok’s Alpaca paper bot. Existing runs keep their original strategy version.

## Fast rounds

The signed-in game offers 60-, 90- and 120-market-minute sessions. Normal playback reveals a 1-minute candle each second; 2 and 5 candles/second are optional. The server ends at the selected window. Candle movement is an animated OHLC reconstruction, not recorded tick data.

## Connected game update — November 4, 2026

The Play page now uses Supabase for Google sign-in, historical sessions, server-priced options/spreads, account results and daily unlocks. The welcome animation and site styling remain unchanged. See [BACKEND.md](BACKEND.md) for the contract and remaining limitations. `components/MeepleChallenge.tsx` is the fixed guest demo; `components/ConnectedChallenge.tsx` is the signed-in game. Only the public Supabase browser key is bundled. Brokerage secrets and strategy execution remain on Supabase.

# Meeple

**Make it make sense.** Meeple is our trading brain: a quant prototype that reads the market and makes decisions the way we do, then explains each one in plain English. Visitors can learn alongside it, or trade a real market hour with practice money and try to beat it.

Live at https://themeeple.vercel.app. Older versions of the site, including the original green site, the retired puzzle pages and `/lab`, are kept on the [`past-versions`](https://github.com/henryyzxsz/meeple-site/tree/past-versions) branch and in this repository's history.

## Get started

Requires Node 20 or later.

```sh
npm ci              # site and server dependencies
npm run setup       # the game's build tools, in ui-build/
npm run dev         # preview at http://localhost:4173
npm test            # every test in tests/
npm run typecheck   # the game's TypeScript
npm run build       # rebuilds the game into dist/assets/
```

The preview serves `dist/` the way Vercel does, with the redirects and security headers from `vercel.json`, and runs the API routes that need no keys (news, markets, replay, and the request form, which only logs locally). The Dashboard and paper-bot data need Vercel's private keys, so they are empty locally. Never put keys in this repository.

## How the site is organized

| Address | What it is | Where it lives |
|---|---|---|
| `/` | The welcome page: a short, cinematic introduction to Meeple, with a Product menu and tabs (Meeple, Dashboard, News, About us, Contact) that lead into Home | `dist/index.html` |
| `/home` | Home: the campaign, options basics and the game walkthrough, then Dashboard, News and About as sections of the same page | `dist/home.html` |
| `/challenge` | The game: trade an hour, then the reveal | `dist/challenge.html`, built from `components/` and `app/` |
| `/bot` | The paper bot, live | `dist/bot.html` |
| `/contact` | The contact form | `dist/contact.html` |
| `/privacy`, `/terms` | The fine print | `dist/privacy.html`, `dist/terms.html` |
| anything else | The 404 page | `dist/404.html` |

The welcome page's header has only the Product menu and an Enter Meeple button. Every other page's menu is Home, Play, Dashboard, News, About, Contact, and its logo goes back to the welcome page. Disclosures, Privacy, Terms and Versions are in the footers. Old addresses (`/play`, `/about`, `/disclosures`, `/how-to-play`, `/lab`, `/meet`, `/intro`, `/dashboard`) redirect in `vercel.json`, and links saved before Home moved (such as `/#news`) are sent on to `/home#news` by `shared/old-links.js`.

### Frontend: `dist/`

Vercel serves `dist/` as it is checked in; there is no site-wide build.

- `index.html` with `shared/welcome.css` and `shared/welcome.js`: the welcome page: the hero, the scroll story, the six views around Meeple, the two ways in, and the Product tabs. It needs no data and loads no other script besides the cookie choice.
- `home.html` with `assets/index-brain-*.js` and `assets/index-graphite-*.css`: the main site. Its sections switch by the address hash (`#scoreboard`, `#news`, `#about`), so links within Home scroll with JavaScript instead of using `#` links. The old home elements the main script writes to (`playsample`, `herotalk`, `hometoday`, `homeagents`, `homerecord`) stay in a hidden block; removing them would crash the script.
- `shared/intro.css`, `shared/intro.js`: Home's top section: the campaign, options basics, the flip cards, the game walkthrough and the scroll effects. The hero chart is a drawn illustration, not market data, and says so. The example trade card is a real replay from Nov 2, 2026.
- `shared/cinema.css`, `shared/cinema.js`: one look for every page, loaded last: calm daylight colors with soft glows, big headings, rounded white panels, dark pill buttons, a blurred sticky header, scroll reveals, a pointer glow on cards, and the Contact page layout.
- `shared/contact.js`: sends the Contact form to `/api/request`.
- `shared/site-extras.css`, `shared/site-extras.js`: the cookie banner, analytics that load only after Accept, form messages, and phone text sizes.
- `shared/news-desk.*`, `shared/headlines.js`: the News section.
- `shared/arena-desk.css`: the guest demo's extra styles.
- `shared/play.css`: the Play page around the game: the sign-in card, session setup, live account strip, chart and indicators, trade ticket, closed trades, Meeple's Brain with its six views, result, the Meeple trade story and daily results.
- `assets/shell-brain-*.js`: the bot page's shell. Its menu is a list near the top of the file.
- `sessions/sample-001.json`: the sample the game falls back to when live scenes are unavailable.

When you change a file in `dist/assets/`, give it a new name and update the pages that load it; those files are cached for a day.

### The game

- `components/ConnectedChallenge.tsx`: the signed-in game and the sign-in choice. It shows only what the server returns (fills, balances, errors); the trade estimate is labeled as a guide. Player stop-loss/take-profit, email-code login and unlocked Meeple daily stats are not shown because they are not ready.
- `components/MeepleChallenge.tsx`: the fixed guest demo and its reveal.
- `components/ConnectedChallenge.tsx` asks the server for the session state once a second, so new candles arrive in bursts. The live chart releases them one at a time at the session's pace, keeping a buffer under half a second at 2 and 5 candles a second, and catches up at once if it falls a few seconds behind.
- `components/ConnectedChallenge.tsx` also lists open positions right under the live chart, with their profit if closed now, a Close button each (spreads close as one two-leg order) and Close all. The ticket's Max button fills in the most contracts the cash covers under the server's collateral rule, priced with a 2% cushion.
- `components/PlayChart.tsx`: the chart both modes share. Candles keep a fixed width across the whole window, with a 15/30/60-minute look-back before the start, beginner indicators (VWAP, 9/21 trend lines, opening range, RSI) and a quick read. It also has small buy/sell marks (sells show their percent result) and a live candle that moves within its recorded range. Premarket candles, when given, are drawn first and shaded, with no indicators on them; the whole-day view can switch between 1- and 5-minute candles. Server candles are stamped with the end of their minute (the 9:30 candle reads 9:31).
- `components/PlanSession.tsx`: step 2 of 3 (Choose, Plan, Play). It shows the day from the open up to the chosen start. For starts up to 10:00 ET it also shows premarket, with premarket high and low as quick levels; later starts leave premarket out to keep the chart clean (`PREMARKET_UNTIL` in `ConnectedChallenge.tsx`). The player picks a lean, marks levels (by clicking the chart, with quick buttons, or by typing), writes a trigger and sets risk rules as reminders, then a 3-2-1 countdown starts the session. The plan stays beside the live chart, and the result shows how it went. The day preview comes from the `preview` game action (`index`, `startIndex` → `premarket` and `candles` up to that start, see `backend/game-service.js`). Premarket candles come from `backend/alpaca-import.js`, so a day only has them once it's imported again with the updated importer. IEX premarket is often only a few scattered trades, so when the server sends fewer than 200 premarket candles the page also asks Yahoo Finance through `/api/premarket` and uses whichever has more, filling Yahoo's usual 9:15–9:30 gap with the server's candles (`api/premarket.js`, `lib/premarket.js`; 1-minute bars for about a week, 5-minute bars for about two months), labels the source, and drops it if it doesn't meet the session's opening price within 2%. If the deployed function doesn't have it yet, the step says so and planning still works without the chart.
- `components/indicators.ts`: the chart math, closed-trade profit and percent from the server's fill prices, and the six views (Atlas, Echo, Shield, Nova, Orbit, Sage). The six views are a plain read of the revealed candles on screen, labeled as such. Meeple's own decisions and notes come from the server.
- `components/replay-engine.ts`: positions, fills, balances and results.
- `app/`: mounts the game into `challenge.html`.
- `build-replay.mjs`: bundles the game into `dist/assets/arena-*.js` and updates `challenge.html`. Remove the previous `arena-*.js` after building.
- `ui-build/`: the game's own dependencies (React, esbuild, TypeScript).

### Server: `api/` and `lib/`

These run as Vercel functions. Keys live in Vercel's environment settings only.

- `api/replay.js`, `lib/replay.js`, `lib/brain.js`: game scenes from recent hours on SPY, QQQ and IWM, with real 1-minute candles and simulated option prices. `lib/brain.js` is Meeple's game strategy: Gap and Go, Level Break, Opening Range Break and VWAP Reclaim on closed 5-minute bars, taken only when the other two indexes agree; VWAP Reclaim also needs ADX of at least 20. Each trade carries six views, a written thesis with its plan in dollars, and a review; skipped signals keep their reasons. It never sees later candles. The game features hours it made money and says so.
- `api/markets.js`, `lib/markets.js`: index levels, the VIX and year-to-date moves, from Yahoo Finance with FRED as a fallback. No keys. Each index card's line is one smooth curve from the previous close through that day's real 5-minute prices, scaled to the day's own range and always keeping the day's high and low, so a down day starts high and ends low and spikes stay visible; the year-to-date chart is separate. FRED's end-of-day numbers get no line.
- `api/news.js`, `lib/news.js`: the news briefing.
- `api/premarket.js`, `lib/premarket.js`: premarket candles (4:00 to 9:30 ET) for a recent SPY, QQQ or IWM game day, from Yahoo Finance. No keys. Used by the plan step only when the game server sends none.
- `api/boardroom.js`, `lib/desk.js`, `lib/tapetwin.js`: the Dashboard's paper-account data. `lib/tapetwin.js` here is a stand-in; the real trade-picking logic is private and is never committed.
- `api/paper-feed.js`: the paper bot snapshot for `/bot`, read from private Blob storage.
- `api/arena.js`: recorded sessions from private Blob storage.
- `api/request.js`: the access request form on Versions and the Contact form (saved with `kind` set to `access` or `contact`), with spam protection (a hidden field, a minimum fill time, a same-site check, and 5 requests per visitor every 10 minutes, counted per server instance).
- `backend-references.json`: where the backend files originally came from.

### Scripts and tests

- `scripts/preview.cjs`: the local preview (`npm run dev`).
- `scripts/test.mjs`: runs every `tests/*.test.cjs` and `*.test.mjs`.
- `scripts/make-brand-images.mjs`: redraws the icons and `dist/og-image.jpg` (`npm run images`).
- `scripts/fetch-sessions.mjs`: fetches recorded sessions.

## Rules worth keeping

- **Colors:** a calm, light palette: page `#f7f8fc`, ink `#1b2030`, secondary text `#535b6c`, blue `#2f62d6`, amber text `#985708`, green `#1f7a5c`, red `#b4433c`, with soft sky, peach, mint and lavender tints. Keep text at 4.5:1 contrast or better; the page audit checks it.
- **Fonts:** only Space Grotesk and IBM Plex Mono, both open source under the SIL Open Font License. Don't add system font names such as `-apple-system`, `system-ui`, `ui-monospace`, `SFMono-Regular` or `Menlo`; on Apple devices they load Apple's own fonts.
- **Security:** `vercel.json` sets HTTPS, security headers and a Content Security Policy. Browsers only run scripts from this site, plus inline scripts listed by fingerprint. If you edit an inline `<script>`, `npm test` fails and prints the new `sha256-…` value for `script-src`. `zod` is pinned through `overrides` because `@vercel/blob` pulls in an older one with a known issue; run `npm audit --omit=dev` before deploying. `/api/replay` only accepts real scene names.
- **Honesty:** keep "simulated", "practice money" and "not investment advice" labels, label the featured scenes as Meeple's best trades, and keep the game strategy separate from the paper bot's record.
- **Search and sharing:** `dist/robots.txt`, `dist/sitemap.xml` and each page's `<head>`. Add any new public page to the sitemap.
- **Analytics** need Web Analytics turned on in the Vercel project.

## Deployment

Vercel deploys `main` and serves `dist/` without rebuilding (`buildCommand` is `echo prebuilt`). Run `npm test` and commit the built files before deploying.
