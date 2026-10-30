# Meeple: Beat the Bot

A daily chart puzzle on imaginary data (the made-up ticker MEEP). Map the board, make five moves, and compare your result in R with the bot's.

Educational purposes only. Not investment advice. Imaginary data and simulated trading.

## Run it

```
npm install
npx vite          # dev server
npx vitest run    # unit tests
npx playwright test   # full-puzzle browser test
```

- Pages: `index.html`, `play.html`, `how-to-play.html`, `about.html`, `disclosures.html`
- Game: `src/game/` (generator, engine, scoring, stats, insights) and `src/pages/play.ts`
- Bot hook: `src/game/bot.ts` calls `POST /api/bot-move`
- API keys live only in server environment variables and never reach the browser.
