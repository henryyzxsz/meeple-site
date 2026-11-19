var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};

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

// backend/historical-pricing.js
var require_historical_pricing = __commonJS({
  "backend/historical-pricing.js"(exports, module) {
    "use strict";
    var MINUTE = 6e4;
    var MAX_TRADE_AGE = 5 * MINUTE;
    var round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
    function normalizeBars(bars) {
      const result = bars.map((bar) => ({
        time: Date.parse(bar.t) + MINUTE,
        open: bar.o,
        high: bar.h,
        low: bar.l,
        close: bar.c,
        volume: bar.v
      })).sort((a, b) => a.time - b.time);
      for (let i = 0; i < result.length; i++) {
        const b = result[i];
        if (!Number.isFinite(b.time) || ![b.open, b.high, b.low, b.close].every((n) => Number.isFinite(n) && n > 0) || b.low > Math.min(b.open, b.close) || b.high < Math.max(b.open, b.close) || i > 0 && b.time === result[i - 1].time) throw new Error("Invalid historical bar");
      }
      return result;
    }
    function buildMarketDay({ symbol, date, underlyingBars, optionBars }) {
      if (!["SPY", "QQQ", "IWM"].includes(symbol)) throw new Error("Unsupported index");
      const underlying = normalizeBars(underlyingBars);
      if (!underlying.length) throw new Error("Missing stock candles");
      const options = Object.entries(optionBars).map(([contract, bars]) => {
        if (!new RegExp(`^${symbol}\\d{6}[CP]\\d{8}$`).test(contract)) throw new Error("Invalid option contract");
        return { contract, bars: normalizeBars(bars), cursor: -1 };
      });
      if (!options.length) throw new Error("Missing option candles");
      const frames = underlying.map((bar) => {
        const quotes = {};
        for (const option of options) {
          while (option.cursor + 1 < option.bars.length && option.bars[option.cursor + 1].time <= bar.time) option.cursor++;
          const observed = option.bars[option.cursor];
          if (!observed) continue;
          const halfSpread = Math.max(0.01, observed.close * 0.025);
          quotes[option.contract] = {
            bid: Math.max(0, round(observed.close - halfSpread)),
            ask: round(observed.close + halfSpread),
            time: bar.time,
            observedAt: observed.time,
            simulated: true,
            tradable: bar.time - observed.time <= MAX_TRADE_AGE
          };
        }
        return { ...bar, quotes };
      });
      const openingTime = Date.parse(underlyingBars[0].t);
      if (openingTime === underlying[0].time - MINUTE) {
        const quotes = {};
        for (const [contract, bars] of Object.entries(optionBars)) {
          const first = bars.find((bar) => Date.parse(bar.t) === openingTime);
          if (!first) continue;
          const halfSpread = Math.max(0.01, first.o * 0.025);
          quotes[contract] = {
            bid: Math.max(0, round(first.o - halfSpread)),
            ask: round(first.o + halfSpread),
            time: openingTime,
            observedAt: openingTime,
            simulated: true,
            tradable: true
          };
        }
        frames.unshift({
          time: openingTime,
          open: underlying[0].open,
          high: underlying[0].open,
          low: underlying[0].open,
          close: underlying[0].open,
          volume: 0,
          quotes
        });
      }
      return {
        schema: 1,
        symbol,
        date,
        frames,
        pricing: {
          kind: "historical-bars-simulated-fills-v1",
          label: "Historical prices \xB7 simulated fills",
          description: "Buy and sell prices are simulated around the most recent completed option candle. Both sides use identical rules.",
          halfSpreadFraction: 0.025,
          minimumHalfSpread: 0.01,
          maxTradePriceAgeMs: MAX_TRADE_AGE
        }
      };
    }
    module.exports = { normalizeBars, buildMarketDay };
  }
});

