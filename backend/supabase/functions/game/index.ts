var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};

// backend/game-core.js
var require_game_core = __commonJS({
  "backend/game-core.js"(exports, module) {
    "use strict";
    var CAPITAL = 1e4;
    var MULTIPLIER = 100;
    var SYMBOLS = /* @__PURE__ */ new Set(["SPY", "QQQ", "IWM"]);
    var SPEEDS = /* @__PURE__ */ new Set([1, 2, 5, 60, 120, 300]);
    var DURATIONS = /* @__PURE__ */ new Set([30, 60, 90, 120]);
    var MAX_QUOTE_AGE_MS = 6e4;
    var money = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
    function assert(condition, message) {
      if (!condition) throw new Error(message);
    }
    function validateMarketDay(day) {
      assert(day && SYMBOLS.has(day.symbol), "Unsupported index");
      assert(/^\d{4}-\d{2}-\d{2}$/.test(day.date), "Invalid market date");
      assert(Array.isArray(day.frames) && day.frames.length > 0, "Missing market frames");
      let previous = -Infinity;
      for (const frame of day.frames) {
        assert(Number.isInteger(frame.time) && frame.time > previous, "Frames must increase in time");
        assert(Number.isFinite(frame.close) && frame.close > 0, "Invalid index price");
        assert(frame.quotes && typeof frame.quotes === "object", "Missing option quotes");
        for (const [symbol, quote] of Object.entries(frame.quotes)) {
          assert(/^(SPY|QQQ|IWM)\d{6}[CP]\d{8}$/.test(symbol), "Invalid option contract");
          assert(Number.isFinite(quote.bid) && Number.isFinite(quote.ask) && quote.bid >= 0 && quote.ask > 0 && quote.ask >= quote.bid, "Invalid bid or ask");
          assert(Number.isInteger(quote.time) && quote.time <= frame.time && frame.time - quote.time <= MAX_QUOTE_AGE_MS, "Missing fresh quote");
        }
        previous = frame.time;
      }
      return day;
    }
    function startGame(day, { startIndex = 0, durationMinutes = 60, speed = 60, strategyVersion = "demo-v1" } = {}) {
      validateMarketDay(day);
      assert(Number.isInteger(startIndex) && startIndex >= 0 && startIndex < day.frames.length, "Invalid start time");
      assert(DURATIONS.has(durationMinutes), "Invalid window length");
      assert(SPEEDS.has(speed), "Invalid speed");
      return {
        date: day.date,
        symbol: day.symbol,
        startIndex,
        cursor: startIndex,
        durationMinutes,
        speed,
        strategyVersion,
        player: account(),
        meeple: account(),
        completed: false
      };
    }
    function account() {
      return { cash: CAPITAL, positions: {}, trades: [] };
    }
    function currentQuote(day, game, contract) {
      const quote = day.frames[game.cursor]?.quotes?.[contract];
      assert(quote, "Contract has no recorded quote at this time");
      return quote;
    }
    function contractParts(symbol) {
      const match = /^(SPY|QQQ|IWM)(\d{6})([CP])(\d{8})$/.exec(symbol);
      assert(match, "Invalid option contract");
      return { underlying: match[1], expiry: match[2], kind: match[3], strike: Number(match[4]) / 1e3 };
    }
    function requiredCollateral(positions) {
      let total = 0;
      const remainingLongs = new Map(Object.entries(positions).filter(([, quantity]) => quantity > 0));
      for (const [symbol, quantity] of Object.entries(positions)) {
        if (quantity >= 0) continue;
        const short = contractParts(symbol);
        let uncovered = -quantity;
        for (const [longSymbol, longQuantity] of remainingLongs) {
          if (uncovered === 0) break;
          if (longQuantity <= 0) continue;
          const long = contractParts(longSymbol);
          if (long.underlying !== short.underlying || long.expiry !== short.expiry || long.kind !== short.kind) continue;
          const covered = Math.min(uncovered, longQuantity);
          total += Math.abs(short.strike - long.strike) * MULTIPLIER * covered;
          remainingLongs.set(longSymbol, longQuantity - covered);
          uncovered -= covered;
        }
        if (uncovered) {
          assert(short.kind === "P", "Uncovered short calls need margin");
          total += short.strike * MULTIPLIER * uncovered;
        }
      }
      return money(total);
    }
    function mark(accountState, day, game) {
      let equity = accountState.cash;
      for (const [symbol, quantity] of Object.entries(accountState.positions)) {
        const quote = currentQuote(day, game, symbol);
        equity += quantity * (quantity > 0 ? quote.bid : quote.ask) * MULTIPLIER;
      }
      return money(equity);
    }
    function placeOrder(day, game, actor, legs) {
      assert(!game.completed, "Game has ended");
      assert(actor === "player" || actor === "meeple", "Unknown trader");
      assert(Array.isArray(legs) && (legs.length === 1 || legs.length === 2), "Use a single option or vertical spread");
      if (legs.length === 2) {
        const a = contractParts(legs[0].contract), b = contractParts(legs[1].contract);
        assert(a.underlying === b.underlying && a.expiry === b.expiry && a.kind === b.kind && a.strike !== b.strike, "Spread legs must share index, expiry and type");
        assert(legs[0].side !== legs[1].side && legs[0].quantity === legs[1].quantity, "Spread legs must have opposite sides and equal size");
      }
      const accountState = game[actor];
      const next = { ...accountState.positions };
      let cash = accountState.cash;
      const fills = [];
      for (const leg of legs) {
        const parts = contractParts(leg.contract);
        assert(parts.underlying === game.symbol, "Contract belongs to another index");
        assert(leg.side === "buy" || leg.side === "sell", "Invalid side");
        assert(Number.isInteger(leg.quantity) && leg.quantity > 0, "Invalid quantity");
        const quote = currentQuote(day, game, leg.contract);
        assert(quote.tradable !== false, "No recent option price is available for this trade");
        const price = leg.side === "buy" ? quote.ask : quote.bid;
        const signed = leg.side === "buy" ? leg.quantity : -leg.quantity;
        next[leg.contract] = (next[leg.contract] || 0) + signed;
        if (!next[leg.contract]) delete next[leg.contract];
        cash = money(cash - signed * price * MULTIPLIER);
        fills.push({ ...leg, price, time: day.frames[game.cursor].time });
      }
      assert(cash >= requiredCollateral(next), "Not enough cash or collateral");
      accountState.cash = cash;
      accountState.positions = next;
      accountState.trades.push(...fills);
      return { cash, equity: mark(accountState, day, game), fills };
    }
    function advance(day, game) {
      assert(!game.completed, "Game has ended");
      assert(game.cursor + 1 < day.frames.length, "End of recorded market day");
      game.cursor += 1;
      return { time: day.frames[game.cursor].time, playerEquity: mark(game.player, day, game), meepleEquity: mark(game.meeple, day, game) };
    }
    function finish(day, game) {
      assert(!game.completed, "Game has ended");
      const time = day.frames[game.cursor].time;
      for (const actor of ["player", "meeple"]) {
        const accountState = game[actor];
        for (const [contract, quantity] of Object.entries(accountState.positions)) {
          const side = quantity > 0 ? "sell" : "buy";
          const price = currentQuote(day, game, contract)[side === "buy" ? "ask" : "bid"];
          accountState.cash = money(accountState.cash + quantity * price * MULTIPLIER);
          accountState.trades.push({ contract, side, quantity: Math.abs(quantity), price, time, automatic: true });
        }
        accountState.positions = {};
      }
      game.completed = true;
      const playerReturn = Math.round((game.player.cash / CAPITAL - 1) * 100 * 1e6) / 1e6;
      const meepleReturn = Math.round((game.meeple.cash / CAPITAL - 1) * 100 * 1e6) / 1e6;
      return { playerReturn, meepleReturn, beatMeeple: playerReturn > meepleReturn, playerTrades: game.player.trades.length, meepleTrades: game.meeple.trades.length };
    }
    module.exports = { CAPITAL, validateMarketDay, startGame, placeOrder, advance, finish, mark };
  }
});

