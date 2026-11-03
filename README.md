# Meeple — current shared website

This branch contains the graphite, blue, and amber website currently published at https://themeeple.vercel.app, including the options replay at `/challenge` and the four-voice Meeple meeting at `/#meeple`.

## Get started

Requires Node 20+ and Python 3 for the simple local preview.

```sh
npm ci
npm run setup:replay
npm run build
npm run typecheck
npm test
npm run dev
```

Open http://localhost:4173. The local static preview supports the mock game; Vercel supplies the server APIs. Configure any required secrets privately in Vercel, never in this repository.

## Current code

- `dist/`: complete, checked-in production frontend, including HTML, JavaScript, styles, artwork and mock session JSON. Vercel serves this directory.
- `components/MeepleChallenge.tsx`: editable React replay interface.
- `components/replay-engine.ts`: deterministic positions, fills, balances and results.
- `app/`: React mounting code and Next-compatible page wrapper.
- `build-replay.mjs`: builds the replay into `dist/assets/` and updates its fingerprint in `dist/challenge.html`.
- `ui-build/`: isolated replay dependencies with a lockfile.
- `api/arena.js`: read-only private Blob catalog and recorded session reader.
- `lib/brain.js`: Meeple's replay strategy: Gap and Go, Level Break, Opening Range Break and VWAP Reclaim on closed 5-minute bars, taken only when the other two indexes agree. VWAP Reclaim also needs ADX of at least 20. Each trade carries six views (trend, momentum, setup and risk, volume, other indexes, big picture), a written thesis with its plan in dollars, and a review after the exit. Signals it skipped are kept with the reasons. It never sees later candles. The game features the hours it made money and tells players that.
- `api/replay.js`, `lib/replay.js`: builds `/challenge` scenes from the recent hours that strategy traded on SPY, QQQ and IWM, using real 1-minute candles and simulated option prices.
- `api/markets.js`, `lib/markets.js`: index levels, the VIX and year-to-date moves for the News tab, from Yahoo Finance with FRED as an end-of-day fallback. No keys.
- `dist/shared/news-desk.js`, `dist/shared/news-desk.css`: the News tab. Edit these directly.
- Existing `api/`, `lib/`, backend dependencies and other scripts are preserved from the shared repository.
- `tests/replay-engine.test.mjs` and `tests/arena-api.test.cjs`: 13 offline checks.

The restored shell was recovered from the deployed site, so its active HTML/CSS/JavaScript lives in `dist/`. Older `src/`, `public/`, root `index.html` and Vite configuration are retained for reference; they do not recreate the current design. `build:legacy` rebuilds that older site and replaces `dist/`: do not run it for this release. The normal build intentionally rebuilds only the editable replay and preserves the restored shell.

## Behavior and data status

Intro action is Play. Learn, Play, Bot, Lab and Beat the Bot are absent from navigation; Boardroom is renamed Meeple. Home, dashboard and meeting use the consistent theme.

A visitor is assigned a stable session from the latest published recorded day. The replay and four-voice meeting use the same session. Recorded purchases use ask prices and closes use bid prices; bot returns come from recorded fills. Meeting explanations are reconstructions from logged reasons, not recordings of a real AI debate.

No eligible real quote recording is published yet. The site explicitly falls back to a labeled, unranked mock. No Alpaca trader, credentials, private trading journals or hosting subscription is included or started by this website update. The Render worker remains uncreated at the user's request; intended future window is 06:30 Pacific to exchange close.

## Site basics

`dist/shared/site-extras.js` and `.css` load on every page. They hold the cookie banner, the Vercel Web Analytics loader (only runs after Accept), form error messages, and the phone text sizes.

- Pages: `dist/privacy.html`, `dist/terms.html` and `dist/404.html`. Vercel shows `404.html` for unknown addresses.
- Home page: the intro lives in the `#home` section of `dist/index.html`, styled by `dist/shared/intro.css` and run by `intro.js`. `/meet` and `/intro` redirect to `/`. Its buttons scroll with JavaScript instead of `#` links, because the site switches sections by the address hash. The old home elements the main script writes to (`playsample`, `herotalk`, `hometoday`, `homeagents`, `homerecord`) stay in a hidden block; removing them would crash the script. The hero chart is a drawn illustration, not market data, and says so. The example trade card is a real replay from Nov 2, 2026.
- Shared look: `dist/shared/cinema.css` and `cinema.js` load last on every public page and give the whole site one look: graphite with soft glows, big headings, rounded panels, pill buttons, a blurred sticky header, scroll reveals and pointer glow on cards.
- Menu: Home, Play, Dashboard, News, About on every page. Disclosures, Privacy, Terms and Versions are in the footers. The bot page's menu comes from a list in `assets/shell-brain-*.js`.
- Fonts: only Space Grotesk and IBM Plex Mono, both open source under the SIL Open Font License. Don't add system font names such as `-apple-system`, `system-ui`, `ui-monospace`, `SFMono-Regular` or `Menlo`; on Apple devices they load Apple's own fonts.
- Search and sharing: `dist/robots.txt`, `dist/sitemap.xml`, and the tags in each page's `<head>`. If a public page is added, add it to the sitemap too.
- Images: run `node scripts/make-brand-images.mjs` to redraw the icons and `dist/og-image.jpg`.
- Security headers and redirects: `vercel.json`. `/about`, `/disclosures` and `/how-to-play` redirect because those older pages describe a retired puzzle.
- Content Security Policy: also in `vercel.json`. Browsers only run scripts from this site, plus the inline scripts listed by fingerprint. If you edit an inline `<script>` in a page, `npm test` fails and prints the new `sha256-…` value to put in `script-src`. Fonts may come from Google Fonts; everything else must come from this site.
- Dependencies: `package.json` pins `zod` to a fixed version through `overrides`, because `@vercel/blob` pulls in an older one with a known issue. Run `npm audit --omit=dev` before deploying.
- `/api/replay` only accepts real scene names, so made-up values can't skip the CDN cache.
- Spam: `api/request.js` has a hidden field, a minimum fill time, a same-site check and a limit of 5 requests per visitor every 10 minutes. The limit lives in memory, so each server instance counts separately.
- Analytics need Web Analytics turned on in the Vercel project.

## Deployment

`vercel.json` serves checked-in `dist/` without rebuilding the older Vite site. Run the checks above and commit the regenerated frontend before deployment. Retain all existing backend source. `backend-references.json` records the original deployment provenance; the backend source itself is already present in this shared repository.

Public leaderboards, verified scoring and bot training remain future work.
