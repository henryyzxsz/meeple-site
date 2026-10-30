# Meeple

A game about how markets work. Make a call on SPY, see what four AI players think, and learn from both sides.

Educational purposes only. Not investment advice. Simulated trading with practice money; simulated results do not predict real results.

## Run it

```
npm install
npx vite                # dev server
npx vitest run          # unit tests
npx playwright test     # browser test (builds first: npx vite build)
```

- Page: `index.html`, a single page with hash routes (`#play`, `#scoreboard`, `#learn`, `#boardroom`, `#about`, `#disclosures`)
- Site shell, boardroom and live desks: `src/app.js`
- Player side (home cards, the round, scoreboard, Rulebook levels): `src/game/ui.js`
- Game rules, simulated rounds, streaks and levels: `src/game/rounds.ts`, `src/game/player.ts`
- Rulebook tools: `src/learn/payoff.ts`
- Styles: `src/styles/site.css` (the look), `pages.css` (layouts), `motion.css` (all animation)
- Server functions: `api/` and `lib/`. API keys live only in server environment variables and never reach the browser.

## Deploying

Vercel does not build this project (`buildCommand` in `vercel.json` is `echo prebuilt`). It serves `dist/` exactly as it is, so run `npx vite build` and include `dist/` before every deploy.
