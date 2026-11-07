> Active opponent update: new runs use meeple-game-active-v2, a game-only profile using closed five-minute opening-range breaks, VWAP reclaims/rejections, trend continuation and reversals. Entries budget at most 5% of Meeple equity and use the same server ledger and available contracts as the player. Old runs remain pinned to v1. The live/paper Alpaca bot is unchanged. The strategy may still wait when no setup or suitable contract exists.

> Fast-session update: choose 60, 90 or 120 market minutes. Normal speed is 60× market time (one 1-minute candle per second); 120× and 300× are optional. The server ends at the selected window, not the rest of the day. Animated candle paths are visual reconstructions within the revealed OHLC range and do not set fill prices.

# Meeple backend connection — November 4, 2026

Design and cinematic ownership stays with Claude. Latest website base: GitHub `henryyzxsz/meeple-site`, commit `bf108f669d6299ec50edb4c87350e88c61e2602a`, now live at https://themeeple.vercel.app. The Play page now connects to Supabase through components/ConnectedChallenge.tsx and meeple-client.ts, retaining the existing site styles.

## Available now

Supabase project https://eiakzdguykdioacednlz.supabase.co hosts the private market-day cache, authenticated game API, own-result history and daily index unlocks. Google sign-in has been tested in the browser through the local game callback. Twenty-six local tests and two database transaction test suites pass. The deployed API rejects unsigned requests with HTTP 401.

`POST /functions/v1/game` accepts JSON and a signed-in user's `Authorization: Bearer <access_token>`. The website's public Supabase key may be supplied as `apikey`. Never put a service-role key, Alpaca key or Google client secret in the website. CORS currently allows https://themeeple.vercel.app and http://localhost:4189.

| action | Other input | Result |
| --- | --- | --- |
| setup | index: SPY / QQQ / IWM | Date, pricing disclosure, startTimes, durations 60/90/120, speeds 60/120/300 |
| preview | index, startIndex (one of setup's startTimes) | The day's candles from the open up to that start, plus premarket candles (4:00 ET to the open, empty for days imported before premarket was kept), without option quotes; saves nothing and starts no clock |
| start | index, startIndex, durationMinutes, speed, requestId | New active game, abandoning the account's prior active game |
| state | gameId | Current server-timed state; advances due decisions |
| order | gameId, requestId, legs | Server-priced order; one or two legs |
| finish | gameId, requestId | Ends early, closes positions, returns own result |
| comparison | gameId | Finished games only: both returns, both trade paths, Meeple review |
| abandon | gameId, requestId | Resets run and returns /404 redirect |

`requestId` is a UUID generated once for each user action. On a network failure or HTTP 409 retry with that same UUID. Do not generate another UUID on retry: a completed order might otherwise execute twice. Other errors should be displayed, not blindly retried.

Example order legs: `[{"contract":"SPY261103C00753000","side":"buy","quantity":1}]`. Use actual contract symbols returned in the current game's `contracts`; this example is not a promise that a contract is offered.

Both balances start at $10,000. Positions are a contract-to-signed-quantity map, and trades contain contract, side, quantity, price and historical timestamp. An active response contains revealed candles, current quotes, the player's ledger and rule-based Brain thoughts. It withholds Meeple's trades and equity. `comparisonAvailable` becomes true after finish. Keep the user's performance above the comparison button labeled **See how you did against Meeple**. Timeout/abandon return `redirect: /404`.

Poll `state` while playing; one-second polling is used for this prototype. Display data returned by the server rather than advancing a local account ledger. Speed is selected before start, with no pause. The server uses wall time regardless of browser tab activity. Trading actions alone reset the one-hour idle timer.

With a signed-in Supabase client, call `rpc('meeple_catalog')` to list published index metadata and `rpc('meeple_my_summary')` for own saved results, lifetime totals and today's unlocked indexes. Users cannot call private state/score-writing RPCs. The first completed session per index per Eastern day is saved; later practice cannot overwrite it. Early finish does not consume the saved completion. Wins in practice can still unlock that index until midnight Eastern.

## Pricing and strategy disclosures

Data is actual Alpaca historical underlying/option bars, initially 10 near-opening contracts per index. November 3 data is currently published. IEX missing minutes are kept missing. A close is not available until its minute finishes. Fills use **simulated** bid/ask: half-spread max($0.01, 2.5% of last option close), with orders blocked when that observed price is over five minutes old. Forced session exits use the last available mark on both sides. Label **Historical prices · simulated fills**; never call these recorded exchange bid/ask quotes.

The server strategy is a prototype adaptation of the original Python entry triggers, ranking and active exits. Entry scores are tested against the Python modules. It does not execute the whole Python bot: prior-day levels, 200-day context, peer confirmation and event-calendar inputs are not yet imported. Momentum is disabled without the required 200-day context. Explanations are rule-based reconstructions, not actual Alpaca decision transcripts. No brokerage orders are sent.

Single new long options require at least a $0.50 premium; new debit spreads require at least $0.50 net premium. These are initial educational filters, not a guarantee against speculative outcomes. Cash/collateral validation applies equally to Meeple and the player.

## Remaining before integrated launch

- Google sign-in and account queries are connected. Production callback validation is part of release verification.
- The signed-in Play UI uses server balances, a $10,000 reset, multiple positions and vertical spreads. It cannot pause. It polls every five seconds and reveals comparison after finishing.
- Guest demo uses only the fixed sample JSON, stores no guest trades, and is resettable. Analytics are disabled on the game route.
- Schedule bounded daily imports. Importer works but is still manual.
- Confirm public email-code delivery. Built-in email-provider enablement alone is not proof that arbitrary visitors can receive codes.
- Define and implement the unlocked Meeple daily-stat view. Account history/unlock records already exist, but no aggregate daily bot-stat endpoint has been published.

No billing upgrade, paid market-data purchase or paid compute service has been enabled. The $0 budget remains a hard requirement.
