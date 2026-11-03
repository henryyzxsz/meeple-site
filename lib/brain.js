// Meeple's replay strategy. It runs its playbooks on closed 5-minute candles, and every decision uses only what has already
// happened, so it can be wrong just like a person. It teaches a rule-based process and is separate from the paper bot's private logic.
// Rules are chosen on older days of real candles, scored with wins capped so a lucky trade can't flatter them, and checked on later days.
const PLAYBOOKS = {
  gapGo: { name: "Gap and Go", stopAtr: 1.5, targetAtr: 1, hold: 6, withTrend: true, breakevenAtr: 0.5 },
  levels: { name: "Level Break", stopAtr: 1, targetAtr: 2, hold: 6, withTrend: false },
  orb: { name: "Opening Range Break", stopAtr: 1, targetAtr: 1, hold: 6, withTrend: true },
  // A VWAP reclaim in a trendless market tends to whipsaw, so it needs ADX of at least 20.
  reclaim: { name: "VWAP Reclaim", stopAtr: 1.5, targetAtr: 1.5, hold: 6, withTrend: true, adxMin: 20 },
};
const RULES = { order: ["gapGo", "levels", "orb", "reclaim"], firstEntry: 585, lastEntry: 900, flatBy: 925, allIn: 0.4, maxContracts: 10, gapMin: 0.15, gapEnd: 615, peersNeeded: 2, cooldownAfterLoss: 3, cooldownAfterWin: 1 };

