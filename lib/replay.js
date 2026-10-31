// Builds a replay of Meeple's latest paper trades for /challenge. Each scene uses the real index, day and hour Meeple traded,
// with real 1-minute candles and the hour before as lookback. The public ledger keeps exact fills private, so option prices
// are simulated and Meeple's minute and return are estimated to match its real direction, hours and outcome.
const BOARD = "https://themeeple.vercel.app/api/boardroom";
const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const HEADERS = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36", accept: "application/json" };
const LOOKBACK = 60, CAPITAL = 5000, MULTIPLIER = 100, SPREAD = 0.02;
const VOL_FACTOR = { SPY: 1, QQQ: 1.25, IWM: 1.35 }, SIZE = { "1-2": 1, "3-9": 3, "10+": 10 };

const r2 = x => +x.toFixed(2);
const clock = (ts, opts) => new Date(ts * 1000).toLocaleString("en-US", { timeZone: "America/New_York", ...opts });
const etDay = ts => new Date(ts * 1000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const etHour = ts => +clock(ts, { hour: "numeric", hourCycle: "h23" });
const etMinute = ts => +clock(ts, { minute: "numeric" });
const hourName = h => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

// Normal distribution, for Black-Scholes pricing.
function cdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
function optionPrice(kind, spot, strike, vol, years) {
  const sd = vol * Math.sqrt(years), d1 = (Math.log(spot / strike) + (sd * sd) / 2) / sd, d2 = d1 - sd;
  return kind === "CALL" ? spot * cdf(d1) - strike * cdf(d2) : strike * cdf(-d2) - spot * cdf(-d1);
}
const minutesLeft = ts => Math.max(1, 960 - (etHour(ts) * 60 + etMinute(ts)));

function barsFrom(json) {
  const c = json?.chart?.result?.[0], q = c?.indicators?.quote?.[0];
  if (!c || !q) throw new Error("no bars");
  return (c.timestamp || []).map((time, i) => ({ time, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] || 0 }))
    .filter(b => [b.open, b.high, b.low, b.close].every(Number.isFinite) && etHour(b.time) * 60 + etMinute(b.time) >= 570 && etHour(b.time) < 16);
}

// Official daily closes. The last 1-minute candle can differ by a few cents from the closing auction.
function dailyCloses(json) {
  const c = json.chart.result[0], close = c.indicators.quote[0].close;
  return Object.fromEntries(c.timestamp.map((t, i) => [etDay(t), close[i]]).filter(([, v]) => Number.isFinite(v)));
}

// The pair of minutes inside Meeple's real hours that best fits its real result, with fills on the correct side of the spread.
function estimateTrade(candles, kind, trade, from) {
  const ask = kind === "CALL" ? "callAsk" : "putAsk", bid = kind === "CALL" ? "callBid" : "putBid";
  const goal = trade.result === "LOSS" ? (trade.exit_reason === "stop" ? -0.3 : -0.15) : trade.result === "WIN" ? 0.25 : 0;
  const entries = [], exits = [];
  candles.forEach((c, i) => { if (i < from) return; if (c.hour === trade.open_hour) entries.push(i); if (c.hour === trade.close_hour) exits.push(i); });
  let best = null;
  for (const a of entries) for (const b of exits) {
    if (b <= a) continue;
    const move = candles[b][bid] / candles[a][ask] - 1;
    const fits = goal === 0 || Math.sign(move) === Math.sign(goal), gap = Math.abs(move - goal) + (fits ? 0 : 10);
    if (!best || gap < best.gap) best = { gap, entryIndex: a, exitIndex: b };
  }
  if (!best) throw new Error("no window");
  return best;
}

