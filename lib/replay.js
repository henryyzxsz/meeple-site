// Builds /challenge scenes. A scene is an hour of real 1-minute candles where Meeple's replay strategy traded, with the hour
// before as lookback. Meeple decides on closed 5-minute bars, and option prices are simulated from the candles and the VIX.
const brain = require("./brain");
const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const HEADERS = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36", accept: "application/json" };
const LOOKBACK = 60, CAPITAL = 5000, MULTIPLIER = 100, SPREAD = 0.02, MAX_SCENES = 8, BEST_RETURN = 0.05;
const SYMBOLS = ["SPY", "QQQ", "IWM"], VOL_FACTOR = { SPY: 1, QQQ: 1.25, IWM: 1.35 };

const r2 = x => +x.toFixed(2);
// One shared formatter: creating a new one per candle made this route take several seconds.
const ET = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const etParts = ts => { const p = Object.fromEntries(ET.formatToParts(new Date(ts * 1000)).map(x => [x.type, x.value])); return { etDay: `${p.year}-${p.month}-${p.day}`, etHour: +p.hour, etMinute: +p.minute }; };
const clock = (ts, opts) => new Date(ts * 1000).toLocaleString("en-US", { timeZone: "America/New_York", ...opts });
const etDay = ts => etParts(ts).etDay;
const hourName = h => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const dayName = d => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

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

function barsFrom(json) {
  const c = json?.chart?.result?.[0], q = c?.indicators?.quote?.[0];
  if (!c || !q) throw new Error("no bars");
  return (c.timestamp || []).map((time, i) => ({ time, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] || 0 }))
    .filter(b => [b.open, b.high, b.low, b.close].every(Number.isFinite))
    .map(b => ({ ...b, ...etParts(b.time) }))
    .filter(b => b.etHour * 60 + b.etMinute >= 570 && b.etHour < 16);
}

// Official daily closes. The last 1-minute candle can differ by a few cents from the closing auction.
function dailyCloses(json) {
  const c = json.chart.result[0], close = c.indicators.quote[0].close;
  return Object.fromEntries(c.timestamp.map((t, i) => [etDay(t), close[i]]).filter(([, v]) => Number.isFinite(v)));
}

const optionMid = (b5, kind, strike, vol) => Math.max(optionPrice(kind, b5.c, strike, vol, Math.max(1, 955 - b5.m) / 525600), 0.01);

/** Runs Meeple over every closed 5-minute bar. It sees each bar only after it closes. */
function runSymbol(sym, bars, vixes, peers = [], five = brain.enrich(brain.fiveMinute(bars))) {
  const volOf = day => (Number.isFinite(vixes[day]) ? vixes[day] / 100 : 0.18) * VOL_FACTOR[sym];
  const price = (b, kind, side, strike) => { const mid = optionMid(b, kind, strike, volOf(b.day)); return side === "buy" ? mid + SPREAD : Math.max(mid - SPREAD, 0.01); };
  const found = brain.scan(five, price, CAPITAL, peers), at = bar => five[bar].last;
  const plays = found.plays.map(p => ({ ...p, entryIndex: at(p.entryBar), exitIndex: at(p.exitBar), story: p.story.map(({ bar, text }) => ({ index: at(bar), text })), day: five[p.entryBar].day, hour: bars[at(p.entryBar)].etHour }));
  const passes = found.passes.map(({ bar, ...p }) => ({ ...p, index: at(bar) }));
  return { five, plays, passes, volOf };
}

/** The hours Meeple made at least 5%, newest first. These are chosen by result, so the game has to say so. If it had no winners, every hour stays in. */
function findScenes(sets, lastDay = null) {
  const seen = new Map();
  for (const { sym, plays } of sets) for (const p of plays) {
    const id = `${sym}-${p.day}-${p.hour}`;
    if (!seen.has(id)) seen.set(id, { id, sym, day: p.day, hour: p.hour, net: 0, label: `${sym} · ${dayName(p.day)} · ${hourName(p.hour)}` });
    seen.get(id).net += p.pnl;
  }
  const all = [...seen.values()], wins = all.filter(s => s.net >= CAPITAL * BEST_RETURN || s.day === lastDay), list = wins.length ? wins : all;
  return { bestOnly: wins.length > 0, scenes: list.sort((a, b) => b.day.localeCompare(a.day) || a.hour - b.hour || a.sym.localeCompare(b.sym)).slice(0, MAX_SCENES) };
}