// backend/replay-clock.js
var require_replay_clock = __commonJS({
  "backend/replay-clock.js"(exports, module) {
    "use strict";
    function replayCursor({ frames, startIndex, startedAt, speed, endIndex = frames.length - 1, endTime = frames[endIndex]?.time, lastTradeAt = startedAt }, now) {
      if (!Array.isArray(frames) || !frames.length || !Number.isInteger(startIndex) || startIndex < 0 || startIndex >= frames.length) {
        throw new Error("Invalid replay frames");
      }
      if (![1, 2, 5, 60, 120, 300].includes(speed) || ![startedAt, lastTradeAt, now].every(Number.isFinite) || lastTradeAt < startedAt || lastTradeAt > now || now < startedAt) {
        throw new Error("Invalid server clock");
      }
      if (!Number.isInteger(endIndex) || endIndex < startIndex || endIndex >= frames.length || !Number.isFinite(endTime) || endTime < frames[endIndex].time || endTime > frames.at(-1).time) throw new Error("Invalid replay window");
      const end = endIndex;
      const target = frames[startIndex].time + (now - startedAt) * speed;
      const closeAt = startedAt + (endTime - frames[startIndex].time) / speed;
      const timeoutAt = lastTradeAt + 60 * 60 * 1e3;
      if (now >= timeoutAt && timeoutAt < closeAt) return { status: "timed_out", redirect: "/404", cursor: null };
      let low = startIndex;
      let high = end;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (frames[middle].time <= target) low = middle;
        else high = middle - 1;
      }
      return { status: now >= closeAt ? "completed" : "active", cursor: low };
    }
    module.exports = { replayCursor };
  }
});

// backend/strategy-game.js
var require_strategy_game = __commonJS({
  "backend/strategy-game.js"(exports, module) {
    "use strict";
    var { placeOrder, mark } = require_game_core();
    var VERSION = "meeple-game-active-v2";
    var MINUTE = 6e4;
    var NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    var clock = (time) => {
      const p = Object.fromEntries(NY.formatToParts(new Date(time)).map((x) => [x.type, x.value]));
      return Number(p.hour) * 60 + Number(p.minute);
    };
    var rounded = (n, places = 4) => Number(n.toFixed(places));
    var pct = (a, b) => b ? (a / b - 1) * 100 : null;
    function closedFiveMinute(frames) {
      const groups = /* @__PURE__ */ new Map();
      for (const frame of frames) {
        const bucket = Math.floor((frame.time - MINUTE) / (5 * MINUTE));
        if (!groups.has(bucket)) groups.set(bucket, []);
        groups.get(bucket).push(frame);
      }
      return [...groups.values()].filter((rows) => rows.length === 5 && rows.every((r, i) => !i || r.time - rows[i - 1].time === MINUTE)).map((rows) => ({
        time: rows[4].time,
        open: rows[0].open,
        high: Math.max(...rows.map((b) => b.high)),
        low: Math.min(...rows.map((b) => b.low)),
        close: rows[4].close,
        volume: rows.reduce((a, b) => a + (b.volume || 0), 0)
      }));
    }
    function features(bars) {
      if (bars.length < 2) return null;
      const last = bars.at(-1), previous = bars.at(-2);
      if (last.time - previous.time !== 5 * MINUTE) return null;
      const ema = (period) => bars.reduce((value, b, i) => i ? value + (b.close - value) * 2 / (period + 1) : b.close, 0);
      const volume = bars.reduce((n, b) => n + b.volume, 0);
      const vwap = volume ? bars.reduce((n, b) => n + (b.high + b.low + b.close) / 3 * b.volume, 0) / volume : null;
      const previousVolume = volume - last.volume;
      const previousVwap = previousVolume ? bars.slice(0, -1).reduce((n, b) => n + (b.high + b.low + b.close) / 3 * b.volume, 0) / previousVolume : null;
      const range = last.high - last.low, delta = last.close - last.open;
      const recent = bars.slice(-4), path = recent.slice(1).reduce((n, b, i) => n + Math.abs(b.close - recent[i].close), 0);
      const efficiency = path ? Math.abs(last.close - recent[0].close) / path : 0;
      return {
        time: last.time,
        minute: clock(last.time),
        price: last.close,
        previousClose: previous.close,
        high: last.high,
        low: last.low,
        previousHigh: previous.high,
        previousLow: previous.low,
        fast: ema(3),
        slow: ema(6),
        vwap,
        previousVwap,
        body: range ? Math.abs(delta) / range : 0,
        direction: Math.sign(delta),
        ret15: pct(last.close, bars[Math.max(0, bars.length - 4)].close),
        openingHigh: bars[0].high,
        openingLow: bars[0].low,
        chop: bars.length >= 4 && efficiency < 0.18,
        recentLow: Math.min(...bars.slice(-3).map((b) => b.low)),
        recentHigh: Math.max(...bars.slice(-3).map((b) => b.high))
      };
    }
    function signal(f) {
      if (!f || f.minute < 580 || f.minute >= 960) return null;
      const candidate = (trigger, kind, why) => ({ trigger, kind, why });
      if (f.vwap !== null && f.previousVwap !== null) {
        if (f.previousClose <= f.previousVwap && f.price > f.vwap && f.direction > 0) return candidate("vwap-reclaim", "call", "A completed candle reclaimed VWAP after trading below it.");
        if (f.previousClose >= f.previousVwap && f.price < f.vwap && f.direction < 0) return candidate("vwap-reject", "put", "A completed candle fell below VWAP after trading above it.");
      }
      if (f.minute <= 630) {
        if (f.previousClose <= f.openingHigh && f.price > f.openingHigh && f.direction > 0) return candidate("opening-break", "call", "Price closed above the first five-minute range.");
        if (f.previousClose >= f.openingLow && f.price < f.openingLow && f.direction < 0) return candidate("opening-break", "put", "Price closed below the first five-minute range.");
      }
      if (f.fast > f.slow && f.vwap !== null && f.price > f.vwap && f.ret15 >= 0.04 && f.price > f.previousClose && f.direction > 0) return candidate("trend", "call", "Short-term trend, VWAP and the latest completed candle point up.");
      if (f.fast < f.slow && f.vwap !== null && f.price < f.vwap && f.ret15 <= -0.04 && f.price < f.previousClose && f.direction < 0) return candidate("trend", "put", "Short-term trend, VWAP and the latest completed candle point down.");
      if (f.price > f.previousHigh && f.previousClose < f.fast && f.direction > 0) return candidate("turn", "call", "A completed candle broke the previous high after a pullback.");
      if (f.price < f.previousLow && f.previousClose > f.fast && f.direction < 0) return candidate("turn", "put", "A completed candle broke the previous low after a bounce.");
      return null;
    }
    function contextAllows(candidate, f) {
      const direction = candidate.kind === "call" ? 1 : -1;
      return !f.chop && f.body >= 0.2 && direction * (f.price - f.previousClose) > 0;
    }
    function step(day, game) {
      const frame = day.frames[game.cursor];
      const bars = closedFiveMinute(day.frames.slice(0, game.cursor + 1));
      const f = features(bars);
      const state = game.brain ||= {
        version: VERSION,
        entries: 0,
        lastEntry: null,
        lastLoss: null,
        lastDecision: null,
        realized: 0,
        position: null,
        thoughts: [],
        closedTrades: []
      };
      if (state.version !== VERSION) throw new Error("Unsupported strategy version");
      function thought(text) {
        state.thoughts.push({ time: frame.time, text });
      }
      function sell(quantity2, reason) {
        const p = state.position;
        const result = placeOrder(day, game, "meeple", [{ contract: p.contract, side: "sell", quantity: quantity2 }]);
        const profit = rounded((result.fills[0].price - p.entry) * quantity2 * 100, 2);
        state.realized = rounded(state.realized + profit, 2);
        p.realized = rounded(p.realized + profit, 2);
        p.remaining -= quantity2;
        thought(reason);
        if (!p.remaining) {
          if (p.realized < 0) state.lastLoss = frame.time;
          state.closedTrades.push({ ...p, exitTime: frame.time, profit: p.realized, reason });
          state.position = null;
          state.lastExit = frame.time;
        }
      }
      if (state.position) {
        const p = state.position;
        const q = frame.quotes[p.contract];
        if (q && q.tradable !== false) {
          p.peak = Math.max(p.peak, q.bid);
          const stop = Math.max(p.trimmed ? p.entry : p.entry * 0.5, p.peak >= p.entry * 1.75 ? p.peak * 0.4 : 0);
          const two = bars.filter((b) => b.time - 5 * MINUTE >= p.entryTime).slice(-2);
          const invalidated = two.length === 2 && two[1].time - two[0].time === 5 * MINUTE && two.every((b) => p.kind === "call" ? b.close < p.invalidation : b.close > p.invalidation);
          if (q.bid <= stop || invalidated) {
            sell(p.remaining, invalidated ? "The underlying broke the planned invalidation level for two completed candles." : "The option reached the strategy\u2019s stop.");
          } else {
            const gains = [0.25, 0.5, 0.75, 1, 1.5, 2, 5, 10, 20];
            let rung = -1;
            for (let i = p.rung; i < gains.length; i++) if (q.bid >= p.entry * (1 + gains[i])) rung = i;
            if (rung >= 0) {
              const cumulative = rung === 0 ? 0.5 : rung === 1 ? 0.75 : 0.75 + (rung - 1) * 0.25 / 7;
              const sold = p.original - p.remaining;
              const target = rung === gains.length - 1 ? p.original : Math.min(p.original, Math.max(sold + 1, Math.ceil(p.original * cumulative - 1e-9)));
              p.rung = rung + 1;
              p.trimmed = true;
              sell(target - sold, `The option reached the +${gains[rung] * 100}% profit-taking step.`);
            }
          }
        }
      }
      if (game.endIndex !== void 0 && game.cursor >= game.endIndex) return;
      if (!f) {
        if (!state.thoughts.length) thought("Building context from completed five-minute candles. The first entry check starts after two completed candles.");
        return;
      }
      if (state.lastDecision === f.time || frame.time - f.time >= 5 * MINUTE) return;
      state.lastDecision = f.time;
      if (state.position || state.entries >= 20 || state.realized <= -1e3 || state.lastEntry !== null && frame.time - state.lastEntry < 5 * MINUTE || state.lastLoss !== null && frame.time - state.lastLoss < 5 * MINUTE || state.lastExit !== void 0 && frame.time - state.lastExit < 5 * MINUTE) return;
      const candidate = signal(f);
      if (!candidate) {
        thought("No entry: the completed candles have not confirmed a breakout, VWAP move, trend or reversal.");
        return;
      }
      if (!contextAllows(candidate, f)) {
        thought("Entry skipped: the latest candle is too indecisive, choppy, or moving against the setup.");
        return;
      }
      const rank = null;
      const equity = mark(game.meeple, day, game);
      const budget = Math.min(game.meeple.cash, equity * 0.05);
      const options = (day.contracts || []).filter((c) => c.type === candidate.kind && frame.quotes[c.symbol]?.tradable !== false).filter((c) => frame.quotes[c.symbol]?.ask >= 0.5 && frame.quotes[c.symbol]?.ask * 100 <= budget).filter((c) => Math.abs(c.strike / f.price - 1) <= 0.01).sort((a, b) => Math.abs(a.strike - f.price * (candidate.kind === "call" ? 1.002 : 0.998)) - Math.abs(b.strike - f.price * (candidate.kind === "call" ? 1.002 : 0.998)));
      const contract = options[0];
      if (!contract) {
        thought("Entry skipped: no fresh contract meets the premium, strike-distance and five-percent position budget.");
        return;
      }
      const entry = frame.quotes[contract.symbol].ask;
      const quantity = Math.floor(budget / (entry * 100));
      if (quantity < 1) return;
      placeOrder(day, game, "meeple", [{ contract: contract.symbol, side: "buy", quantity }]);
      state.position = {
        contract: contract.symbol,
        kind: candidate.kind,
        entry,
        entryTime: frame.time,
        original: quantity,
        remaining: quantity,
        peak: entry,
        rung: 0,
        trimmed: false,
        realized: 0,
        invalidation: candidate.kind === "call" ? f.recentLow * 0.9997 : f.recentHigh * 1.0003,
        score: rank
      };
      state.lastEntry = frame.time;
      state.entries++;
      thought(`${candidate.why} The setup cleared the direction and risk checks. A break of the recent ${candidate.kind === "call" ? "low" : "high"} would weaken the idea.`);
    }
    function finalize(day, game) {
      const state = game.brain, p = state?.position;
      if (!p) return;
      const fill = game.meeple.trades.findLast((t) => t.automatic && t.contract === p.contract);
      if (!fill) return;
      const profit = rounded((fill.price - p.entry) * p.remaining * 100, 2);
      state.realized = rounded(state.realized + profit, 2);
      const reason = "The selected game window ended, so the remaining contracts were closed under the same rules as the player.";
      state.closedTrades.push({ ...p, remaining: 0, exitTime: fill.time, profit: rounded(p.realized + profit, 2), reason });
      state.thoughts.push({ time: fill.time, text: reason });
      state.position = null;
    }
    module.exports = { VERSION, closedFiveMinute, features, signal, contextAllows, step, finalize };
  }
});