const d2 = x => x.toFixed(2);
const r1 = x => x.toFixed(1);
const hourMin = m => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")}`;
const usd = x => `$${Math.abs(x).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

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
  let sTr = 0, sUp = 0, sDn = 0, adx = 0;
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
    // ADX: how strong the trend is, whichever way it points. +DI and -DI say which side is pushing harder.
    const upMove = p ? x.h - p.h : 0, downMove = p ? p.l - x.l : 0;
    sTr = (sTr * 13 + tr) / 14; sUp = (sUp * 13 + (upMove > downMove && upMove > 0 ? upMove : 0)) / 14; sDn = (sDn * 13 + (downMove > upMove && downMove > 0 ? downMove : 0)) / 14;
    const pdi = sTr ? (100 * sUp) / sTr : 0, ndi = sTr ? (100 * sDn) / sTr : 0; adx = (adx * 13 + (pdi + ndi ? (100 * Math.abs(pdi - ndi)) / (pdi + ndi) : 0)) / 14;
    const vwap = vol ? pv / vol : x.c;
    return { ...x, e9, e21, e50, vwap, rsi: l ? 100 - 100 / (1 + g / l) : 50, hist: macd - sig, atr, vr: avg ? x.v / avg : 1, adx, pdi, ndi, stretch: atr ? (x.c - vwap) / atr : 0, hod: hi, lod: lo, dopen: open, or6h, or6l, n, pdh, pdl, pdc };
  });
}

/** Each playbook returns 1 to buy calls, -1 to buy puts, or 0 to wait. */
const signals = {
  gapGo(x, p, R) {
    if (x.pdc == null || x.n < 4 || x.m > R.gapEnd) return 0;
    const gap = (x.dopen / x.pdc - 1) * 100;
    if (gap > R.gapMin && x.c > x.vwap && x.l <= x.e9 + x.atr * 0.2 && x.c > x.e9 && x.hist > 0) return 1;
    if (gap < -R.gapMin && x.c < x.vwap && x.h >= x.e9 - x.atr * 0.2 && x.c < x.e9 && x.hist < 0) return -1;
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

/** Why Meeple would skip a signal that did fire. Empty means it trades. */
function filters(key, x, side, R, books, peers) {
  const out = [];
  if (books[key].withTrend && side * (x.c - x.e50) < 0) out.push(`it would be trading against the 50 EMA at ${d2(x.e50)}`);
  if (books[key].adxMin && x.adx < books[key].adxMin) out.push(`ADX was only ${r1(x.adx)}, too weak a trend to follow`);
  const agree = peers.filter(m => { const q = m.get(x.time); return q && Math.sign(q.c - q.vwap) === side; }).length;
  if (agree < Math.min(R.peersNeeded, peers.length)) out.push(`${agree ? "only one of" : "neither of"} the other two indexes agreed`);
  return out;
}

function setupText(key, x, side) {
  const way = side > 0 ? "up" : "down";
  if (key === "gapGo") return `Gap and Go: the market gapped ${way} ${Math.abs((x.dopen / x.pdc - 1) * 100).toFixed(2)}% at the open, then pulled back to the 9 EMA and held.`;
  if (key === "levels") return `Level Break: price closed ${side > 0 ? "above yesterday's high" : "below yesterday's low"} of ${d2(side > 0 ? x.pdh : x.pdl)}.`;
  if (key === "reclaim") return `VWAP Reclaim: price crossed back ${side > 0 ? "above" : "below"} VWAP at ${d2(x.vwap)} on strong volume.`;
  return `Opening Range Break: price closed ${side > 0 ? "above the high" : "below the low"} of the first 30 minutes, ${d2(side > 0 ? x.or6h : x.or6l)}.`;
}

/** The nearest level price still has to get through on the way to the target, if any. */
function nextLevel(x, side, target) {
  const levels = [["yesterday's high", x.pdh], ["yesterday's low", x.pdl], ["yesterday's close", x.pdc], ["today's open", x.dopen], ["today's high", x.hod], ["today's low", x.lod]];
  return levels.filter(([, v]) => v != null && (side > 0 ? v > x.c + 0.01 && v < target : v < x.c - 0.01 && v > target)).sort((a, b) => Math.abs(a[1] - x.c) - Math.abs(b[1] - x.c))[0] || null;
}

/** The six perspectives on a decision, one job each, each reporting what it really sees. */
function checks(key, x, p, side, plan, peers) {
  const up = side > 0, way = up ? "up" : "down", stacked = up ? x.e9 > x.e21 && x.e21 > x.e50 : x.e9 < x.e21 && x.e21 < x.e50, sideOf = up ? x.c > x.vwap : x.c < x.vwap;
  const trend = (up ? x.e9 > x.e21 : x.e9 < x.e21) && sideOf, strong = x.adx >= 20;
  const mom = up ? x.hist > 0 : x.hist < 0, rising = up ? x.hist > p.hist : x.hist < p.hist, hot = up ? x.rsi > 75 : x.rsi < 25, cold = up ? x.rsi < 45 : x.rsi > 55;
  const far = Math.abs(x.stretch) > 2, agree = peers.filter(m => { const q = m.get(x.time); return q && Math.sign(q.c - q.vwap) === side; }).length;
  const rr = plan.reward / Math.max(plan.risk, 0.01), gap = x.pdc ? (x.dopen / x.pdc - 1) * 100 : 0, dayMove = (x.c / x.dopen - 1) * 100, wall = nextLevel(x, side, plan.target);
  const trendText = !trend ? `The trend is mixed, but price is on the ${way} side of VWAP.` : `The trend points ${way}${stacked ? ", with the 9, 21 and 50 EMAs stacked in order" : ""}.${strong ? ` ADX ${r1(x.adx)} says the trend has real strength.` : ` ADX ${r1(x.adx)} says the trend is still weak, so it could chop.`}`;
  const momText = hot ? `Momentum is pushing ${way}, but RSI ${r1(x.rsi)} is overstretched, so a pullback could come first.` : cold ? "Momentum hasn't turned yet, so Echo is cautious." : !mom ? `MACD is still pointing the other way, so momentum hasn't confirmed the move.` : `Momentum is pushing ${way}${rising ? " and building" : ", though it is starting to level off"}.${far ? ` Price is ${r1(Math.abs(x.stretch))} average ranges from VWAP, which is a lot to chase.` : ""}`;
  return [
    { voice: "Atlas", job: "Trend", ok: trend, text: trendText, detail: `Price ${d2(x.c)}, VWAP ${d2(x.vwap)}, 9 EMA ${d2(x.e9)}, 21 EMA ${d2(x.e21)}, 50 EMA ${d2(x.e50)}, ADX ${r1(x.adx)} (+DI ${r1(x.pdi)}, -DI ${r1(x.ndi)})` },
    { voice: "Echo", job: "Momentum", ok: mom && !hot && !cold, text: momText, detail: `RSI ${r1(x.rsi)}, MACD histogram ${x.hist.toFixed(3)} (was ${p.hist.toFixed(3)}), ${r1(Math.abs(x.stretch))} ATRs ${x.c >= x.vwap ? "above" : "below"} VWAP` },
    { voice: "Shield", job: "Setup and risk", ok: rr >= 1, text: `${setupText(key, x, side)} Exit plan: profit at ${d2(plan.target)}, stop at ${d2(plan.stop)}. If the stop hits, it expects to lose about ${usd(plan.risk)}. If the target hits, it expects to make about ${usd(plan.reward)}.`, detail: `5-minute average range (ATR) ${d2(x.atr)}, reward to risk ${rr.toFixed(1)} to 1, ${plan.contracts} contracts at ${usd(plan.cost)} total` },
    { voice: "Nova", job: "Volume", ok: x.vr >= 1, text: x.vr >= 1 ? `Volume is ${r1(x.vr)}x the recent average, so traders are backing this move.` : "Volume is on the light side, so Nova wants a quick exit.", detail: `Volume ${r1(x.vr)}x the average of the last 20 five-minute candles` },
    { voice: "Orbit", job: "Other indexes", ok: agree >= 2, text: agree >= 2 ? `The other two indexes are also on the ${way} side of VWAP, so the whole market is moving together.` : agree ? "Only one of the other indexes agrees, so this move is less broad." : "Neither of the other indexes agrees, so this move is on its own.", detail: `${agree} of 2 other indexes on the ${way} side of VWAP` },
    { voice: "Sage", job: "Big picture", ok: side * dayMove >= 0 && !wall, text: `${Math.abs(gap) >= 0.1 ? `The market opened ${gap > 0 ? "up" : "down"} ${Math.abs(gap).toFixed(2)}% from yesterday's close` : "The market opened near yesterday's close"} and is ${dayMove >= 0 ? "up" : "down"} ${Math.abs(dayMove).toFixed(2)}% since the open. ${wall ? `On the way to the target, price has to get through ${wall[0]} at ${d2(wall[1])}.` : "There is no key level between here and the target."}`, detail: `Open ${d2(x.dopen)}${x.pdc ? `, prior close ${d2(x.pdc)}, prior high ${d2(x.pdh)}, prior low ${d2(x.pdl)}` : ""}, today's range ${d2(x.lod)} to ${d2(x.hod)}` },
  ];
}