function buildSession(trade, bars, vix, closes = {}) {
  const sym = trade.underlying, kind = trade.kind === "put" ? "PUT" : "CALL";
  const firstPlay = bars.findIndex(b => etDay(b.time) === trade.date && etHour(b.time) === trade.open_hour);
  const end = bars.findLastIndex(b => etDay(b.time) === trade.date && etHour(b.time) <= trade.close_hour);
  if (firstPlay < 0 || end <= firstPlay) throw new Error("no candles for that hour");
  const start = Math.max(0, firstPlay - LOOKBACK), window = bars.slice(start, end + 1), startIndex = firstPlay - start;
  const strike = Math.round(bars[firstPlay].close), vol = (Number.isFinite(vix) ? vix / 100 : 0.18) * (VOL_FACTOR[sym] || 1);
  // VWAP runs from each day's open, not from the start of the scene. Yahoo sometimes reports the day's running total as one
  // minute's volume, so a late bar that outweighs half the day so far is swapped for a normal recent minute.
  const vwaps = new Map();
  let day = "", pv = 0, volume = 0, recent = [];
  for (const b of bars) {
    if (etDay(b.time) !== day) { day = etDay(b.time); pv = 0; volume = 0; recent = []; }
    const normal = [...recent].sort((x, y) => x - y)[Math.floor(recent.length / 2)];
    const size = recent.length >= 30 && b.volume > volume / 2 ? normal : b.volume;
    recent = [...recent.slice(-29), size];
    pv += ((b.high + b.low + b.close) / 3) * size; volume += size;
    vwaps.set(b.time, volume ? r2(pv / volume) : r2(b.close));
  }
  const candles = window.map((b, i) => {
    const years = minutesLeft(b.time) / 525600, call = Math.max(optionPrice("CALL", b.close, strike, vol, years), 0.01), put = Math.max(optionPrice("PUT", b.close, strike, vol, years), 0.01);
    return { minute: i, time: b.time, hour: etHour(b.time), timeStr: clock(b.time, { hour: "numeric", minute: "2-digit" }), open: r2(b.open), high: r2(b.high), low: r2(b.low), close: r2(b.close), vwap: vwaps.get(b.time),
      callPrice: r2(call), putPrice: r2(put), callBid: r2(Math.max(call - SPREAD, 0.01)), callAsk: r2(call + SPREAD), putBid: r2(Math.max(put - SPREAD, 0.01)), putAsk: r2(put + SPREAD) };
  });
  const prior = bars.filter(b => etDay(b.time) < trade.date), lastDay = prior.length ? etDay(prior[prior.length - 1].time) : null, y = prior.filter(b => etDay(b.time) === lastDay);
  const today = bars.filter(b => etDay(b.time) === trade.date);
  const levels = [{ label: "Today's open", price: r2(today[0].open) }];
  if (y.length) levels.push({ label: "Prior high", price: r2(Math.max(...y.map(b => b.high))) }, { label: "Prior low", price: r2(Math.min(...y.map(b => b.low))) }, { label: "Prior close", price: r2(closes[lastDay] ?? y[y.length - 1].close) });
  const est = estimateTrade(candles, kind, trade, startIndex);
  const ask = candles[est.entryIndex][kind === "CALL" ? "callAsk" : "putAsk"];
  const contracts = Math.max(1, Math.min(SIZE[trade.size] || 1, Math.floor(CAPITAL / (ask * MULTIPLIER))));
  const dateLabel = new Date(`${trade.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return { id: `scene-${String(trade.id).replace(/[^\w-]/g, "-")}`, name: `Meeple's ${sym} trade`, dataSource: "simulated", description: "Real candles from an hour Meeple traded, with simulated option prices.", underlying: sym, dateLabel,
    initialCapital: CAPITAL, maxBudget: CAPITAL, contracts, multiplier: MULTIPLIER, startIndex, execution: "bid-ask", strike, levels,
    bot: { kind, entryIndex: est.entryIndex, exitIndex: est.exitIndex, result: trade.result, reason: trade.exit_reason }, candles: candles.map(({ hour, ...c }) => c) };
}

async function replay({ scene, fetcher = fetch } = {}) {
  const get = async url => { const r = await fetcher(url, { headers: HEADERS, signal: AbortSignal.timeout(7000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  const board = await get(BOARD);
  const ok = (board.notebook || []).filter(t => t.bot !== false && VOL_FACTOR[t.underlying] && ["call", "put"].includes(t.kind) && Number.isInteger(t.open_hour) && Number.isInteger(t.close_hour));
  if (!ok.length) throw new Error("no trades");
  const day = ok.map(t => t.date).sort().pop(), trades = ok.filter(t => t.date === day);
  const pick = trades.find(t => t.id === scene) || trades[0];
  const [bars, vix, closes] = await Promise.all([
    get(`${YAHOO}${pick.underlying}?range=5d&interval=1m`).then(barsFrom),
    get(`${YAHOO}%5EVIX?range=5d&interval=1d`).then(j => j.chart.result[0].meta.regularMarketPrice).catch(() => null),
    get(`${YAHOO}${pick.underlying}?range=5d&interval=1d`).then(dailyCloses).catch(() => ({})),
  ]);
  return { scenes: trades.map(t => ({ id: t.id, label: `${t.underlying} · ${hourName(t.open_hour)}` })), scene: pick.id, session: buildSession(pick, bars, vix, closes) };
}

module.exports = { replay, buildSession, barsFrom, optionPrice };