// backend/news-context.js
var require_news_context = __commonJS({
  "backend/news-context.js"(exports, module) {
    "use strict";
    var UP = /\b(rally|rallies|surge|surges|gain|gains|higher|rebound|record high|stocks rise|shares rise)\b/i;
    var DOWN = /\b(fall|falls|drop|drops|lower|sell-off|selloff|plunge|stocks slide|recession fears)\b/i;
    var MARKET = /\b(fed|fomc|inflation|cpi|pce|payroll|jobs|treasury|yields|economy|stock market|wall street|s&p|nasdaq|russell|tariff)\b/i;
    function normalizeNews(articles, symbol) {
      const seen = /* @__PURE__ */ new Set();
      return articles.flatMap((n) => {
        const title = String(n.headline || n.title || "").replace(/<[^>]*>/g, "").slice(0, 500);
        const created = Date.parse(n.created_at || n.at), updated = Date.parse(n.updated_at || n.created_at || n.at);
        const relevant = (n.symbols || []).includes(symbol) || MARKET.test(title);
        if (!relevant || !title || !Number.isFinite(created) || !Number.isFinite(updated)) return [];
        const key = String(n.id || title);
        if (seen.has(key)) return [];
        seen.add(key);
        const up = UP.test(title), down = DOWN.test(title);
        return [{
          id: key,
          title,
          time: Math.max(created, updated),
          source: String(n.source || "Alpaca news").slice(0, 80),
          url: /^https:\/\//.test(n.url || "") ? n.url : null,
          direction: up && !down ? 1 : down && !up ? -1 : 0
        }];
      }).sort((a, b) => a.time - b.time);
    }
    function newsContext(day, time, direction) {
      const visible = (day.news || []).filter((n) => n.time <= time && n.time >= time - 4 * 36e5);
      const votes = visible.reduce((sum, n) => sum + n.direction, 0);
      const conflict = votes !== 0 && Math.sign(votes) !== direction;
      return {
        status: !visible.length ? "unavailable" : conflict ? "conflicting" : votes === 0 ? "mixed" : "confirming",
        sizeMultiplier: conflict ? 0.5 : 1,
        headlines: visible.slice(-5),
        explanation: !visible.length ? "Relevant historical news is unavailable; using chart rules." : conflict ? "Headline direction conflicts with the chart; the position budget is halved." : "Available historical headlines do not oppose this setup."
      };
    }
    async function importNews(request, symbol, from, until) {
      const rows = [];
      let token;
      try {
        for (let page = 0; page < 5; page++) {
          const query = new URLSearchParams({ start: from, end: until, limit: "50", sort: "asc", include_content: "false" });
          if (token) query.set("page_token", token);
          const response = await request("data", "/v1beta1/news?" + query);
          rows.push(...response.news || []);
          token = response.next_page_token;
          if (!token) break;
        }
        return { news: normalizeNews(rows, symbol), newsStatus: token ? "partial" : "available" };
      } catch {
        return { news: [], newsStatus: "unavailable" };
      }
    }
    module.exports = { normalizeNews, newsContext, importNews };
  }
});