/** The newest day with a full session. A day still trading doesn't count yet. */
const fullDay = bars => [...new Set(bars.map(b => b.etDay))].reverse().find(d => bars.some(b => b.etDay === d && b.etHour === 15 && b.etMinute >= 55)) || null;

/** Every Meeple trade on one day, wins and losses, against simply holding SPY that day. */
function sessionScore(sets, day, closes = {}) {
  const spy = sets.find(s => s.sym === "SPY").bars, today = spy.filter(b => b.etDay === day), before = spy.filter(b => b.etDay < day);
  if (!today.length || !before.length) return null;
  const priorDay = before[before.length - 1].etDay, prior = closes[priorDay] ?? before[before.length - 1].close, close = closes[day] ?? today[today.length - 1].close;
  const plays = sets.flatMap(s => s.plays.filter(p => p.day === day)), pnl = plays.reduce((a, p) => a + p.pnl, 0);
  const meeple = +((pnl / CAPITAL) * 100).toFixed(1), market = +((close / prior - 1) * 100).toFixed(1);
  return { date: dayName(day), trades: plays.length, wins: plays.filter(p => p.pnl > 0).length, meeple, market, beat: meeple > market };
}

function buildSession(sym, bars, run, day, hour, closes = {}) {
  const here = run.plays.filter(p => p.day === day && p.hour === hour);
  if (!here.length) throw new Error("no trade in that hour");
  const first = bars.findIndex(b => b.etDay === day && b.etHour === hour);
  const hourEnd = bars.findLastIndex(b => b.etDay === day && b.etHour === hour), end = Math.max(hourEnd, ...here.map(p => p.exitIndex));
  const start = Math.max(0, first - LOOKBACK), startIndex = first - start, shift = i => i - start, strike = Math.round(bars[first].close), vol = run.volOf(day), sizes = brain.cleanVolumes(bars);
  // VWAP runs from each day's open. EMAs and RSI show the latest closed 5-minute bar, the same numbers Meeple decides on.
  const closed = bars.map(() => null); let at = 0;
  bars.forEach((b, i) => { while (at + 1 < run.five.length && run.five[at + 1].last <= i) at++; if (run.five[at].last <= i) closed[i] = run.five[at]; });
  const vwaps = []; let d = "", pv = 0, v = 0;
  bars.forEach((b, i) => { if (b.etDay !== d) { d = b.etDay; pv = 0; v = 0; } pv += ((b.high + b.low + b.close) / 3) * sizes[i]; v += sizes[i]; vwaps.push(v ? pv / v : b.close); });
  const mid = (b, kind) => Math.max(optionPrice(kind, b.close, strike, vol, Math.max(1, 960 - (b.etHour * 60 + b.etMinute)) / 525600), 0.01);
  const candles = bars.slice(start, end + 1).map((b, i) => {
    const n = closed[start + i] || {}, call = mid(b, "CALL"), put = mid(b, "PUT");
    return { minute: i, time: b.time, timeStr: clock(b.time, { hour: "numeric", minute: "2-digit" }), open: r2(b.open), high: r2(b.high), low: r2(b.low), close: r2(b.close), vwap: r2(vwaps[start + i]), ema9: r2(n.e9 ?? b.close), ema21: r2(n.e21 ?? b.close), rsi: +(n.rsi ?? 50).toFixed(1), macd: +(n.hist ?? 0).toFixed(3), adx: +(n.adx ?? 0).toFixed(1),
      callPrice: r2(call), putPrice: r2(put), callBid: r2(Math.max(call - SPREAD, 0.01)), callAsk: r2(call + SPREAD), putBid: r2(Math.max(put - SPREAD, 0.01)), putAsk: r2(put + SPREAD) };
  });
  const prior = bars.filter(b => b.etDay < day), lastDay = prior.length ? prior[prior.length - 1].etDay : null, y = prior.filter(b => b.etDay === lastDay), today = bars.filter(b => b.etDay === day);
  const levels = [{ label: "Today's open", price: r2(today[0].open) }];
  if (y.length) levels.push({ label: "Prior high", price: r2(Math.max(...y.map(b => b.high))) }, { label: "Prior low", price: r2(Math.min(...y.map(b => b.low))) }, { label: "Prior close", price: r2(closes[lastDay] ?? y[y.length - 1].close) });
  const plays = here.map(({ entryBar, exitBar, day: _d, hour: _h, ...p }) => ({ ...p, entryIndex: shift(p.entryIndex), exitIndex: shift(p.exitIndex), story: p.story.map(e => ({ ...e, index: shift(e.index) })) })), lead = plays[0];
  // Signals Meeple saw in this hour but turned down, one per setup and direction so the list stays readable.
  const seenPass = new Set(), passes = (run.passes || []).filter(x => x.index >= first && x.index <= end && !seenPass.has(x.setup + x.kind) && seenPass.add(x.setup + x.kind)).slice(0, 6).map(x => ({ ...x, index: shift(x.index) }));
  return { id: `${sym}-${day}-${hour}`, name: `${sym} · ${hourName(hour)}`, dataSource: "simulated", description: "Real candles from an hour Meeple's replay strategy traded, with simulated option prices.", underlying: sym, dateLabel: `${dayName(day)}, ${day.slice(0, 4)}`,
    initialCapital: CAPITAL, maxBudget: CAPITAL, contracts: lead.contracts, multiplier: MULTIPLIER, startIndex, execution: "bid-ask", strike, levels, bot: { kind: lead.kind, entryIndex: lead.entryIndex, exitIndex: lead.exitIndex }, plays, passes, candles };
}

