// Meeple's replay strategy. It runs four playbooks on closed 5-minute candles, and every decision uses only what has already
// happened, so it can be wrong just like a person. It teaches a rule-based process and is separate from the paper bot's private logic.
// The rules were chosen on 40 days of real candles, scored with wins capped so a lucky trade can't flatter them, and checked on 20 later days.
const PLAYBOOKS = {
  gapGo: { name: "Gap and Go", stopAtr: 1.5, targetAtr: 1, hold: 6, withTrend: true, breakevenAtr: 0.5 },
  levels: { name: "Level Break", stopAtr: 1, targetAtr: 2, hold: 6, withTrend: false },
  orb: { name: "Opening Range Break", stopAtr: 1, targetAtr: 1, hold: 6, withTrend: true },
  reclaim: { name: "VWAP Reclaim", stopAtr: 1.5, targetAtr: 1.5, hold: 6, withTrend: true },
};
const ORDER = ["gapGo", "levels", "orb", "reclaim"];
const RULES = { firstEntry: 585, lastEntry: 900, flatBy: 925, allIn: 0.4, maxContracts: 10, gapMin: 0.15, gapEnd: 615, peersNeeded: 2, cooldownAfterLoss: 3, cooldownAfterWin: 1 };

const d2 = x => x.toFixed(2);
const r1 = x => x.toFixed(1);
const hourMin = m => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")}`;

/** Minutes since midnight, Eastern. */
const minuteOf = b => b.etHour * 60 + b.etMinute;

/** Yahoo sometimes reports the day's running total as one minute's volume, so swap those for a normal recent minute. */
function cleanVolumes(bars) {
  let day = "", vol = 0, recent = [];
  return bars.map(b => {
    if (b.etDay !== day) { day = b.etDay; vol = 0; recent = []; }
    const sorted = [...recent].sort((x, y) => x - y), size = recent.length >= 30 && b.volume > vol / 2 ? sorted[Math.floor(sorted.length / 2)] : b.volume;
    recent = [...recent.slice(-29), size]; vol += size;
    return size;
  });
}

/** Rolls 1-minute bars into closed 5-minute bars. `last` is the 1-minute index where each one closed. */
function fiveMinute(bars) {
  const sizes = cleanVolumes(bars), out = [];
  bars.forEach((b, i) => {
    const m = minuteOf(b), slot = m - ((m - 570) % 5), top = out[out.length - 1];
    if (top && top.day === b.etDay && top.m === slot) { top.h = Math.max(top.h, b.high); top.l = Math.min(top.l, b.low); top.c = b.close; top.v += sizes[i]; top.last = i; }
    else out.push({ time: b.time, day: b.etDay, m: slot, o: b.open, h: b.high, l: b.low, c: b.close, v: sizes[i], last: i });
  });
  return out;
}

/** Adds the indicators to each closed 5-minute bar, in order. */
function enrich(bars) {
  const k = n => 2 / (n + 1);
  let e9, e21, e50, e12, e26, sig, g = 0, l = 0, atr, day = "", pv = 0, vol = 0, hi, lo, open, or6h, or6l, n = 0, pdh = null, pdl = null, pdc = null, vols = [];
  return bars.map((x, i) => {
    const p = bars[i - 1];
    if (x.day !== day) { if (day) { pdh = hi; pdl = lo; pdc = p.c; } day = x.day; pv = 0; vol = 0; hi = x.h; lo = x.l; open = x.o; n = 0; or6h = -1e9; or6l = 1e9; }
    n++; hi = Math.max(hi, x.h); lo = Math.min(lo, x.l); if (n <= 6) { or6h = Math.max(or6h, x.h); or6l = Math.min(or6l, x.l); }
    const avg = vols.length ? vols.reduce((a, v) => a + v, 0) / vols.length : x.v; vols = [...vols.slice(-19), x.v];
    pv += ((x.h + x.l + x.c) / 3) * x.v; vol += x.v;
    const em = (was, len) => (p ? was + k(len) * (x.c - was) : x.c);
    e9 = em(e9, 9); e21 = em(e21, 21); e50 = em(e50, 50); e12 = em(e12, 12); e26 = em(e26, 26);
    const macd = e12 - e26; sig = p ? sig + k(9) * (macd - sig) : macd;
    const ch = p ? x.c - p.c : 0; g = p ? (g * 13 + Math.max(ch, 0)) / 14 : 0; l = p ? (l * 13 + Math.max(-ch, 0)) / 14 : 0;
    const tr = p ? Math.max(x.h - x.l, Math.abs(x.h - p.c), Math.abs(x.l - p.c)) : x.h - x.l; atr = p ? (atr * 13 + tr) / 14 : tr;
    return { ...x, e9, e21, e50, vwap: vol ? pv / vol : x.c, rsi: l ? 100 - 100 / (1 + g / l) : 50, hist: macd - sig, atr, vr: avg ? x.v / avg : 1, dopen: open, or6h, or6l, n, pdh, pdl, pdc };
  });
}

