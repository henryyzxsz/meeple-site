// Premarket candles (4:00 to 9:30 ET) for a recorded game day, from Yahoo Finance. Planning context only:
// the game's own prices come from the game server, and these never price a trade.
const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const HEADERS = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36", accept: "application/json" };
const SYMBOLS = new Set(["SPY", "QQQ", "IWM"]);

// A wall-clock time in New York on that date, as a UTC timestamp in ms.
function eastern(date, clock) {
  const guess = Date.parse(`${date}T${clock}:00Z`);
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" }).formatToParts(new Date(guess)).find(p => p.type === "timeZoneName").value;
  return guess - Number(name.replace("GMT", "")) * 3_600_000;
}

// Yahoo stamps a bar with its start. The game stamps candles with the end of their minute, so this does too.
function fromChart(json, from, open, minutes) {
  const r = json?.chart?.result?.[0], q = r?.indicators?.quote?.[0];
  if (!r || !q) return [];
  return (r.timestamp || []).map((t, i) => ({ start: t * 1000, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] ?? 0 }))
    .filter(b => b.start >= from && b.start < open && [b.open, b.high, b.low, b.close].every(v => Number.isFinite(v) && v > 0))
    .map(b => ({ time: b.start + minutes * 60_000, open: +b.open.toFixed(2), high: +b.high.toFixed(2), low: +b.low.toFixed(2), close: +b.close.toFixed(2), volume: b.volume }));
}

/** 1-minute bars when Yahoo still has them (about a week back), else 5-minute bars (about two months). */
async function premarket(symbol, date, fetcher = fetch, now = Date.now()) {
  if (!SYMBOLS.has(symbol) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid request");
  const from = eastern(date, "04:00"), open = eastern(date, "09:30");
  if (!Number.isFinite(from) || open > now || now - open > 60 * 86_400_000) throw new Error("Invalid request");
  for (const [interval, minutes] of [["1m", 1], ["5m", 5]]) {
    const url = `${YAHOO}${symbol}?period1=${from / 1000}&period2=${open / 1000 + 60}&interval=${interval}&includePrePost=true`;
    try {
      const r = await fetcher(url, { headers: HEADERS, signal: AbortSignal.timeout(6000) });
      if (!r.ok) continue;
      const bars = fromChart(await r.json(), from, open, minutes);
      if (bars.length) return { symbol, date, minutes, bars, source: "Yahoo Finance" };
    } catch {}
  }
  return { symbol, date, minutes: 1, bars: [], source: "Yahoo Finance" };
}

module.exports = { premarket, fromChart, eastern };