// backend/strategy-responsive.js
var require_strategy_responsive = __commonJS({
  "backend/strategy-responsive.js"(exports, module) {
    "use strict";
    var { placeOrder, mark } = require_game_core();
    var { newsContext } = require_news_context();
    var VERSION = "meeple-game-responsive-v3";
    var CONFIG = Object.freeze({
      entryBudgetFraction: 0.1,
      conflictingNewsMultiplier: 0.5,
      stopLossPercent: 25,
      takeProfitPercent: 30,
      maximumHoldMinutes: 15,
      maximumSessionLoss: 1e3,
      maximumEntries: 20
    });
    var MINUTE = 6e4;
    var round = (n) => Math.round(n * 100) / 100;
    function features(frames) {
      const bars = frames.slice(-30), last = bars.at(-1), prev = bars.at(-2), before = bars.at(-3);
      if (!before || last.time - prev.time > 3 * MINUTE || prev.time - before.time > 3 * MINUTE) return null;
      const ema = (length) => bars.reduce((v, b, i) => i ? v + (b.close - v) * 2 / (length + 1) : b.close, 0);
      const volume = bars.reduce((sum, b) => sum + (b.volume || 0), 0);
      const vwap = volume ? bars.reduce((sum, b) => sum + (b.high + b.low + b.close) / 3 * (b.volume || 0), 0) / volume : null;
      const range = last.high - last.low;
      const avgVolume = bars.slice(0, -1).reduce((sum, b) => sum + (b.volume || 0), 0) / (bars.length - 1);
      return {
        last,
        prev,
        before,
        fast: ema(3),
        slow: ema(8),
        vwap,
        body: range ? Math.abs(last.close - last.open) / range : 0,
        relativeVolume: avgVolume ? (last.volume || 0) / avgVolume : 0
      };
    }
    function signal(f) {
      if (!f || f.vwap === null || f.body < 0.15) return null;
      const { last: a, prev: b, before: c } = f;
      for (const direction of [1, -1]) {
        const two = direction * (a.close - b.close) > 0 && direction * (b.close - c.close) > 0;
        const strong = f.body >= 0.65 && f.relativeVolume >= 1.5 && direction * (a.close - (direction === 1 ? b.high : b.low)) > 0;
        const aligned = direction * (a.close - f.vwap) > 0 && direction * (a.close - a.open) > 0;
        if (aligned && (two || strong) && direction * (f.fast - f.slow) > 0) return {
          kind: direction === 1 ? "call" : "put",
          direction,
          trigger: "trend",
          reason: strong && !two ? "A strong completed candle broke the prior range with elevated volume and VWAP agreement." : "Two completed candles confirmed the trend, with price and the short moving averages aligned with VWAP."
        };
        if (aligned && two && direction * (c.close - f.vwap) <= 0 && direction * (a.close - (direction === 1 ? b.high : b.low)) > 0) return {
          kind: direction === 1 ? "call" : "put",
          direction,
          trigger: "reversal",
          reason: "Two completed candles confirmed a reversal across VWAP and broke the prior candle range."
        };
      }
      return null;
    }
    function step(day, game) {
      const frame = day.frames[game.cursor];
      const brain = game.brain ||= { version: VERSION, entries: 0, realized: 0, position: null, thoughts: [], closedTrades: [], lastDecision: null, lastExit: null };
      if (brain.version !== VERSION) throw new Error("Unsupported strategy version");
      if (brain.lastDecision === frame.time) return;
      brain.lastDecision = frame.time;
      const thought = (text) => brain.thoughts.push({ time: frame.time, text });
      const f = features(day.frames.slice(0, game.cursor + 1));
      if (brain.position) {
        const p = brain.position, q = frame.quotes[p.contract];
        if (q && q.tradable !== false) {
          const change = (q.bid / p.entry - 1) * 100;
          const opposite = signal(f);
          const reason = change <= -CONFIG.stopLossPercent ? "The option reached the 25% loss trigger." : change >= CONFIG.takeProfitPercent ? "The option reached the 30% profit trigger." : frame.time - p.entryTime >= CONFIG.maximumHoldMinutes * MINUTE ? "The 15-minute holding window ended." : opposite && opposite.kind !== p.kind ? "Completed candles confirmed the opposite direction." : null;
          if (reason) {
            const fill = placeOrder(day, game, "meeple", [{ contract: p.contract, side: "sell", quantity: p.remaining }]).fills[0];
            const profit = round((fill.price - p.entry) * p.remaining * 100);
            brain.realized = round(brain.realized + profit);
            brain.closedTrades.push({ ...p, exitTime: frame.time, profit, reason, exitReason: reason });
            brain.position = null;
            brain.lastExit = frame.time;
            thought("Exit: " + reason);
          }
        }
        if (brain.position) return;
      }
      if (game.cursor >= game.endIndex || brain.lastExit === frame.time) return;
      if (brain.entries >= CONFIG.maximumEntries || mark(game.meeple, day, game) <= 1e4 - CONFIG.maximumSessionLoss) {
        thought("Skipped: the session risk limit was reached.");
        return;
      }
      const candidate = signal(f);
      if (!candidate) {
        thought("Watching: waiting for two directional candles or one strong volume-backed breakout.");
        return;
      }
      const news = newsContext(day, frame.time, candidate.direction);
      const budget = Math.min(game.meeple.cash, mark(game.meeple, day, game) * CONFIG.entryBudgetFraction * news.sizeMultiplier);
      const options = (day.contracts || []).filter((c) => c.type === candidate.kind && Math.abs(c.strike / frame.close - 1) <= 0.01).filter((c) => {
        const q = frame.quotes[c.symbol];
        return q && q.tradable !== false && q.ask >= 0.5 && q.ask * 100 <= budget;
      }).sort((a, b) => Math.abs(a.strike - frame.close) - Math.abs(b.strike - frame.close) || a.symbol.localeCompare(b.symbol));
      const contract = options[0];
      if (!contract) {
        thought("Skipped: the chart qualifies, but no available contract fits the position budget and near-the-money rules. " + news.explanation);
        return;
      }
      const entry = frame.quotes[contract.symbol].ask, quantity = Math.floor(budget / (entry * 100));
      placeOrder(day, game, "meeple", [{ contract: contract.symbol, side: "buy", quantity }]);
      brain.position = {
        contract: contract.symbol,
        kind: candidate.kind,
        entry,
        entryTime: frame.time,
        remaining: quantity,
        original: quantity,
        entryReason: candidate.reason,
        news,
        budget,
        trigger: candidate.trigger
      };
      brain.entries++;
      thought("Entry: " + candidate.reason + " " + news.explanation);
    }
    function finalize(day, game) {
      const brain = game.brain, p = brain?.position;
      if (!p) return;
      const fill = game.meeple.trades.findLast((t) => t.automatic && t.contract === p.contract);
      if (!fill) return;
      const reason = "The selected game window ended; remaining contracts closed using the same rules as the player.";
      brain.closedTrades.push({ ...p, remaining: 0, exitTime: fill.time, profit: round((fill.price - p.entry) * p.remaining * 100), reason, exitReason: reason });
      brain.thoughts.push({ time: fill.time, text: "Exit: " + reason });
      brain.position = null;
    }
    module.exports = { VERSION, CONFIG, features, signal, step, finalize };
  }
});