// backend/alpaca-import.js
var require_alpaca_import = __commonJS({
  "backend/alpaca-import.js"(exports, module) {
    "use strict";
    var { importNews } = require_news_context();
    var { buildMarketDay, normalizeBars } = require_historical_pricing();
    function easternTimestamp(date, clock) {
      const guess = Date.parse(`${date}T${clock}:00Z`);
      const offsetName = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" }).formatToParts(new Date(guess)).find((p) => p.type === "timeZoneName").value;
      const offset = Number(offsetName.replace("GMT", ""));
      if (!Number.isFinite(offset)) throw new Error("Invalid market timezone");
      return new Date(guess - offset * 36e5).toISOString();
    }
    async function importLatestDay2({ symbol, now = /* @__PURE__ */ new Date(), request }) {
      if (!["SPY", "QQQ", "IWM"].includes(symbol)) throw new Error("Unsupported index");
      const end = now.toISOString().slice(0, 10);
      const start = new Date(now.getTime() - 30 * 864e5).toISOString().slice(0, 10);
      const calendar = await request("paper", `/v2/calendar?start=${start}&end=${end}`);
      const available = calendar.filter((d) => Date.parse(easternTimestamp(d.date, d.close)) < now.getTime()).sort((a, b) => b.date.localeCompare(a.date));
      if (!available.length) throw new Error("No completed market day is available");
      const session = available[0];
      const from = easternTimestamp(session.date, session.open);
      const until = easternTimestamp(session.date, session.close);
      const stock = await request("data", `/v2/stocks/${symbol}/bars?` + new URLSearchParams({
        timeframe: "1Min",
        start: from,
        end: until,
        feed: "iex",
        adjustment: "raw",
        limit: "1000"
      }));
      if (stock.next_page_token) throw new Error("Stock candle page is incomplete");
      const underlyingBars = (stock.bars || []).filter((b) => Date.parse(b.t) >= Date.parse(from) && Date.parse(b.t) < Date.parse(until));
      if (!underlyingBars.length) throw new Error("No underlying candles are available");
      if (Date.parse(underlyingBars[0].t) !== Date.parse(from)) throw new Error("The recorded day is missing its opening minute");
      const spot = underlyingBars[0].o;
      const bounds = { strike_price_gte: String(spot * 0.99), strike_price_lte: String(spot * 1.01) };
      const contractQuery = new URLSearchParams({
        underlying_symbols: symbol,
        expiration_date: session.date,
        limit: "1000",
        ...bounds
      });
      const pages = await Promise.all(["active", "inactive"].map((status) => request("paper", `/v2/options/contracts?${contractQuery}&status=${status}`)));
      if (pages.some((p) => p.next_page_token)) throw new Error("Contract list is incomplete");
      const unique = new Map(pages.flatMap((p) => p.option_contracts || []).map((c) => [c.symbol, c]));
      const contracts = ["call", "put"].flatMap((kind) => [...unique.values()].filter((c) => c.type === kind && c.underlying_symbol === symbol && c.expiration_date === session.date && Number(c.multiplier) === 100).sort((a, b) => Math.abs(Number(a.strike_price) - spot) - Math.abs(Number(b.strike_price) - spot)).slice(0, 5));
      if (contracts.filter((c) => c.type === "call").length < 2 || contracts.filter((c) => c.type === "put").length < 2) {
        throw new Error("Not enough standard calls and puts for this index day");
      }
      const options = await request("data", "/v1beta1/options/bars?" + new URLSearchParams({
        symbols: contracts.map((c) => c.symbol).join(","),
        timeframe: "1Min",
        start: from,
        end: until,
        limit: "10000"
      }));
      if (options.next_page_token) throw new Error("Option candle page is incomplete");
      const optionBars = Object.fromEntries(contracts.map((c) => [
        c.symbol,
        (options.bars?.[c.symbol] || []).filter((b) => Date.parse(b.t) >= Date.parse(from) && Date.parse(b.t) < Date.parse(until))
      ]).filter(([, bars]) => bars.length));
      if (Object.keys(optionBars).length < 4) throw new Error("Insufficient recorded option prices");
      const day = buildMarketDay({ symbol, date: session.date, underlyingBars, optionBars });
      if (day.frames.at(-1).time !== Date.parse(until)) throw new Error("The recorded day is missing its closing minute");
      day.contracts = contracts.map((c) => ({
        symbol: c.symbol,
        type: c.type,
        strike: Number(c.strike_price),
        expiry: c.expiration_date,
        multiplier: 100
      }));
      day.source = { provider: "Alpaca", underlyingFeed: "iex", options: "historical bars" };
      const early = easternTimestamp(session.date, "04:00");
      try {
        const pre = await request("data", `/v2/stocks/${symbol}/bars?` + new URLSearchParams({
          timeframe: "1Min",
          start: early,
          end: from,
          feed: "iex",
          adjustment: "raw",
          limit: "1000"
        }));
        day.premarket = pre.next_page_token ? [] : normalizeBars((pre.bars || []).filter((b) => Date.parse(b.t) >= Date.parse(early) && Date.parse(b.t) < Date.parse(from)));
      } catch {
        day.premarket = [];
      }
      Object.assign(day, await importNews(request, symbol, early, until));
      return day;
    }
    module.exports = { easternTimestamp, importLatestDay: importLatestDay2 };
  }
});

