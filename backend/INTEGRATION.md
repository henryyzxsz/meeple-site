# Website-to-backend contract

The shared site's current browser adapter is `components/meeple-client.ts`. Reuse it rather than creating another client ledger. Claude owns visual design; server rules stay here.

## Connection

POST JSON to `https://eiakzdguykdioacednlz.supabase.co/functions/v1/game`. Supply the signed-in user's `Authorization: Bearer <access_token>` and the project's public publishable key as `apikey`. The existing browser adapter already contains the public URL/key. Server credentials must never be used in the UI.

Current CORS origins: https://themeeple.vercel.app and http://localhost:4189. Google uses PKCE. Approved return URLs are `/challenge` on those two origins. Refresh expired sessions through the SDK; the UI can ask for sign-out/sign-in when refresh fails. Google secrets remain in Supabase/Google Cloud configuration.

## Actions

| action | Other input | Output |
| --- | --- | --- |
| setup | index | Recorded date, pricing, speeds `[60,120,300]`, durations `[60,90,120]`, startTimes `{index,time}`. |
| preview | index, startIndex | Candles from the open up to an offered start time, plus `premarket` (4:00 ET to the open, IEX, often missing minutes; empty for older imports). No quotes. Saves nothing and starts no clock. |
| start | index, startIndex, durationMinutes, speed, requestId | New public run; abandons another active run on that account. |
| state | gameId | Reached candles, current contract quotes, player's account, revealed Brain thoughts. |
| order | gameId, requestId, legs | Server-checked run after the action. |
| finish | gameId, requestId | Early close and own result; doesn't consume the saved daily completion. |
| comparison | gameId | Finished run only: both returns, both trade histories and Meeple's review. |
| abandon | gameId, requestId | Ended run with `/404` redirect. |

Mutation request IDs are UUIDs. Generate one per user action and keep it unchanged across retries, including token-refresh/network/HTTP-409 retries. Don't let polling swallow a click or submit two copies of the action. A lost response might follow a successful order; retry that command before accepting a new one.

Poll state about once per second while active. Server wall time advances even if the browser stalls. There is no pause or client-side seek endpoint. Process the server's status and errors rather than inventing local completions.

## Public run fields

- `id`, `status`, `date`, `index`, `strategyVersion`, `startedAt`.
- `speed`, `durationMinutes`, `startIndex`, `endIndex`, `endTime`.
- `candles`: only already revealed bars. `startIndex` and `endIndex` refer to the full day's frame indexes, not a chart's cropped lookback.
- `contracts`: symbol, call/put type, strike, expiry, multiplier and current quote or null.
- `player`: cash, equity, signed-quantity positions map, raw trade fills.
- `brain`: explanation type and revealed `{time,text}` thoughts.
- `result`: own playerReturn after finish; `comparisonAvailable` enables the reveal button.
- `savedResult` may be attached to the commit response; it is not guaranteed on every later state/receipt response. Absence alone is not proof that a run was unsaved.
- Timed-out/abandoned responses are intentionally shorter and may contain only id/status/redirect.

All historical times are milliseconds since epoch. `startedAt` is an ISO server timestamp. Dates are `YYYY-MM-DD`. Render market times in America/New_York. A minute bar becomes known at its end, so the opening 9:30 bar is timestamped 9:31. Missing minutes can mean fewer candles than market minutes; progress should use timestamps and the selected end, not array length alone.

## Trading

An order has one or two legs:

```json
{"action":"order","gameId":"<uuid>","requestId":"<uuid>","legs":[{"contract":"<symbol returned by this run>","side":"buy","quantity":1}]}
```

The server ignores browser-supplied prices and chooses the current historical simulated ask for a buy, bid for a sell. A vertical requires the same index/expiry/call-or-put type, different strikes, opposite sides and equal quantities. Show only contracts returned by this run, and mark null/stale quotes unavailable. New single long options need at least a $0.50 premium; new debit spreads need at least $0.50 net premium. Cash and collateral are checked on the server.

Positions are aggregated signed quantities, not durable spread-group objects. A two-leg spread close can be sent atomically using the inverse sides and matched quantity. Don't close protective legs sequentially in a way that creates an uncovered position. Player stop/take-profit orders, durable spread-group IDs, and lot-level best-trade metadata are not provided by this API.

## Results and account history

Show the player's own performance first, then **See how you did against Meeple**. Comparison returns `result`, `playerTrades`, `meepleTrades`, and `meepleReview`. Raw fills have contract, side, quantity, price, historical time and optional automatic-exit flag. Do not treat a sale's notional value as profit.

Use authenticated Supabase RPCs:

- `meeple_catalog()` lists the latest published metadata per index, without future prices.
- `meeple_my_summary()` returns Eastern `day`, `today` saved result rows, `unlockedIndexes`, and lifetime saved-session games/wins/losses/ties/meanReturn.

First completion per index/Eastern day wins the saved slot; later practice and strategy updates do not replace it. An older saved result can therefore show v1 even while a new practice run uses v2. Today rows include `game_id` and `strategy_version` in the actual database response; extend UI types when using these fields. Lifetime counts saved sessions, not every practice run.

Wins, including unsaved practice wins, unlock that index only until midnight Eastern. There is no leaderboard. Unlock flags are implemented; a separate full daily-bot-statistics endpoint is not.

## Strategy and UI boundaries

New runs use `meeple-game-active-v2`. It checks completed five-minute breakouts, VWAP moves, trend continuation and reversals, with a five-percent entry budget and risk exits. It can stay in cash when no setup/contract qualifies and explains that decision. This is not Grok's live/paper Alpaca bot or an actual Alpaca trade transcript. Existing runs retain legacy v1.

Use the returned Brain text for the existing character/meeting design. The backend does not generate a multi-character debate or claim that an invented conversation occurred in Alpaca. Actual Meeple fills remain hidden until the end comparison.

Guests get the fixed demo only. Full authenticated sessions must not fall back to guest/local account calculations when the server fails. Candle animation is a visual reconstruction from revealed OHLC, not a source of execution prices. Preserve the existing cinematic, navigation and theme while updating supported controls.


## November 13 additions

- `start` accepts `pricingMode: "historical" | "estimated-practice-v1"` (default historical).
- Runs include `pricingMode`, `competitiveEligible`, and `automaticExits`. Estimated practice never saves or unlocks.
- Contract quotes may include `estimated: true`; label these beside their prices.
- `order` may include `automaticExit: {stopLossPercent: number|null, takeProfitPercent: number|null}`. Only new long or spread positions support attached exits. Linked manual changes cancel them.
- `cancel-exit` requires gameId, requestId and exitId, and returns the updated Run. It does not count as trading activity.
- Automatic fills carry `exitReason: "stop-loss" | "take-profit"`; do not label these as session-end exits.
- Finished comparisons include entryReason/entryTime and exitReason on v3 trade reviews.
- `supabase.rpc('meeple_my_history', {p_before: null | ISO timestamp})` returns up to 30 own saved result rows, including trade arrays only within 90 days. Use the last completed_at to paginate.
- `gameRequest({action:'admin-status'})` returns `{isOwner:false}` to other accounts. An owner receives market dates, import outcomes, schedule flags, approximate database size and version details. No credentials are returned.
- Owner-only `approve-strategy` accepts version and digest copied from status. Approval selects the version for new starts; existing games remain pinned.
- All new UI uses existing styles. See components/AccountControls.tsx for account history and private administration.