// backend/estimated-pricing.js
var require_estimated_pricing = __commonJS({
  "backend/estimated-pricing.js"(exports, module) {
    "use strict";
    var VERSION = "estimated-practice-v1";
    function cdf(x) {
      const t = 1 / (1 + 0.2316419 * Math.abs(x));
      const tail = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
      return x >= 0 ? 1 - tail : tail;
    }
    function estimate(contract, frame, closeTime) {
      const s = frame.close, k = contract.strike, t = Math.max(0, closeTime - frame.time) / (365 * 864e5);
      const intrinsic = Math.max(0, contract.type === "call" ? s - k : k - s);
      if (!t) return intrinsic;
      const sd = 0.35 * Math.sqrt(t), d1 = (Math.log(s / k) + sd * sd / 2) / sd, d2 = d1 - sd;
      return Math.max(intrinsic, contract.type === "call" ? s * cdf(d1) - k * cdf(d2) : k * cdf(-d2) - s * cdf(-d1));
    }
    function withEstimatedPrices(day, mode) {
      if (!mode || mode === "historical") return day;
      if (mode !== VERSION) throw new Error("Invalid pricing mode");
      const round = (n) => Math.round(n * 100) / 100;
      const frames = day.frames.map((frame) => {
        const quotes = { ...frame.quotes };
        for (const c of day.contracts || []) {
          if (quotes[c.symbol]?.tradable !== false && quotes[c.symbol]) continue;
          if (c.expiry !== day.date || !Number.isFinite(c.strike) || c.strike <= 0) continue;
          const value = estimate(c, frame, day.frames.at(-1).time), spread = Math.max(0.01, value * 0.025);
          quotes[c.symbol] = {
            bid: Math.max(0, round(value - spread)),
            ask: Math.max(0.01, round(value + spread)),
            time: frame.time,
            simulated: true,
            estimated: true,
            tradable: true,
            model: VERSION
          };
        }
        return { ...frame, quotes };
      });
      return { ...day, frames, pricing: {
        ...day.pricing,
        kind: VERSION,
        label: "Estimated prices allowed \xB7 practice only",
        description: "Missing or stale option prices use a fixed 35% volatility model, zero rates and same-day expiry. These are estimates, not recorded prices. This round cannot save competitive results or unlock stats."
      } };
    }
    module.exports = { VERSION, withEstimatedPrices, estimate };
  }
});

// backend/automatic-exits.js
var require_automatic_exits = __commonJS({
  "backend/automatic-exits.js"(exports, module) {
    "use strict";
    var { placeOrder } = require_game_core();
    function validateExit(settings, legs, game) {
      if (settings == null) return null;
      const { stopLossPercent = null, takeProfitPercent = null } = settings;
      if (stopLossPercent === null && takeProfitPercent === null) return null;
      for (const [value, max] of [[stopLossPercent, 99], [takeProfitPercent, 1e3]]) {
        if (value !== null && (!Number.isFinite(value) || value <= 0 || value > max)) throw new Error("Invalid automatic exit percentage");
      }
      if (legs.some((l) => game.player.positions[l.contract])) throw new Error("Automatic exits require a new position; close the existing contract first");
      if (legs.length === 1 && legs[0].side !== "buy") throw new Error("Automatic exits support long options and vertical spreads");
      return { stopLossPercent, takeProfitPercent };
    }
    function recordExit(game, fills, settings, id) {
      game.automaticExits = (game.automaticExits || []).filter((p) => !p.legs.some((l) => fills.some((f) => f.contract === l.contract)));
      if (!settings) return;
      const entryValue = fills.reduce((sum, f) => sum + (f.side === "buy" ? 1 : -1) * f.quantity * f.price * 100, 0);
      const width = fills.length === 2 ? Math.abs(Number(fills[0].contract.slice(-8)) - Number(fills[1].contract.slice(-8))) / 1e3 * 100 * fills[0].quantity : 0;
      const basis = entryValue > 0 ? entryValue : width + entryValue;
      if (basis <= 0) throw new Error("Invalid automatic exit risk basis");
      game.automaticExits.push({ id, ...settings, entryValue, basis, legs: fills.map(({ contract, quantity, side }) => ({ contract, quantity, side })), createdAt: fills[0].time });
    }
    function processExits(day, game) {
      const frame = day.frames[game.cursor], keep = [];
      for (const p of game.automaticExits || []) {
        if (p.legs.some((l) => (game.player.positions[l.contract] || 0) !== (l.side === "buy" ? l.quantity : -l.quantity))) continue;
        if (p.legs.some((l) => !frame.quotes[l.contract] || frame.quotes[l.contract].tradable === false)) {
          keep.push(p);
          continue;
        }
        const value = p.legs.reduce((sum, l) => {
          const q = frame.quotes[l.contract];
          return sum + (l.side === "buy" ? q.bid : -q.ask) * l.quantity * 100;
        }, 0);
        const change = (value - p.entryValue) / p.basis * 100;
        const reason = p.stopLossPercent !== null && change <= -p.stopLossPercent ? "stop-loss" : p.takeProfitPercent !== null && change >= p.takeProfitPercent ? "take-profit" : null;
        if (!reason) {
          keep.push(p);
          continue;
        }
        const fills = placeOrder(day, game, "player", p.legs.map((l) => ({ ...l, side: l.side === "buy" ? "sell" : "buy" }))).fills;
        for (const fill of fills) {
          fill.automatic = true;
          fill.exitReason = reason;
        }
      }
      game.automaticExits = keep;
    }
    module.exports = { validateExit, recordExit, processExits };
  }
});