// backend/supabase/functions/alpaca-import/source.js
var { importLatestDay } = require_alpaca_import();
Deno.serve(async (request) => {
  const roleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  let keys = [];
  try {
    keys = Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}")).filter((k) => typeof k === "string" && k.length > 20);
  } catch {
  }
  const apiKey = request.headers.get("apikey");
  if (!(roleKey && request.headers.get("authorization") === `Bearer ${roleKey}` || apiKey && keys.includes(apiKey))) {
    return Response.json({ error: "Administrator access required" }, { status: 403 });
  }
  if (request.method !== "POST") return Response.json({ error: "Use POST" }, { status: 405 });
  const id = Deno.env.get("APCA_API_KEY_ID")?.trim();
  const secret = Deno.env.get("APCA_API_SECRET_KEY")?.trim();
  if (!id || !secret || !roleKey) return Response.json({ error: "Server configuration incomplete" }, { status: 503 });
  try {
    const { symbol } = await request.json();
    const day = await importLatestDay({ symbol, request: async (service, path2) => {
      const origin = service === "paper" ? "https://paper-api.alpaca.markets" : "https://data.alpaca.markets";
      const response = await fetch(origin + path2, { headers: { "APCA-API-KEY-ID": id, "APCA-API-SECRET-KEY": secret }, signal: AbortSignal.timeout(15e3) });
      if (!response.ok) throw new Error(`Alpaca ${service} returned ${response.status}`);
      return response.json();
    } });
    const content = JSON.stringify(day);
    const digestBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
    const digest = [...new Uint8Array(digestBytes)].map((n) => n.toString(16).padStart(2, "0")).join("");
    const path = `${day.symbol}/${day.date}/${digest}.json`;
    const base = Deno.env.get("SUPABASE_URL");
    const headers = { apikey: roleKey, authorization: `Bearer ${roleKey}`, "Content-Type": "application/json" };
    const uploaded = await fetch(`${base}/storage/v1/object/meeple-market-days/${path}`, {
      method: "POST",
      headers: { ...headers, "x-upsert": "true" },
      body: content
    });
    if (!uploaded.ok) throw new Error("Private market storage write failed");
    const published = await fetch(`${base}/rest/v1/rpc/meeple_publish_market_day`, {
      method: "POST",
      headers,
      body: JSON.stringify({ p_index: day.symbol, p_date: day.date, p_path: path, p_digest: digest })
    });
    if (!published.ok) throw new Error("Market catalog update failed");
    return Response.json({
      id: await published.json(),
      symbol: day.symbol,
      date: day.date,
      candles: day.frames.length,
      contracts: day.contracts.length,
      pricing: day.pricing.label
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = String(error?.message || "Import failed").replaceAll(id, "[redacted]").replaceAll(secret, "[redacted]").slice(0, 180);
    return Response.json({ error: message }, { status: 503 });
  }
});
