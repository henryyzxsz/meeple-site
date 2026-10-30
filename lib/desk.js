// Premarket desk + paper ledger. Pure functions over data already fetched read-only from Alpaca.
const T = require("./tapetwin");
const SYMS = ["SPY", "QQQ", "IWM"];
const pct = (a, b) => (a != null && b) ? (a / b - 1) * 100 : null;
const r2 = (x) => x == null ? null : +x.toFixed(2);
const toMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);

// ---------- Premarket ----------
// raw: all 5-min bars (pre, regular, post) with ET date/hm (bar start) and hm_end.
function targetDay(rawBySym) {
  const dates = new Set();
  for (const s of SYMS) for (const b of rawBySym[s] || []) if (b.hm < "09:30" && b.hm >= "04:00") dates.add(b.date);
  return [...dates].sort().pop() || null;
}
function prevClose(raw, day) {
  const reg = raw.filter(b => b.date < day && b.hm >= "09:30" && b.hm < "16:00");
  return reg.length ? reg[reg.length - 1].c : null;
}
function snap(raw, day, pc, cutoff) {
  const pre = raw.filter(b => b.date === day && b.hm >= "04:00" && b.hm_end <= cutoff && b.hm < "09:30");
  if (!pre.length || !pc) return null;
  const last = pre[pre.length - 1];
  const back = pre.filter(b => toMin(b.hm_end) <= toMin(last.hm_end) - 30).pop();
  return { as_of: last.hm_end, px: r2(last.c), gap: r2(pct(last.c, pc)), hi: r2(Math.max(...pre.map(b => b.h))), lo: r2(Math.min(...pre.map(b => b.l))),
    range: r2(pct(Math.max(...pre.map(b => b.h)), Math.min(...pre.map(b => b.l)))), last30: back ? r2(pct(last.c, back.c)) : null, vol: pre.reduce((a, b) => a + b.v, 0) };
}
function openRead(raw, day, gap) {
  const reg = raw.filter(b => b.date === day && b.hm >= "09:30" && b.hm < "09:45");
  if (reg.length < 3) return null;
  const o = reg[0].o, c = reg[reg.length - 1].c, move = pct(c, o);
  let verdict = "no gap to judge";
  if (gap != null && Math.abs(gap) >= 0.05) verdict = Math.abs(move) < 0.05 ? "gap held, no follow-through" : ((gap > 0) === (move > 0) ? "gap extended" : "gap faded");
  return { open: r2(o), at_945: r2(c), first15: r2(move), verdict };
}
function overview(rows, phase) {
  const g = rows.filter(r => r.gap != null);
  if (!g.length) return ["No premarket prints yet. The desk checks again closer to the open."];
  const avg = g.reduce((a, r) => a + r.gap, 0) / g.length;
  const up = g.filter(r => r.gap > 0.05).length, dn = g.filter(r => r.gap < -0.05).length;
  const tone = Math.abs(avg) < 0.15 ? "flat" : Math.abs(avg) < 0.5 ? (avg > 0 ? "modestly higher" : "modestly lower") : (avg > 0 ? "sharply higher" : "sharply lower");
  const breadth = up === g.length ? "all three are green" : dn === g.length ? "all three are red" : "the indexes disagree";
  const q = g.find(r => r.sym === "QQQ"), i = g.find(r => r.sym === "IWM");
  let lead = "";
  if (q && i && Math.abs(q.gap - i.gap) >= 0.2) lead = q.gap > i.gap ? " Tech (QQQ) is leading small caps (IWM), so the move is concentrated in big names." : " Small caps (IWM) are leading tech (QQQ), which usually means broader risk appetite.";
  const wide = g.filter(r => r.range != null && r.range >= 0.6).map(r => r.sym);
  const s1 = `Premarket trading has the market ${tone}: the average gap is ${avg >= 0 ? "+" : ""}${avg.toFixed(2)}% and ${breadth}.${lead}`;
  const s2 = wide.length ? `${wide.join(" and ")} already swung ${wide.length > 1 ? "more than" : "over"} 0.6% premarket, so expect a jumpy first 15 minutes.` : "Premarket ranges are tight, so the open will probably set the tone rather than continue a trend.";
  const s3 = Math.abs(avg) >= 0.4
    ? "A gap this size often gets tested in the first 15 minutes, so the opening print may not be the day's direction."
    : "With no big gap, the first 15 minutes of regular trading will likely decide the day's direction.";
  const out = phase === "open" ? [] : [s1, s2, s3];
  if (phase === "open") {
    const o = rows.filter(r => r.open);
    const faded = o.filter(r => r.open.verdict === "gap faded").length, ext = o.filter(r => r.open.verdict === "gap extended").length;
    const flat = o.length - ext - faded;
    if (o.length) out.push(`In the first 15 minutes, ${ext} of ${o.length} gaps kept going, ${faded} reversed and ${flat} went nowhere.`);
    for (const r of o) out.push(`${r.sym} opened ${r.gap >= 0 ? "up" : "down"} ${Math.abs(r.gap).toFixed(2)}% and moved ${r.open.first15 >= 0 ? "+" : ""}${r.open.first15.toFixed(2)}% by 09:45 ET (${r.open.verdict}).`);
  }
  return out;
}
function premarket(rawBySym, now) {
  const day = targetDay(rawBySym);
  if (!day) return null;
  const et = T.etParts(now), isToday = et.date === day;
  const phase = !isToday || et.hm >= "09:45" ? "open" : et.hm >= "09:30" ? "opening" : "premarket";
  const cut = (hm) => (isToday && et.hm < hm) ? null : hm;
  const build = (cutoff) => SYMS.map(sym => {
    const raw = rawBySym[sym] || []; const pc = prevClose(raw, day); const s = cutoff ? snap(raw, day, pc, cutoff) : null;
    return s ? { sym, prev_close: r2(pc), ...s, open: phase === "open" ? openRead(raw, day, s.gap) : null } : null;
  }).filter(Boolean);
  const checkpoints = [];
  for (const [label, hm] of [["30 MIN BEFORE OPEN", "09:00"], ["10 MIN BEFORE OPEN", "09:20"]]) {
    const c = cut(hm); const rows = c ? build(c) : [];
    checkpoints.push({ label, at: hm, ready: rows.length > 0, rows, overview: rows.length ? overview(rows, "pre") : [] });
  }
  let latest = null;
  if (phase === "premarket") { const rows = build(et.hm); if (rows.length) latest = { label: "RIGHT NOW", at: rows[0].as_of, rows, overview: overview(rows, "pre") }; }
  const final = phase === "open" ? build("09:30") : [];
  return { day, phase, checkpoints, latest, open: final.length ? { rows: final, overview: overview(final, "open") } : null };
}