// backend/strategy-active.js
var require_strategy_active = __commonJS({
  "backend/strategy-active.js"(exports, module) {
    "use strict";
    var { placeOrder, mark } = require_game_core();
    var VERSION = "meeple-replay-active-v1";
    var MINUTE = 6e4;
    var NY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    var clock = (time) => {
      const p = Object.fromEntries(NY.formatToParts(new Date(time)).map((x) => [x.type, x.value]));
      return Number(p.hour) * 60 + Number(p.minute);
    };
    var rounded = (n, places = 4) => Number(n.toFixed(places));
    var pct = (a, b) => b ? (a / b - 1) * 100 : null;
    function closedFiveMinute(frames) {
      const groups = /* @__PURE__ */ new Map();
      for (const frame of frames) {
        const bucket = Math.floor((frame.time - MINUTE) / (5 * MINUTE));
        if (!groups.has(bucket)) groups.set(bucket, []);
        groups.get(bucket).push(frame);
      }
      return [...groups.values()].filter((rows) => rows.length === 5 && rows.every((r, i) => !i || r.time - rows[i - 1].time === MINUTE)).map((rows) => ({
        time: rows[4].time,
        open: rows[0].open,
        high: Math.max(...rows.map((b) => b.high)),
        low: Math.min(...rows.map((b) => b.low)),
        close: rows[4].close,
        volume: rows.reduce((a, b) => a + (b.volume || 0), 0)
      }));
    }
    function features(bars) {
      if (bars.length < 7) return null;
      const recent = bars.slice(-7);
      if (recent.some((b, i) => i > 0 && b.time - recent[i - 1].time !== 5 * MINUTE)) return null;
      const closes = recent.map((b) => b.close);
      const changes = closes.slice(1).map((c, i) => c - closes[i]);
      const path = changes.reduce((a, c) => a + Math.abs(c), 0);
      const signs = changes.filter(Boolean).map(Math.sign);
      const flips = signs.slice(1).filter((s, i) => s !== signs[i]).length;
      const efficiency = path ? Math.abs(closes[6] - closes[0]) / path : 0;
      const gains = changes.slice(-5).reduce((a, c) => a + Math.max(0, c), 0);
      const losses = changes.slice(-5).reduce((a, c) => a + Math.max(0, -c), 0);
      const volume = bars.reduce((a, b) => a + b.volume, 0);
      const vwap = volume ? bars.reduce((a, b) => a + (b.high + b.low + b.close) / 3 * b.volume, 0) / volume : null;
      const last = bars.at(-1);
      const roundStep = 10 ** Math.floor(Math.log10(last.close)) / 20;
      return {
        minute: clock(last.time),
        time: last.time,
        price: last.close,
        ret15: pct(last.close, recent[3].close),
        early15: pct(recent[3].close, recent[0].close),
        fromOpen: pct(last.close, bars[0].open),
        vwap: pct(last.close, vwap),
        rnd: pct(last.close, Math.round(last.close / roundStep) * roundStep),
        efficiency,
        flips,
        chop: !path || efficiency < 0.25 && flips >= 3,
        rsi: gains + losses ? 100 * gains / (gains + losses) : 50,
        previousClose: recent[5].close,
        recentLow: Math.min(...bars.slice(-3).map((b) => b.low)),
        recentHigh: Math.max(...bars.slice(-3).map((b) => b.high))
      };
    }
    function signal(f, spyAbove200 = false) {
      if (!f || f.minute < 585 || f.minute >= 910) return null;
      if (Math.abs(f.early15) >= 0.15 && Math.abs(f.ret15) >= 0.12 && f.early15 > 0 !== f.ret15 > 0) {
        return { trigger: "turn", kind: f.ret15 > 0 ? "call" : "put", why: "A move reversed direction over the last two fifteen-minute windows." };
      }
      for (const level of ["vwap", "rnd"]) {
        if (f[level] !== null && Math.abs(f[level]) <= 0.03 && Math.abs(f.ret15) >= 0.05) {
          return { trigger: "level", level, kind: f.ret15 < 0 ? "call" : "put", why: `Price returned to the ${level === "vwap" ? "volume-weighted average" : "round-number level"}.` };
        }
      }
      if (spyAbove200 && Math.abs(f.ret15) >= 0.25 && f.early15 > 0 === f.ret15 > 0) {
        return { trigger: "momentum", kind: f.ret15 > 0 ? "call" : "put", why: "Both fifteen-minute windows moved in the same direction." };
      }
      return null;
    }
    function score(symbol, candidate, f) {
      const records = [[570, 5, 16], [600, 27, 42], [660, 13, 23], [780, 2, 8], [900, 5, 13]];
      const record = records.filter((r) => f.minute >= r[0]).at(-1);
      const tod = record ? (record[1] + 5) / (record[2] + 10) : 0.5;
      const own = { SPY: [12, 28], QQQ: [14, 20], IWM: [4, 5] }[symbol];
      const index = own ? (own[0] + 5) / (own[1] + 10) : 0.5;
      let trigger = { turn: 0.7, level: 0.62, momentum: 0.42 }[candidate.trigger];
      if (candidate.trigger === "level" && candidate.level === "rnd") trigger *= 0.85;
      const against = candidate.kind === "call" === f.fromOpen < 0;
      const context = f.fromOpen === 0 ? 0.5 : against ? 0.7 : 0.36;
      return rounded(0.45 * trigger + 0.25 * tod + 0.1 * index + 0.2 * context);
    }
    function contextAllows(candidate, f, peers = []) {
      const direction = candidate.kind === "call" ? 1 : -1;
      if (f.chop || direction * (f.price - f.previousClose) <= 0) return false;
      if (candidate.trigger === "momentum") {
        if (direction * (f.rsi - 50) <= 0) return false;
        const synchronized = peers.filter((p) => p && p.time === f.time);
        if (synchronized.length && synchronized.every((p) => direction * p.ret15 < 0)) return false;
      }
      return true;
    }
    function step(day, game, peerFrames = []) {
      const frame = day.frames[game.cursor];
      const bars = closedFiveMinute(day.frames.slice(0, game.cursor + 1));
      const f = features(bars);
      const state = game.brain ||= {
        version: VERSION,
        entries: 0,
        lastEntry: null,
        lastLoss: null,
        lastDecision: null,
        realized: 0,
        position: null,
        thoughts: [],
        closedTrades: []
      };
      if (state.version !== VERSION) throw new Error("Unsupported strategy version");
      function thought(text) {
        state.thoughts.push({ time: frame.time, text });
      }
      function sell(quantity2, reason) {
        const p = state.position;
        const result = placeOrder(day, game, "meeple", [{ contract: p.contract, side: "sell", quantity: quantity2 }]);
        const profit = rounded((result.fills[0].price - p.entry) * quantity2 * 100, 2);
        state.realized = rounded(state.realized + profit, 2);
        p.realized = rounded(p.realized + profit, 2);
        p.remaining -= quantity2;
        thought(reason);
        if (!p.remaining) {
          if (p.realized < 0) state.lastLoss = frame.time;
          state.closedTrades.push({ ...p, exitTime: frame.time, profit: p.realized, reason });
          state.position = null;
        }
      }
      if (state.position) {
        const p = state.position;
        const q = frame.quotes[p.contract];
        if (q && q.tradable !== false) {
          p.peak = Math.max(p.peak, q.bid);
          const stop = Math.max(p.trimmed ? p.entry : p.entry * 0.5, p.peak >= p.entry * 1.75 ? p.peak * 0.4 : 0);
          const two = bars.filter((b) => b.time - 5 * MINUTE >= p.entryTime).slice(-2);
          const invalidated = two.length === 2 && two[1].time - two[0].time === 5 * MINUTE && two.every((b) => p.kind === "call" ? b.close < p.invalidation : b.close > p.invalidation);
          if (clock(frame.time) >= 925 || q.bid <= stop || invalidated) {
            sell(p.remaining, invalidated ? "The underlying broke the planned invalidation level for two completed candles." : clock(frame.time) >= 925 ? "The strategy reached its afternoon exit deadline." : "The option reached the strategy\u2019s stop.");
          } else {
            const gains = [0.25, 0.5, 0.75, 1, 1.5, 2, 5, 10, 20];
            let rung = -1;
            for (let i = p.rung; i < gains.length; i++) if (q.bid >= p.entry * (1 + gains[i])) rung = i;
            if (rung >= 0) {
              const cumulative = rung === 0 ? 0.5 : rung === 1 ? 0.75 : 0.75 + (rung - 1) * 0.25 / 7;
              const sold = p.original - p.remaining;
              const target = rung === gains.length - 1 ? p.original : Math.min(p.original, Math.max(sold + 1, Math.ceil(p.original * cumulative - 1e-9)));
              p.rung = rung + 1;
              p.trimmed = true;
              sell(target - sold, `The option reached the +${gains[rung] * 100}% profit-taking step.`);
            }
          }
        }
      }
      if (!f || state.lastDecision === f.time || frame.time - f.time > 10 * MINUTE) return;
      state.lastDecision = f.time;
      if (state.position || state.entries >= 20 || state.realized <= -1e3 || state.lastEntry !== null && frame.time - state.lastEntry < 10 * MINUTE || state.lastLoss !== null && frame.time - state.lastLoss < 5 * MINUTE) return;
      const candidate = signal(f, day.context?.spyAbove200 === true);
      if (!candidate) return;
      const peers = peerFrames.map((frames) => features(closedFiveMinute(frames.filter((b) => b.time <= frame.time))));
      if (!contextAllows(candidate, f, peers)) {
        thought("The setup appeared, but the completed candles did not clear the context checks.");
        return;
      }
      const rank = score(day.symbol, candidate, f);
      const hourlyEntries = game.meeple.trades.filter((t) => t.side === "buy" && Math.floor(clock(t.time) / 60) === Math.floor(f.minute / 60)).length;
      const catchup = f.minute < 660 && f.minute % 60 >= 30 && !hourlyEntries && (!state.closedTrades.length || state.closedTrades.at(-1).profit >= 0);
      if (rank < (catchup ? 0.5 : 0.56)) return;
      const options = (day.contracts || []).filter((c) => c.type === candidate.kind && frame.quotes[c.symbol]?.tradable !== false).filter((c) => frame.quotes[c.symbol]?.ask >= 0.5 && frame.quotes[c.symbol]?.ask <= 2).sort((a, b) => Math.abs(a.strike - f.price * (candidate.kind === "call" ? 1.002 : 0.998)) - Math.abs(b.strike - f.price * (candidate.kind === "call" ? 1.002 : 0.998)));
      const contract = options[0];
      if (!contract) return;
      const entry = frame.quotes[contract.symbol].ask;
      const equity = mark(game.meeple, day, game);
      const quantity = Math.floor(Math.min(game.meeple.cash, equity * 0.05 * (catchup && rank < 0.56 ? 0.5 : 1)) / (entry * 100));
      if (quantity < 1) return;
      placeOrder(day, game, "meeple", [{ contract: contract.symbol, side: "buy", quantity }]);
      state.position = {
        contract: contract.symbol,
        kind: candidate.kind,
        entry,
        entryTime: frame.time,
        original: quantity,
        remaining: quantity,
        peak: entry,
        rung: 0,
        trimmed: false,
        realized: 0,
        invalidation: candidate.kind === "call" ? f.recentLow * 0.9997 : f.recentHigh * 1.0003,
        score: rank
      };
      state.lastEntry = frame.time;
      state.entries++;
      thought(`${candidate.why} The setup cleared the direction and risk checks. A break of the recent ${candidate.kind === "call" ? "low" : "high"} would weaken the idea.`);
    }
    module.exports = { VERSION, closedFiveMinute, features, signal, score, contextAllows, step };
  }
});