// Candles only change once a minute at most, so switching scenes shouldn't download everything again.
const CACHE_MS = 5 * 60 * 1000;
let cached = null;

async function replay({ scene, fetcher = fetch } = {}) {
  const get = async url => { const r = await fetcher(url, { headers: HEADERS, signal: AbortSignal.timeout(7000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  if (!cached || Date.now() - cached.at > CACHE_MS || fetcher !== fetch) {
    const [vixes, spyCloses, ...raw] = await Promise.all([
      get(`${YAHOO}%5EVIX?range=7d&interval=1d`).then(dailyCloses).catch(() => ({})),
      get(`${YAHOO}SPY?range=7d&interval=1d`).then(dailyCloses).catch(() => ({})),
      ...SYMBOLS.map(async sym => ({ sym, bars: barsFrom(await get(`${YAHOO}${sym}?range=7d&interval=1m`)) })),
    ]);
    const fives = raw.map(s => brain.enrich(brain.fiveMinute(s.bars))), maps = fives.map(f => new Map(f.map(b => [b.time, b])));
    const sets = raw.map((s, i) => ({ ...s, ...runSymbol(s.sym, s.bars, vixes, maps.filter((_, k) => k !== i), fives[i]) }));
    cached = { at: Date.now(), sets, spyCloses };
  }
  const { sets, spyCloses } = cached, lastDay = fullDay(sets.find(s => s.sym === "SPY").bars), { scenes, bestOnly } = findScenes(sets, lastDay);
  if (!scenes.length) throw new Error("no scenes");
  const pick = scenes.find(s => s.id === scene) || scenes[0], set = sets.find(s => s.sym === pick.sym);
  const closes = await get(`${YAHOO}${pick.sym}?range=7d&interval=1d`).then(dailyCloses).catch(() => ({}));
  return { bestOnly, last: lastDay ? sessionScore(sets, lastDay, spyCloses) : null, scenes: scenes.map(({ id, label }) => ({ id, label })), scene: pick.id, session: buildSession(pick.sym, set.bars, set, pick.day, pick.hour, closes) };
}

module.exports = { replay, buildSession, findScenes, fullDay, sessionScore, runSymbol, barsFrom, optionPrice };
