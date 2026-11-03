# Meeple

**Make it make sense.** Meeple is a campaign to make options and the stock market understandable for everyone. Visitors trade a real market hour with practice money, then see how Meeple, a rule-based trading bot, played the same hour and why, in plain English.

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
| `/` | Home: the campaign and introduction, then Dashboard, News and About as sections of the same page | `dist/index.html` |
| `/challenge` | The game: trade an hour, then the reveal | `dist/challenge.html`, built from `components/` and `app/` |
| `/bot` | The paper bot, live | `dist/bot.html` |
| `/privacy`, `/terms` | The fine print | `dist/privacy.html`, `dist/terms.html` |
| anything else | The 404 page | `dist/404.html` |

The menu on every page is Home, Play, Dashboard, News, About. Disclosures, Privacy, Terms and Versions are in the footers. Old addresses (`/play`, `/about`, `/disclosures`, `/how-to-play`, `/lab`, `/meet`, `/intro`) redirect in `vercel.json`.

### Frontend: `dist/`

Vercel serves `dist/` as it is checked in; there is no site-wide build.

- `index.html` with `assets/index-brain-*.js` and `assets/index-graphite-*.css`: the main site. Its sections switch by the address hash (`#scoreboard`, `#news`, `#about`), so links within Home scroll with JavaScript instead of using `#` links. The old home elements the main script writes to (`playsample`, `herotalk`, `hometoday`, `homeagents`, `homerecord`) stay in a hidden block; removing them would crash the script.
- `shared/intro.css`, `shared/intro.js`: the Home page: the campaign, options basics, the flip cards, the game walkthrough and the scroll effects. The hero chart is a drawn illustration, not market data, and says so. The example trade card is a real replay from Nov 2, 2026.
- `shared/cinema.css`, `shared/cinema.js`: one look for every page, loaded last: graphite with soft glows, big headings, rounded panels, pill buttons, a blurred sticky header, scroll reveals and a pointer glow on cards.
- `shared/site-extras.css`, `shared/site-extras.js`: the cookie banner, analytics that load only after Accept, form messages, and phone text sizes.
- `shared/news-desk.*`, `shared/headlines.js`: the News section.
- `shared/arena-desk.css`: the game's extra styles.
- `assets/shell-brain-*.js`: the bot page's shell. Its menu is a list near the top of the file.
- `sessions/sample-001.json`: the sample the game falls back to when live scenes are unavailable.

When you change a file in `dist/assets/`, give it a new name and update the pages that load it; those files are cached for a day.

### The game

- `components/MeepleChallenge.tsx`: the game screen and the reveal.
- `components/replay-engine.ts`: positions, fills, balances and results.
- `app/`: mounts the game into `challenge.html`.
- `build-replay.mjs`: bundles the game into `dist/assets/arena-*.js` and updates `challenge.html`. Remove the previous `arena-*.js` after building.
- `ui-build/`: the game's own dependencies (React, esbuild, TypeScript).

### Server: `api/` and `lib/`

These run as Vercel functions. Keys live in Vercel's environment settings only.

- `api/replay.js`, `lib/replay.js`, `lib/brain.js`: game scenes from recent hours on SPY, QQQ and IWM, with real 1-minute candles and simulated option prices. `lib/brain.js` is Meeple's game strategy: Gap and Go, Level Break, Opening Range Break and VWAP Reclaim on closed 5-minute bars, taken only when the other two indexes agree; VWAP Reclaim also needs ADX of at least 20. Each trade carries six views, a written thesis with its plan in dollars, and a review; skipped signals keep their reasons. It never sees later candles. The game features hours it made money and says so.
- `api/markets.js`, `lib/markets.js`: index levels, the VIX and year-to-date moves, from Yahoo Finance with FRED as a fallback. No keys.
- `api/news.js`, `lib/news.js`: the news briefing.
- `api/boardroom.js`, `lib/desk.js`, `lib/tapetwin.js`: the Dashboard's paper-account data. `lib/tapetwin.js` here is a stand-in; the real trade-picking logic is private and is never committed.
- `api/paper-feed.js`: the paper bot snapshot for `/bot`, read from private Blob storage.
- `api/arena.js`: recorded sessions from private Blob storage.
- `api/request.js`: the access request form, with spam protection (a hidden field, a minimum fill time, a same-site check, and 5 requests per visitor every 10 minutes, counted per server instance).
- `backend-references.json`: where the backend files originally came from.

### Scripts and tests

- `scripts/preview.cjs`: the local preview (`npm run dev`).
- `scripts/test.mjs`: runs every `tests/*.test.cjs` and `*.test.mjs`.
- `scripts/make-brand-images.mjs`: redraws the icons and `dist/og-image.jpg` (`npm run images`).
- `scripts/fetch-sessions.mjs`: fetches recorded sessions.

## Rules worth keeping

- **Fonts:** only Space Grotesk and IBM Plex Mono, both open source under the SIL Open Font License. Don't add system font names such as `-apple-system`, `system-ui`, `ui-monospace`, `SFMono-Regular` or `Menlo`; on Apple devices they load Apple's own fonts.
- **Security:** `vercel.json` sets HTTPS, security headers and a Content Security Policy. Browsers only run scripts from this site, plus inline scripts listed by fingerprint. If you edit an inline `<script>`, `npm test` fails and prints the new `sha256-…` value for `script-src`. `zod` is pinned through `overrides` because `@vercel/blob` pulls in an older one with a known issue; run `npm audit --omit=dev` before deploying. `/api/replay` only accepts real scene names.
- **Honesty:** keep "simulated", "practice money" and "not investment advice" labels, label the featured scenes as Meeple's best trades, and keep the game strategy separate from the paper bot's record.
- **Search and sharing:** `dist/robots.txt`, `dist/sitemap.xml` and each page's `<head>`. Add any new public page to the sitemap.
- **Analytics** need Web Analytics turned on in the Vercel project.

## Deployment

Vercel deploys `main` and serves `dist/` without rebuilding (`buildCommand` is `echo prebuilt`). Run `npm test` and commit the built files before deploying.