/** The written case for a trade: what Meeple believes, how sure it is, and what would prove it wrong. */
function thesis(key, x, side, plan, list) {
  const up = side > 0, agree = list.filter(c => c.ok).length, level = agree >= 5 ? "High" : agree >= 4 ? "Medium" : "Low";
  const broke = { gapGo: () => `price closes back ${up ? "below" : "above"} the 9 EMA and VWAP`, levels: () => `price closes back ${up ? "below yesterday's high" : "above yesterday's low"} at ${d2(up ? x.pdh : x.pdl)}`, orb: () => `price closes back inside the opening range at ${d2(up ? x.or6h : x.or6l)}`, reclaim: () => `price falls back ${up ? "below" : "above"} VWAP at ${d2(x.vwap)}` }[key]();
  return { conviction: { agree, of: list.length, level }, plan: { risk: Math.round(plan.risk), reward: Math.round(plan.reward), cost: Math.round(plan.cost), rr: +(plan.reward / Math.max(plan.risk, 0.01)).toFixed(1) }, summary: `Meeple expects ${up ? "a push higher" : "a drop"} toward ${d2(plan.target)} within ${PLAYBOOKS[key].hold * 5} minutes. ${agree} of ${list.length} views agree, so its conviction is ${level.toLowerCase()}.`, invalidation: `The idea is wrong if ${broke}. The hard stop at ${d2(plan.stop)} limits the damage either way.` };
}

