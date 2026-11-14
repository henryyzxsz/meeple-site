# Meeple backend update — November 13, 2026

## What Henry chose

News can reduce an existing chart trade to half size, but cannot start a trade.
When news is unavailable, Meeple uses its chart rules and says so. The game gets
a more active strategy with a consistent position budget. Players can choose
automatic loss/profit exits. Estimated option prices are allowed in a clearly
labeled practice mode that cannot save competitive results or unlock stats.
Detailed trade history lasts 90 days; daily result summaries stay for lifetime
statistics. Henry alone has the private status panel and can approve new strategy
versions. No paid feed, paid email service, AI service or brokerage execution was added.

## How the new opponent works

`strategy-responsive.js` is game-only version `meeple-game-responsive-v3`.
It checks each completed historical minute, allowing gaps of up to three minutes
between recent observations. It normally needs two directional candles, short
moving-average alignment and agreement with volume-weighted price. One strong
candle can qualify if it breaks the previous range with at least 1.5 times recent
volume. Confirmed reversals are also eligible. It does not buy just to guarantee
a trade, and cannot inspect the player or future candles.

Its budget is 10% of current equity (rounded down to whole contracts), or 5% when
historical headline direction conflicts. Contracts stay within 1% of the index
price and must cost at least $0.50. One position is open at a time. A position exits
at a 25% option-loss trigger, a 30% option-gain trigger, a confirmed opposing setup,
15 market minutes, or session end. New entries stop at a $1,000 session loss or
20 entries. This is an educational rule-based prototype, not a validated profitable
strategy. A trigger is not a guaranteed execution price.

News uses the existing Alpaca access during the daily import, bounded to five
pages of 50 metadata-only headlines. An unavailable feed does not fail the price
import. Relevant index/macro headlines are classified by explicit keyword rules,
not an AI model. Unknown/mixed headlines do not reduce size. Updated articles are
withheld until their update time. Current website RSS headlines cannot safely be
inserted into a past replay; the game uses timestamped historical headlines instead.
This is a causal safeguard based on Alpaca's documented created/updated fields:
https://docs.alpaca.markets/us/docs/historical-news-data

## Prices and optional exits

Recorded mode preserves the existing historical bars and simulated bid/ask fills.
Estimated practice fills only missing/stale option quotes, using same-day expiry,
fixed 35% annual volatility, zero rates, and a Black–Scholes approximation. It does
not calibrate itself to future prices and does not claim to reproduce actual IV.
Both sides use exactly the same resulting prices. Every estimated quote is marked.
Selecting this mode makes the whole run practice, even when no estimate is used.

An opening order can attach a stop-loss and/or take-profit. Both legs of a spread
close together. Debit positions use entry cost as their percentage basis; credit
spreads use maximum potential loss. Every skipped minute is evaluated on the server,
so a slow browser poll cannot miss an exit trigger. A stale quote delays execution
until a tradable quote appears. Manually changing a linked contract cancels its
automatic exit. Cancelling an exit does not reset the inactivity timer.

## Privacy, history and administration

`meeple_my_history` returns only the signed-in account's saved results, 30 per page.
Detailed trades are available for 90 days. A daily Supabase job compacts older
finished game states and command receipts; summary rows and their IDs remain so
lifetime counts cannot disappear. The owner panel shows import dates/statuses,
schedules, approximate database size, retention and strategy versions. It never
returns credentials or another player's detailed trades.

Owner IDs are stored privately in `meeple_private.owners`, set by the project owner
outside source control. No email-based client check authorizes administration.
All administrative requests validate a real Supabase user token before checking
the private owner list. Strategy approval checks the exact artifact digest. Existing
games keep their pinned version; only a new start picks the active strategy.

## UI integration

- Session setup adds Recorded prices / Allow estimates (practice).
- The order ticket adds optional stop and target percentages.
- Active exits are shown below open positions and can be cancelled.
- Estimates and practice-only results are explicitly labeled.
- The result review uses the recorded entry explanation rather than an exit reason.
- Saved history and the owner-only status panel reuse existing card styles.

No cinematic, navigation, palette, animation or public page layout was redesigned.

## Deployment order

1. Apply migration 008 and run `supabase/tests/game_controls.sql` (rollback-only fixtures).
2. Add the already-authorized owner's verified account UUID to the private owner table.
3. Register the v3 artifact with migration 009 (initially inactive).
4. Deploy the rebuilt `game` and `alpaca-import` function bundles.
5. Activate the approved v3 artifact through `meeple_approve_strategy` or the owner panel.
6. Deploy the matching website build and verify a signed-in practice round.
7. Refresh the current index imports through the existing private import queue to include historical news.

To roll back the opponent, activate the previously registered v2 version as the
project owner; retain v3 code so existing games can finish. Database additions are
backward-compatible. Do not remove result tables or rerun old foundation migrations.