// backend/game-service.js
var require_game_service = __commonJS({
  "backend/game-service.js"(exports, module) {
    "use strict";
    var { startGame, placeOrder, finish, mark } = require_game_core();
    var { replayCursor } = require_replay_clock();
    var activeStrategy = require_strategy_game();
    var responsiveStrategy = require_strategy_responsive();
    var { withEstimatedPrices } = require_estimated_pricing();
    var { validateExit, recordExit, processExits } = require_automatic_exits();
    var strategies = { [responsiveStrategy.VERSION]: responsiveStrategy, [activeStrategy.VERSION]: activeStrategy, "meeple-replay-active-v1": require_strategy_active() };
    var UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    function validId(id) {
      if (!UUID.test(id || "")) throw new Error("Invalid request identifier");
      return id;
    }
    function publicState(row, day, state, status) {
      if (status === "abandoned" || status === "timed_out") return { id: row.id, status, redirect: "/404" };
      const frame = day.frames[state.cursor];
      return {
        id: row.id,
        status,
        date: day.date,
        index: day.symbol,
        strategyVersion: state.strategyVersion,
        startedAt: row.started_at,
        speed: state.speed,
        durationMinutes: state.durationMinutes,
        startIndex: state.startIndex,
        endIndex: state.endIndex ?? day.frames.length - 1,
        endTime: state.endTime ?? day.frames.at(-1).time,
        pricing: day.pricing,
        candles: day.frames.slice(0, state.cursor + 1).map(({ quotes, ...bar }) => bar),
        // Contract quotes are always from the currently revealed frame.
        contracts: (day.contracts || []).map((c) => ({ ...c, quote: frame.quotes[c.symbol] || null })),
        player: { ...state.player, equity: mark(state.player, day, state) },
        automaticExits: state.automaticExits || [],
        competitiveEligible: state.competitiveEligible !== false,
        pricingMode: state.pricingMode || "historical",
        brain: { explanationType: "Rule-based reconstruction", thoughts: state.brain?.thoughts || [] },
        result: state.completed ? { playerReturn: state.result?.playerReturn } : null,
        comparisonAvailable: status === "finished"
      };
    }
    async function gameCommand2({ accountId, action, input, now, repository }) {
      if (!UUID.test(accountId || "")) throw new Error("Sign in before starting");
      if (action === "setup") {
        const market = await repository.market(input.index);
        if (!market) throw new Error("Market day unavailable");
        const day2 = await repository.day(market.storage_path);
        return {
          date: day2.date,
          index: day2.symbol,
          pricing: day2.pricing,
          speeds: [60, 120, 300],
          durations: [60, 90, 120],
          startTimes: day2.frames.map((f, index) => ({ index, time: f.time })).filter((f) => f.time + 60 * 6e4 <= day2.frames.at(-1).time)
        };
      }
      if (action === "preview") {
        const market = await repository.market(input.index);
        if (!market) throw new Error("Market day unavailable");
        const day2 = await repository.day(market.storage_path);
        const start = input.startIndex;
        if (!Number.isInteger(start) || start < 0 || start >= day2.frames.length || day2.frames[start].time + 60 * 6e4 > day2.frames.at(-1).time) throw new Error("Invalid start time");
        const premarket = (day2.premarket || []).filter((b) => b.time <= day2.frames[0].time).map(({ time: time2, open, high, low, close, volume }) => ({ time: time2, open, high, low, close, volume }));
        return { date: day2.date, index: day2.symbol, startIndex: start, premarket, candles: day2.frames.slice(0, start + 1).map(({ quotes, ...bar }) => bar) };
      }
      if (action === "start") {
        const version = repository.activeStrategy ? await repository.activeStrategy() : activeStrategy.VERSION;
        const strategy2 = strategies[version];
        if (!strategy2) throw new Error("Unsupported strategy version");
        validId(input.requestId);
        if (![60, 120, 300].includes(input.speed) || ![60, 90, 120].includes(input.durationMinutes)) throw new Error("Invalid session speed or length");
        const market = await repository.market(input.index);
        if (!market) throw new Error("Market day unavailable");
        const day2 = withEstimatedPrices(await repository.day(market.storage_path), input.pricingMode);
        const state2 = startGame(day2, { startIndex: input.startIndex, durationMinutes: input.durationMinutes, speed: input.speed, strategyVersion: strategy2.VERSION });
        if (day2.frames[state2.cursor].time + state2.durationMinutes * 6e4 > day2.frames.at(-1).time) throw new Error("The selected window extends beyond market close");
        state2.endTime = day2.frames[state2.startIndex].time + state2.durationMinutes * 6e4;
        state2.endIndex = day2.frames.findLastIndex((f) => f.time <= state2.endTime);
        state2.marketPath = market.storage_path;
        state2.pricingMode = input.pricingMode || "historical";
        state2.competitiveEligible = state2.pricingMode === "historical";
        state2.brain = null;
        strategy2.step(day2, state2);
        const row2 = await repository.create({
          accountId,
          marketId: market.id,
          state: state2,
          closeSeconds: state2.durationMinutes * 60 / state2.speed,
          requestId: input.requestId
        });
        return publicState(row2, withEstimatedPrices(await repository.day(row2.state.marketPath), row2.state.pricingMode), row2.state, row2.status);
      }
      validId(input.gameId);
      if (action !== "state" && action !== "comparison") validId(input.requestId);
      const row = await repository.load(accountId, input.gameId, input.requestId || null);
      if (!row) throw new Error("Game unavailable");
      const state = structuredClone(row.state);
      if (state.detailsExpired) throw new Error("Detailed history expired; lifetime results remain available");
      const day = withEstimatedPrices(await repository.day(state.marketPath), state.pricingMode);
      if (row.receipt) return { ...publicState(row, day, state, row.status), receipt: row.receipt };
      const strategy = strategies[state.strategyVersion];
      if (!strategy) throw new Error("This strategy version is unavailable");
      if (action === "comparison") {
        if (row.status !== "finished") throw new Error("Finish the session before opening the comparison");
        return {
          date: day.date,
          index: day.symbol,
          pricing: day.pricing,
          result: state.result,
          playerTrades: state.player.trades,
          meepleTrades: state.meeple.trades,
          meepleReview: state.brain?.closedTrades || [],
          competitiveEligible: state.competitiveEligible !== false
        };
      }
      if (row.status !== "active") return publicState(row, day, state, row.status);
      if (!["state", "order", "cancel-exit", "finish", "abandon"].includes(action)) throw new Error("Unknown game action");
      const time = replayCursor({
        frames: day.frames,
        startIndex: state.startIndex,
        startedAt: Date.parse(row.started_at),
        speed: state.speed,
        endIndex: state.endIndex,
        endTime: state.endTime,
        lastTradeAt: Date.parse(row.last_trade_at)
      }, now);
      if (time.status === "timed_out" || action === "abandon") {
        return repository.commit({
          accountId,
          row,
          state,
          requestId: input.requestId || null,
          traded: false,
          status: time.status === "timed_out" ? "timed_out" : "abandoned",
          response: { id: row.id, status: time.status === "timed_out" ? "timed_out" : "abandoned", redirect: "/404" }
        });
      }
      const before = state.cursor;
      for (let i = state.cursor + 1; i <= time.cursor; i++) {
        state.cursor = i;
        processExits(day, state);
        strategy.step(day, state);
      }
      let traded = false;
      let status = "active";
      if (time.status === "completed" || action === "finish") {
        state.result = finish(day, state);
        state.automaticExits = [];
        strategy.finalize?.(day, state);
        status = "finished";
      } else if (action === "cancel-exit") {
        validId(input.exitId);
        state.automaticExits = (state.automaticExits || []).filter((p) => p.id !== input.exitId);
      } else if (action === "order") {
        if (!Array.isArray(input.legs) || input.legs.some((l) => !l || typeof l !== "object")) throw new Error("Invalid order legs");
        const openingLong = input.legs.filter((l) => l.side === "buy" && (state.player.positions[l.contract] || 0) + l.quantity > Math.max(0, state.player.positions[l.contract] || 0));
        if (input.legs.length === 1 && openingLong.some((l) => day.frames[state.cursor].quotes[l.contract]?.ask < 0.5)) {
          throw new Error("Opening single options requires a premium of at least $0.50");
        }
        if (input.legs.length === 2 && openingLong.length) {
          const debit = input.legs.reduce((sum, l) => {
            const q = day.frames[state.cursor].quotes[l.contract];
            return sum + (l.side === "buy" ? q?.ask || 0 : -(q?.bid || 0));
          }, 0);
          if (debit > 0 && debit < 0.5) throw new Error("Opening debit spreads requires a net premium of at least $0.50");
        }
        const exit = validateExit(input.automaticExit, input.legs, state);
        const order = placeOrder(day, state, "player", input.legs.map((l) => ({ contract: l.contract, side: l.side, quantity: l.quantity })));
        recordExit(state, order.fills, exit, input.requestId);
        traded = true;
      }
      const response = publicState(row, day, state, status);
      if (action === "state" && before === state.cursor && status === "active") return response;
      return repository.commit({ accountId, row, state, requestId: input.requestId || null, traded, status, response });
    }
    module.exports = { gameCommand: gameCommand2, publicState };
  }
});