/** Walks closed 5-minute bars in order and returns every trade and every signal it chose to skip. `price(bar, kind, side, strike)` gives the option price when a bar closes. `peers` are the other indexes, keyed by bar time. */
function scan(bars, price, capital, peers = [], R = RULES, books = PLAYBOOKS) {
  const plays = [], passes = [];
  let open = null, wait = 0;
  for (let i = 1; i < bars.length; i++) {
    const x = bars[i], last = !bars[i + 1] || bars[i + 1].day !== x.day;
    if (open) {
      const up = open.side > 0, gain = up ? x.c - open.entry : open.entry - x.c, age = i - open.i, rule = books[open.key], was = open.stop;
      open.best = Math.max(open.best, gain);
      const targetHit = up ? x.c >= open.target : x.c <= open.target;
      if (!targetHit && rule.breakevenAtr && gain >= open.atr * rule.breakevenAtr) open.stop = up ? Math.max(open.stop, open.entry) : Math.min(open.stop, open.entry);
      if (open.stop !== was) open.story.push({ bar: i, text: `Price moved ${d2(gain)} in its favor, so Meeple moved its stop to where it got in, ${d2(open.entry)}. A loss on the move itself is off the table.` });
      const stopHit = up ? x.c <= open.stop : x.c >= open.stop;
      const why = targetHit ? "target" : stopHit ? (open.stop === open.firstStop ? "stop" : "protect") : age >= rule.hold ? "time" : last || x.m >= R.flatBy ? "close" : null;
      if (why) {
        const exitPrice = +price(x, open.kind, "sell", open.strike).toFixed(2), pnl = +((exitPrice - open.entryPrice) * open.contracts * 100).toFixed(2);
        plays.push({ setup: rule.name, kind: open.kind, entryBar: open.i, exitBar: i, strike: open.strike, contracts: open.contracts, entryPrice: open.entryPrice, exitPrice, pnl, reason: why, gain: +gain.toFixed(2), best: +open.best.toFixed(2), exitLevel: +x.c.toFixed(2), entryLevel: +open.entry.toFixed(2), stopLevel: +open.firstStop.toFixed(2), targetLevel: +open.target.toFixed(2), checks: open.checks, thesis: open.thesis, story: open.story, review: review(why, open, x, exitPrice, pnl) });
        open = null; wait = i + (pnl < 0 ? R.cooldownAfterLoss : R.cooldownAfterWin);
      }
      continue;
    }
    if (i < wait || x.m < R.firstEntry || x.m > R.lastEntry || last) continue;
    for (const key of R.order) {
      const s = signals[key](x, bars[i - 1], R), rule = books[key];
      if (!s) continue;
      const kind = s > 0 ? "CALL" : "PUT", strike = Math.round(x.c), entryPrice = +price(x, kind, "buy", strike).toFixed(2);
      const stop = x.c - s * x.atr * rule.stopAtr, target = x.c + s * x.atr * rule.targetAtr, worth = c => price({ ...x, c }, kind, "sell", strike);
      const contracts = Math.max(1, Math.min(R.maxContracts, Math.floor((capital * R.allIn) / (entryPrice * 100))));
      // What the option would be worth right now at the stop and at the target, so the plan can be stated in dollars.
      const plan = { stop, target, contracts, cost: entryPrice * contracts * 100, risk: Math.max(0, (entryPrice - worth(stop)) * contracts * 100), reward: Math.max(0, (worth(target) - entryPrice) * contracts * 100) };
      const list = checks(key, x, bars[i - 1], s, plan, peers), no = filters(key, x, s, R, books, peers);
      if (no.length) { passes.push({ bar: i, setup: rule.name, kind, reasons: no, checks: list }); continue; }
      open = { key, side: s, kind, i, entry: x.c, strike, entryPrice, contracts, atr: x.atr, firstStop: stop, stop, target, best: 0, checks: list, thesis: thesis(key, x, s, plan, list), story: [] };
      break;
    }
  }
  return { plays, passes };
}

/** What happened, in numbers, once the trade was over. */
function review(why, open, x, exitPrice, pnl) {
  const change = (exitPrice / open.entryPrice - 1) * 100, moved = `${open.kind === "CALL" ? "The calls" : "The puts"} went from $${d2(open.entryPrice)} to $${d2(exitPrice)} (${change >= 0 ? "+" : ""}${change.toFixed(0)}%).`;
  const said = {
    target: `Price reached ${d2(x.c)}, past the ${d2(open.target)} target, so the idea played out and Meeple took the profit.`,
    stop: `Price closed at ${d2(x.c)}, through the ${d2(open.firstStop)} stop. The setup failed, and Meeple took the small, planned loss instead of hoping.`,
    protect: `Price came back to where Meeple got in, so it stepped out at its break-even stop. Option prices lose a little value over time, so the result can be slightly negative.`,
    time: `After ${PLAYBOOKS[open.key].hold * 5} minutes the move still hadn't reached the target, so Meeple stepped out at ${d2(x.c)}. A good setup should work quickly.`,
    close: "The trading day was ending, so Meeple closed the trade rather than hold it overnight.",
  }[why];
  const lesson = pnl > 0 ? (open.best > Math.abs(open.target - open.entry) * 0.99 ? "The plan worked as written." : "It made money, but less than planned.") : open.best >= open.atr * 0.5 ? `It was up as much as ${d2(open.best)} points before turning, which shows why Meeple protects gains.` : "Price never really moved its way, which is what the stop is for.";
  return `${said} ${moved} ${lesson}`.replace(/\s+/g, " ").trim();
}

/** The trades only. */
const trade = (...args) => scan(...args).plays;

module.exports = { fiveMinute, enrich, trade, scan, cleanVolumes, PLAYBOOKS, RULES, hourMin };
