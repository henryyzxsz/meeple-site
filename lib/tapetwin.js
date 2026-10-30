// STAND-IN logic for the /lab demo. The real trade-picking logic is kept private.
// Same exports and shapes as the real module, with neutral placeholder numbers, so /lab still works.
// Read-only: this file never places orders.
const DEFAULTS = { turn_early_min: 0.15, turn_recent_min: 0.12, level_band: 0.03 };
const ACTIVE = { watchlist: ["SPY", "QQQ", "IWM", "XSP"], entry_start: "10:00", entry_end: "15:10", flatten: "15:25",
  min_score: 0.5, signal_cooldown_min: 10, min_gap_between_entries_min: 10, max_open_per_symbol: 1,
  stop_pct: -30, take_profit_pct: 20, time_stop_min: 15, premium_min: 0.5, premium_max: 2.0, contracts: 1 };
const PRIOR_N = 10;
const TRIGGER_WIN = { turn: 0.5, level: 0.5 };
const LEVEL_FACTOR = { vwap: 1.0, rnd: 1.0, pdh: 1.0, pdl: 1.0 };
const TOD_RECORD = [];
const SYMBOL_RECORD = {};
const ALIAS = { XSP: "SPY", SPX: "SPY" };
const WEIGHTS = { trigger: 0.45, time: 0.25, symbol: 0.10, context: 0.20 };
const BASELINE = { trades: 0, win_rate: 0.5, from: "demo", to: "demo" };

const shrink = (w, n) => (w + 0.5 * PRIOR_N) / (n + PRIOR_N);
const etParts = (d) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map(x => [x.type, x.value]));
  const hh = p.hour === "24" ? "00" : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${hh}:${p.minute}` };
};
function todWin(hm) { let rec = null; for (const [s, r] of TOD_RECORD) if (hm >= s) rec = r; return rec ? shrink(...rec) : 0.5; }
function symbolWin(sym) { const r = SYMBOL_RECORD[ALIAS[sym] || sym]; return r ? shrink(...r) : 0.5; }

function score(sym, trigger, kind, levelKind, f) {
  let trig = TRIGGER_WIN[trigger] ?? 0.5;
  if (trigger === "level") trig *= LEVEL_FACTOR[levelKind] ?? 0.85;
  const fo = f.from_open; let ctx = 0.5;
  if (fo) ctx = 0.5;
  const parts = { trigger: trig, time: todWin(f.hm), symbol: symbolWin(sym), context: ctx };
  const s = Object.entries(parts).reduce((a, [k, v]) => a + WEIGHTS[k] * v, 0);
  return { score: +s.toFixed(4), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, +v.toFixed(3)])) };
}

// bars: [{t, o, h, l, c, v}] 5-min, regular session only, with et date/hm of the bar END.
function buildDays(bars) {
  const days = []; const by = {};
  for (const b of bars) { if (!by[b.date]) { by[b.date] = []; days.push(b.date); } by[b.date].push(b); }
  return { days, by };
}
function features(dayBars, i, prevBars) {
  const b = dayBars; const c = b[i].c; const o = b[0].o;
  const back = (k) => { const j = i - k; return j >= 0 ? b[j].c : (j === -1 ? o : null); };
  const c3 = back(3), c6 = back(6);
  const seg = b.slice(0, i + 1);
  const vol = seg.reduce((a, x) => a + x.v, 0) || 1;
  const vwap = seg.reduce((a, x) => a + (x.h + x.l + x.c) / 3 * x.v, 0) / vol;
  const pc = prevBars?.length ? prevBars[prevBars.length - 1].c : null;
  const pdh = prevBars?.length ? Math.max(...prevBars.map(x => x.h)) : null;
  const pdl = prevBars?.length ? Math.min(...prevBars.map(x => x.l)) : null;
  const step = 10 ** Math.floor(Math.log10(c)) / 20;
  const pct = (a, z) => (a && z) ? (a / z - 1) * 100 : null;
  return { hm: b[i].hm_end, px: c, ret15: pct(c, c3), early15: c6 ? pct(c3, c6) : null, from_open: pct(c, o), gap: pct(o, pc),
    vwap: pct(c, vwap), pdh: pct(c, pdh), pdl: pct(c, pdl), rnd: pct(c, Math.round(c / step) * step), vwap_px: vwap };
}
function evaluate(f, p = DEFAULTS) {
  if (!f || f.ret15 == null) return null;
  const hm = f.hm, r15 = f.ret15, e15 = f.early15, d = (x) => x > 0 ? "call" : "put";
  if (!(hm >= "09:35" && hm < "16:00")) return null;
  if (e15 != null && Math.abs(e15) >= p.turn_early_min && Math.abs(r15) >= p.turn_recent_min && (e15 > 0) !== (r15 > 0) && hm < "15:30")
    return { trigger: "turn", kind: d(r15), why: `${sg(e15)}% then ${sg(r15)}% in 15 min (dip-and-turn)` };
  if (hm < "15:30") for (const k of ["vwap", "pdh", "pdl", "rnd"]) {
    if (f[k] != null && Math.abs(f[k]) <= p.level_band && Math.abs(r15) >= 0.05)
      return { trigger: "level", level: k, kind: r15 < 0 ? "call" : "put", why: `at ${LEVEL_NAME[k]} (${sg(f[k])}%) after ${sg(r15)}%/15m` };
  }
  return null;
}
const LEVEL_NAME = { vwap: "VWAP", pdh: "prior-day high", pdl: "prior-day low", rnd: "round number" };
const sg = (x) => (x >= 0 ? "+" : "") + x.toFixed(2);

function scanSession(sym, dayBars, prevBars) {
  const out = []; let last = null;
  const toMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
  for (let i = 0; i < dayBars.length; i++) {
    const f = features(dayBars, i, prevBars); const s = evaluate(f);
    if (s && (last == null || toMin(f.hm) - last >= ACTIVE.signal_cooldown_min)) {
      const sc = score(sym, s.trigger, s.kind, s.level, f);
      const inWindow = f.hm >= ACTIVE.entry_start && f.hm <= ACTIVE.entry_end;
      out.push({ sym, hm: f.hm, px: +f.px.toFixed(2), ...s, ...sc, in_window: inWindow, passes: inWindow && sc.score >= ACTIVE.min_score });
      last = toMin(f.hm);
    }
  }
  return out;
}

module.exports = { ACTIVE, BASELINE, etParts, buildDays, features, evaluate, scanSession, score, LEVEL_NAME, sg };