/** Each playbook returns 1 to buy calls, -1 to buy puts, or 0 to wait. */
const signals = {
  gapGo(x) {
    if (x.pdc == null || x.n < 4 || x.m > RULES.gapEnd) return 0;
    const gap = (x.dopen / x.pdc - 1) * 100;
    if (gap > RULES.gapMin && x.c > x.vwap && x.l <= x.e9 + x.atr * 0.2 && x.c > x.e9 && x.hist > 0) return 1;
    if (gap < -RULES.gapMin && x.c < x.vwap && x.h >= x.e9 - x.atr * 0.2 && x.c < x.e9 && x.hist < 0) return -1;
    return 0;
  },
  levels(x, p) {
    if (x.pdh == null) return 0;
    if (p.c <= x.pdh && x.c > x.pdh && x.vr >= 1.2 && x.c > x.vwap) return 1;
    if (p.c >= x.pdl && x.c < x.pdl && x.vr >= 1.2 && x.c < x.vwap) return -1;
    return 0;
  },
  orb(x, p) {
    if (x.n < 7 || x.m > 690) return 0;
    if (p.c <= x.or6h && x.c > x.or6h && x.vr >= 1.2 && x.c > x.vwap) return 1;
    if (p.c >= x.or6l && x.c < x.or6l && x.vr >= 1.2 && x.c < x.vwap) return -1;
    return 0;
  },
  reclaim(x, p) {
    if (x.n < 6) return 0;
    if (p.c < p.vwap && x.c > x.vwap && x.c > x.o && x.vr >= 1.3 && x.hist > 0) return 1;
    if (p.c > p.vwap && x.c < x.vwap && x.c < x.o && x.vr >= 1.3 && x.hist < 0) return -1;
    return 0;
  },
};

function setupText(key, x, side) {
  const way = side > 0 ? "up" : "down";
  if (key === "gapGo") return `Gap and Go: the market gapped ${way} ${Math.abs((x.dopen / x.pdc - 1) * 100).toFixed(2)}% at the open, then pulled back to the 9 EMA and held.`;
  if (key === "levels") return `Level Break: price closed ${side > 0 ? "above yesterday's high" : "below yesterday's low"} of ${d2(side > 0 ? x.pdh : x.pdl)}.`;
  if (key === "reclaim") return `VWAP Reclaim: price crossed back ${side > 0 ? "above" : "below"} VWAP at ${d2(x.vwap)} on strong volume.`;
  return `Opening Range Break: price closed ${side > 0 ? "above the high" : "below the low"} of the first 30 minutes, ${d2(side > 0 ? x.or6h : x.or6l)}.`;
}