// backend/supabase/functions/game/source.js
var { gameCommand } = require_game_service();
var PROJECT_ORIGIN = "https://themeeple.vercel.app";
var ALLOWED_ORIGINS = /* @__PURE__ */ new Set([PROJECT_ORIGIN, "http://localhost:4189"]);
var dayCache = /* @__PURE__ */ new Map();
Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  const cors = {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : PROJECT_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store"
  };
  const reply = (body, status = 200) => Response.json(body, { status, headers: cors });
  if (origin && !ALLOWED_ORIGINS.has(origin)) return reply({ error: "Origin not allowed" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (!["GET", "POST"].includes(request.method)) return reply({ error: "Method not allowed" }, 405);
  const project = Deno.env.get("SUPABASE_URL");
  const serverKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("authorization");
  if (!project || !serverKey) return reply({ error: "Server configuration incomplete" }, 503);
  if (!authorization?.startsWith("Bearer ")) return reply({ error: "Sign in to play" }, 401);
  let user;
  try {
    const response = await fetch(`${project}/auth/v1/user`, {
      headers: { apikey: serverKey, authorization },
      signal: AbortSignal.timeout(1e4)
    });
    if (!response.ok) return reply({ error: "Sign in to play" }, 401);
    user = await response.json();
    if (!user.id || user.is_anonymous) return reply({ error: "An account is required" }, 401);
  } catch {
    return reply({ error: "Sign-in verification unavailable" }, 503);
  }
  const adminHeaders = { apikey: serverKey, authorization: `Bearer ${serverKey}`, "Content-Type": "application/json" };
  async function rpc(name, body) {
    const response = await fetch(`${project}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15e3)
    });
    const result = await response.json();
    if (!response.ok) {
      if (String(result.message).includes("retry the request")) throw new Error("Game changed; retry the request");
      throw new Error("Game storage unavailable");
    }
    return result;
  }
  const repository = {
    activeStrategy: () => rpc("meeple_active_strategy", {}),
    market: (index) => rpc("meeple_load_market", { p_index: index }),
    async day(path) {
      if (!/^(SPY|QQQ|IWM)\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{64}\.json$/.test(path)) throw new Error("Invalid market path");
      if (dayCache.has(path)) return dayCache.get(path);
      const response = await fetch(`${project}/storage/v1/object/authenticated/meeple-market-days/${path}`, {
        headers: adminHeaders,
        signal: AbortSignal.timeout(15e3)
      });
      if (!response.ok) throw new Error("Market day unavailable");
      const day = await response.json();
      if (dayCache.size >= 6) dayCache.delete(dayCache.keys().next().value);
      dayCache.set(path, day);
      return day;
    },
    create: (args) => rpc("meeple_create_game", {
      p_account: args.accountId,
      p_day: args.marketId,
      p_strategy: args.state.strategyVersion,
      p_speed: args.state.speed,
      p_window: args.state.durationMinutes,
      p_state: args.state,
      p_close_seconds: args.closeSeconds,
      p_command: args.requestId
    }),
    load: (account, game, command) => rpc("meeple_load_game", { p_account: account, p_game: game, p_command: command }),
    commit: (args) => rpc("meeple_commit_game", {
      p_account: args.accountId,
      p_game: args.row.id,
      p_revision: args.row.revision,
      p_command: args.requestId,
      p_state: args.state,
      p_traded: args.traded,
      p_end: args.status,
      p_response: args.response
    })
  };
  try {
    const url = new URL(request.url);
    const raw = request.method === "POST" ? await request.text() : null;
    if (raw && raw.length > 16384) return reply({ error: "Request too large" }, 413);
    const input = raw ? JSON.parse(raw) : Object.fromEntries(url.searchParams);
    if (!input || typeof input !== "object" || Array.isArray(input)) return reply({ error: "Invalid request" }, 400);
    const action = input.action;
    if (!["setup", "preview", "start", "state", "order", "cancel-exit", "finish", "comparison", "abandon", "admin-status", "approve-strategy"].includes(action)) return reply({ error: "Unknown action" }, 400);
    if (["start", "order", "cancel-exit", "finish", "abandon"].includes(action) && request.method !== "POST") return reply({ error: "Use POST" }, 405);
    if (action === "admin-status") return reply(await rpc("meeple_admin_status", { p_account: user.id }));
    if (action === "approve-strategy") {
      if (request.method !== "POST") return reply({ error: "Use POST" }, 405);
      const { VERSION } = require_strategy_responsive();
      if (input.version !== VERSION) throw new Error("Unsupported strategy version");
      return reply(await rpc("meeple_approve_strategy", { p_account: user.id, p_version: input.version, p_digest: input.digest }));
    }
    const result = await gameCommand({ accountId: user.id, action, input, now: Date.now(), repository });
    return reply(result);
  } catch (error) {
    const message = String(error?.message || "Game request failed");
    if (message.includes("retry the request")) return reply({ error: message }, 409);
    const safe = [
      "Invalid",
      "requires",
      "Unknown",
      "Unsupported",
      "No recent",
      "Not enough",
      "Market day unavailable",
      "Detailed history expired",
      "Automatic exits",
      "Game unavailable",
      "Finish the session",
      "selected window",
      "strategy version",
      "Game has ended",
      "Recorded",
      "Opening",
      "Spread",
      "Contract",
      "Use a single"
    ];
    return reply({ error: safe.some((prefix) => message.includes(prefix)) ? message : "Game request unavailable" }, 400);
  }
});