// ---------- Ledger (Meeple paper fills -> round trips) ----------
const OCC = /^(SPY|QQQ|IWM|XSP)(\d{6})([CP])(\d{8})$/;
function exitReason(cid, pnlPct) {
  const s = String(cid || "");
  if (/-s$/.test(s)) return "−30% stop hit";
  if (/-f$/.test(s)) return "15:25 flatten";
  if (/-x\d*$/.test(s)) return pnlPct >= 15 ? "+20% target" : "time stop / exit rule";
  return s.startsWith("tt-") ? "bot exit" : "manual (not the bot)";
}
function ledger(orders) {
  const fills = (orders || []).filter(o => o.status === "filled" && OCC.test(o.symbol || "") && +o.filled_qty > 0)
    .sort((a, b) => new Date(a.filled_at) - new Date(b.filled_at));
  const open = {}, trades = [];
  for (const o of fills) {
    const q = +o.filled_qty, px = +o.filled_avg_price, sym = o.symbol;
    if (o.side === "buy") {
      const l = open[sym] || (open[sym] = { qty: 0, cost: 0, at: o.filled_at, cid: o.client_order_id });
      l.qty += q; l.cost += q * px;
    } else if (open[sym] && open[sym].qty > 0) {
      const l = open[sym], n = Math.min(q, l.qty), avg = l.cost / l.qty;
      const pnl = (px - avg) * n * 100, pp = (px / avg - 1) * 100, m = sym.match(OCC);
      const hold = (new Date(o.filled_at) - new Date(l.at)) / 6e4;
      trades.push({ id: `${sym}-${o.filled_at}`, contract: sym, underlying: m[1], kind: m[3] === "C" ? "call" : "put", strike: +m[4] / 1000,
        date: T.etParts(new Date(l.at)).date, entry_time: T.etParts(new Date(l.at)).hm, exit_time: T.etParts(new Date(o.filled_at)).hm,
        qty: n, entry: r2(avg), exit: r2(px), pnl: r2(pnl), pnl_pct: r2(pp), hold_min: Math.round(hold), result: pnl > 0 ? "WIN" : pnl < 0 ? "LOSS" : "FLAT",
        exit_reason: exitReason(o.client_order_id, pp), bot: String(l.cid || "").startsWith("tt-") });
      l.qty -= n; l.cost = avg * l.qty; if (l.qty <= 0) delete open[sym];
    }
  }
  trades.reverse();
  const wins = trades.filter(t => t.result === "WIN"), losses = trades.filter(t => t.result === "LOSS");
  const sum = (a) => a.reduce((x, t) => x + t.pnl, 0);
  return { trades: trades.slice(0, 60), stats: { closed: trades.length, wins: wins.length, losses: losses.length,
    win_rate: trades.length ? r2(wins.length / trades.length * 100) : null, realized: r2(sum(trades)),
    avg_win: wins.length ? r2(sum(wins) / wins.length) : null, avg_loss: losses.length ? r2(sum(losses) / losses.length) : null,
    best: trades.length ? Math.max(...trades.map(t => t.pnl)) : null, worst: trades.length ? Math.min(...trades.map(t => t.pnl)) : null } };
}
module.exports = { premarket, ledger };