/** The four perspectives on a decision, one job each, each reporting what it really sees. */
function checks(key, x, p, side, plan) {
  const up = side > 0, stacked = up ? x.e9 > x.e21 : x.e9 < x.e21, sideOf = up ? x.c > x.vwap : x.c < x.vwap, trend = stacked && sideOf;
  const mom = up ? x.hist > 0 : x.hist < 0, rsiOk = up ? x.rsi >= 45 && x.rsi <= 75 : x.rsi >= 25 && x.rsi <= 55, way = up ? "up" : "down";
  return [
    { voice: "Atlas", job: "Trend", ok: trend, text: trend ? `The trend points ${way}.` : `The trend is mixed, but price is on the ${way} side of VWAP.`, detail: `Price ${d2(x.c)}, VWAP ${d2(x.vwap)}, 9 EMA ${d2(x.e9)}, 21 EMA ${d2(x.e21)}` },
    { voice: "Echo", job: "Momentum", ok: mom && rsiOk, text: mom && rsiOk ? `Momentum is pushing ${way} without being overstretched.` : `Momentum is weaker than ideal, so Echo is cautious.`, detail: `RSI ${r1(x.rsi)}, MACD histogram ${x.hist.toFixed(3)}` },
    { voice: "Shield", job: "Setup and risk", ok: true, text: `${setupText(key, x, side)} Exit plan: profit at ${d2(plan.target)}, stop at ${d2(plan.stop)}.`, detail: `5-minute average range (ATR) ${d2(x.atr)}` },
    { voice: "Nova", job: "Volume", ok: x.vr >= 1, text: x.vr >= 1 ? "Volume is at or above normal, so traders are backing this move." : "Volume is on the light side, so Nova wants a quick exit.", detail: `Volume ${r1(x.vr)}x the recent average` },
  ];
}

/** Walks closed 5-minute bars in order. `price(bar, kind, side, strike)` gives the option price when a bar closes. `peers` are the other indexes, keyed by bar time. */
function trade(bars, price, capital, peers = []) {
  const plays = [];
  let open = null, wait = 0;
  for (let i = 1; i < bars.length; i++) {
    const x = bars[i], last = !bars[i + 1] || bars[i + 1].day !== x.day;
    if (open) {
      const up = open.side > 0, gain = up ? x.c - open.entry : open.entry - x.c, age = i - open.i, rule = PLAYBOOKS[open.key];
      if (rule.breakevenAtr && gain >= open.atr * rule.breakevenAtr) open.stop = up ? Math.max(open.stop, open.entry) : Math.min(open.stop, open.entry);
      const stopHit = up ? x.c <= open.stop : x.c >= open.stop, targetHit = up ? x.c >= open.target : x.c <= open.target;
      const why = targetHit ? "target" : stopHit ? (open.stop === open.firstStop ? "stop" : "protect") : age >= PLAYBOOKS[open.key].hold ? "time" : last || x.m >= RULES.flatBy ? "close" : null;
      if (why) {
        const exitPrice = +price(x, open.kind, "sell", open.strike).toFixed(2), pnl = +((exitPrice - open.entryPrice) * open.contracts * 100).toFixed(2);
        plays.push({ setup: PLAYBOOKS[open.key].name, kind: open.kind, entryBar: open.i, exitBar: i, strike: open.strike, contracts: open.contracts, entryPrice: open.entryPrice, exitPrice, pnl, reason: why, gain: +gain.toFixed(2), stopLevel: +open.firstStop.toFixed(2), targetLevel: +open.target.toFixed(2), checks: open.checks });
        open = null; wait = i + (pnl < 0 ? RULES.cooldownAfterLoss : RULES.cooldownAfterWin);
      }
      continue;
    }
    if (i < wait || x.m < RULES.firstEntry || x.m > RULES.lastEntry || last) continue;
    for (const key of ORDER) {
      const side = signals[key](x, bars[i - 1]), rule = PLAYBOOKS[key];
      if (!side || (rule.withTrend && side * (x.c - x.e50) < 0)) continue;
      const agree = peers.filter(m => { const q = m.get(x.time); return q && Math.sign(q.c - q.vwap) === side; }).length;
      if (agree < Math.min(RULES.peersNeeded, peers.length)) continue;
      const kind = side > 0 ? "CALL" : "PUT", strike = Math.round(x.c), entryPrice = +price(x, kind, "buy", strike).toFixed(2);
      const plan = { stop: x.c - side * x.atr * rule.stopAtr, target: x.c + side * x.atr * rule.targetAtr };
      open = { key, side, kind, i, entry: x.c, strike, entryPrice, contracts: Math.max(1, Math.min(RULES.maxContracts, Math.floor((capital * RULES.allIn) / (entryPrice * 100)))), atr: x.atr, firstStop: plan.stop, ...plan, checks: checks(key, x, bars[i - 1], side, plan) };
      break;
    }
  }
  return plays;
}

module.exports = { fiveMinute, enrich, trade, cleanVolumes, PLAYBOOKS, RULES, hourMin };
