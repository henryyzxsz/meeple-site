// GET /api/boardroom — today's Meeple boardroom meeting built from real market data + the Alpaca PAPER account.
// Read-only: only GET requests, paper trading host only. Keys come from Vercel env vars and never leave the server.
const T = require("../lib/tapetwin");
const D = require("../lib/desk");
const PAPER = "https://paper-api.alpaca.markets"; // paper only — there is no live URL anywhere in this project
const DATA = "https://data.alpaca.markets";
const SYMS = ["SPY", "QQQ", "IWM"]; // XSP is the mini-SPX; it tracks SPY, so the crew reads SPY for it

async function get(base, path, key, secret) {
  const r = await fetch(base + path, { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, accept: "application/json" } });
  if (!r.ok) throw new Error(`${path.split("?")[0]} ${r.status}`);
  return r.json();
}

async function bars(sym, key, secret) {
  const start = new Date(Date.now() - 6 * 864e5).toISOString();
  let out = [], token = null, n = 0;
  do {
    const q = new URLSearchParams({ timeframe: "5Min", start, limit: "10000", feed: "iex", adjustment: "raw" });
    if (token) q.set("page_token", token);
    const r = await get(DATA, `/v2/stocks/${sym}/bars?${q}`, key, secret);
    out = out.concat(r.bars || []); token = r.next_page_token; n++;
  } while (token && n < 5);
  const raw = out.map(b => {
    const t = new Date(b.t), s = T.etParts(t), e = T.etParts(new Date(t.getTime() + 5 * 6e4));
    return { date: s.date, hm: s.hm, hm_end: e.hm, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v };
  });
  return { raw, reg: raw.filter(b => b.hm >= "09:30" && b.hm < "16:00") };
}

function meeting(sessionDate, isOpen, perSym, account, positions, orders, pre) {
  const nowHm = T.etParts(new Date()).hm;
  const all = Object.values(perSym).flatMap(x => x.signals).sort((a, b) => b.hm.localeCompare(a.hm) || b.score - a.score);
  const passing = all.filter(s => s.passes);
  const openSyms = new Set(positions.map(p => p.underlying));
  // Latest bar's tape read per symbol
  const tape = SYMS.map(s => perSym[s]?.last).filter(Boolean);
  const lead = tape.slice().sort((a, b) => Math.abs(b.from_open) - Math.abs(a.from_open))[0];
  const latest = isOpen ? all.filter(s => s.hm >= minusMin(nowHm, 15)) : all;
  const pick = (isOpen ? latest : passing).filter(s => s.passes && !openSyms.has(s.sym)).sort((a, b) => b.score - a.score)[0] || null;
  const best = all.slice().sort((a, b) => b.score - a.score)[0] || null;
  const cand = pick || best;
  const word = (k) => k === "call" ? "calls" : "puts";
  const dir = cand ? (cand.kind === "call" ? "BULLISH" : "BEARISH") : "NEUTRAL";

  const tapeTxt = tape.map(t => `${t.sym} ${T.sg(t.from_open)}% on the day (${T.sg(t.vwap)}% vs VWAP)`).join(", ");
  const atlasLine = cand
    ? `Here's the tape: ${tapeTxt}. ${cand.sym} fired at ${cand.hm} ET, ${cand.why}, and that's one of Meeple's highest-rated setups. I'm leaning ${word(cand.kind)} on ${cand.sym}.`
    : `Here's the tape: ${tapeTxt || "no bars yet"}. I don't see a dip-and-turn or a level bounce on SPY, QQQ or IWM ${isOpen ? "in the last 15 minutes" : "this session"}. Nothing to fade yet, so I'm neutral.`;
  const pm = pre && (pre.latest || pre.checkpoints.filter(c => c.ready).pop());
  const gapTxt = pm ? pm.rows.map(r => `${r.sym} ${T.sg(r.gap)}%`).join(", ") : null;
  const echoLine = `${gapTxt ? `The premarket read had ${gapTxt} versus yesterday's close, so that's the backdrop the crew is trading against.` : "I don't have a premarket read for this session yet."} Index headlines like oil, yields and Fed chatter are noise to the model, so Meeple never trades them on SPY, QQQ or IWM. No catalyst override today${cand ? `, and I won't block the ${cand.sym} setup` : ""}.`;
  const checks = [];
  if (cand) {
    checks.push(`the score is ${cand.score.toFixed(2)} against a ${T.ACTIVE.min_score} floor (${cand.score >= T.ACTIVE.min_score ? "pass" : "fail"})`);
    checks.push(`${cand.hm} ET is ${cand.in_window ? "inside" : "outside"} the ${T.ACTIVE.entry_start}–${T.ACTIVE.entry_end} entry window`);
    checks.push(openSyms.has(cand.sym) ? `we already hold ${cand.sym}` : `there's no open ${cand.sym} position`);
  }
  const shieldVote = pick ? "APPROVE" : "BLOCK";
  const posTxt = positions.length ? `We're holding ${positions.length} Meeple position${positions.length > 1 ? "s" : ""} right now.` : "The paper account is flat right now.";
  const shieldLine = cand
    ? `My checks: ${checks.join(", ")}. ${posTxt} The rules stay on no matter what: 1 contract, a resting −30% stop, +20% target, 15-minute time stop, and flat by 15:25 ET.`
    : `There's nothing for me to approve. ${posTxt} The rules stay on regardless: 1 contract, −30% stop, a cooldown after any loss, and flat by 15:25 ET.`;
  const novaLine = pick
    ? `Decision: ${pick.sym} ${pick.kind}, 0DTE, roughly $0.50–$2.00 premium, 1 contract. It's the highest-ranked setup that cleared Shield, at ${pick.score.toFixed(2)}. ${isOpen ? "Meeple's paper bot runs the same rules and places the order on Alpaca paper." : "This is a replay of the strongest setup Meeple's rules would have taken last session."}`
    : `Decision: no trade. ${best ? `The best setup was ${best.sym} ${best.kind} at ${best.hm} ET with a ${best.score.toFixed(2)} score, and it didn't clear Shield.` : "No winning-setup trigger fired."} Patience is a position, so we wait for the next turn.`;
  const agents = [
    { line: atlasLine, bubble: cand ? `${cand.sym} ${cand.trigger === "turn" ? "turned" : "tagged a level"}. Leaning ${word(cand.kind)}.` : "Tape's quiet. No setup.", vote: cand ? dir : "NEUTRAL" },
    { line: echoLine, bubble: "Index headlines are noise. No override.", vote: cand ? dir : "NEUTRAL" },
    { line: shieldLine, bubble: pick ? "Checks pass. One contract, −30% stop." : "Not clearing my checks.", vote: shieldVote === "APPROVE" ? "APPROVE" : "CAUTIOUS" },
    { line: novaLine, bubble: pick ? `${pick.sym} ${pick.kind}. Paper only.` : "No trade. Patience is a position.", vote: pick ? dir : "NO TRADE" },
  ];
  const agree = agents.filter(a => pick ? (a.vote === dir || a.vote === "APPROVE") : ["NEUTRAL", "CAUTIOUS", "NO TRADE"].includes(a.vote)).length;
  const title = pick ? `${pick.sym} ${pick.kind === "call" ? "calls" : "puts"}: ${pick.trigger === "turn" ? "fade the move" : "bounce off " + T.LEVEL_NAME[pick.level]}.` : "No trade. Wait for the turn.";
  const fills = orders.filter(o => o.status === "filled");
  return {
    session: sessionDate, market_open: isOpen,
    decision: { title, direction: dir, symbol: pick?.sym || null, kind: pick?.kind || null, trigger: pick?.trigger || null,
      score: pick?.score ?? null, alignment: `${agree} / 4`, desc: pick ? `${pick.why}. Setup score ${pick.score.toFixed(2)} (floor ${T.ACTIVE.min_score}).` : (best ? `Best signal ${best.sym} ${best.kind} scored ${best.score.toFixed(2)}, below what Meeple's rules take.` : "No winning-setup trigger fired.") },
    agents,
    signals: all.slice(0, 25),
    signal_counts: { total: all.length, passing: passing.length },
    tape: tape.map(x => ({ sym: x.sym, px: x.px, from_open: +x.from_open.toFixed(2), vwap: +x.vwap.toFixed(2) })),
    paper: account ? {
      equity: +(+account.equity).toFixed(2), last_equity: +(+account.last_equity).toFixed(2),
      day_pl: +((+account.equity) - (+account.last_equity)).toFixed(2), options_level: account.options_trading_level ?? account.options_approved_level ?? null,
      cash: +(+account.cash).toFixed(2), buying_power: +(+(account.options_buying_power ?? account.buying_power)).toFixed(2),
      positions: positions.map(p => ({ symbol: p.symbol, underlying: p.underlying, qty: +p.qty, avg_entry: +(+p.avg_entry_price).toFixed(2),
        current: +(+p.current_price).toFixed(2), market_value: +(+p.market_value).toFixed(2), unrealized_pl: +(+p.unrealized_pl).toFixed(2), unrealized_pct: +((+p.unrealized_plpc) * 100).toFixed(2) })),
      orders_today: orders.length, fills_today: fills.length,
    } : null,
  };
}
function minusMin(hm, m) { const t = +hm.slice(0, 2) * 60 + +hm.slice(3) - m; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; }

module.exports = async (req, res) => {
  const key = process.env.APCA_API_KEY_ID, secret = process.env.APCA_API_SECRET_KEY;
  res.setHeader("content-type", "application/json; charset=utf-8");
  if (!key || !secret) { res.setHeader("cache-control", "s-maxage=300"); return res.status(200).end(JSON.stringify({ mode: "demo", reason: "no paper keys configured" })); }
  try {
    const since = new Date(Date.now() - 45 * 864e5).toISOString();
    const [clock, account, positionsRaw, closed, hist, ...symData] = await Promise.all([
      get(PAPER, "/v2/clock", key, secret), get(PAPER, "/v2/account", key, secret).catch(() => null),
      get(PAPER, "/v2/positions", key, secret).catch(() => []),
      get(PAPER, `/v2/orders?status=closed&after=${encodeURIComponent(since)}&limit=500&direction=desc`, key, secret).catch(() => []),
      get(PAPER, "/v2/account/portfolio/history?period=1M&timeframe=1D", key, secret).catch(() => null),
      ...SYMS.map(s => bars(s, key, secret)),
    ]);
    const lt = await get(DATA, `/v2/stocks/trades/latest?symbols=${SYMS.join(",")}&feed=iex`, key, secret).catch(() => null);
    const quotes = lt && lt.trades ? Object.fromEntries(Object.entries(lt.trades).map(([k, v]) => [k, { px: v.p, t: v.t }])) : {};
    const symBars = symData.map(x => x.reg), rawBySym = Object.fromEntries(SYMS.map((s, k) => [s, symData[k].raw]));
    const pre = D.premarket(rawBySym, new Date());
    const perSym = {}; let sessionDate = null;
    SYMS.forEach((s, k) => {
      const { days, by } = T.buildDays(symBars[k]);
      if (!days.length) return;
      const d = days[days.length - 1], prev = days.length > 1 ? by[days[days.length - 2]] : null;
      sessionDate = sessionDate && sessionDate > d ? sessionDate : d;
      const dayBars = by[d];
      const f = T.features(dayBars, dayBars.length - 1, prev);
      perSym[s] = { signals: T.scanSession(s, dayBars, prev), last: { sym: s, ...f, px: +f.px.toFixed(2) } };
    });
    if (!sessionDate) throw new Error("no bars");
    const after = new Date(`${sessionDate}T00:00:00-05:00`).toISOString();
    const orders = await get(PAPER, `/v2/orders?status=all&after=${encodeURIComponent(after)}&limit=100`, key, secret).catch(() => []);
    const re = /^(SPY|QQQ|IWM|XSP)\d{6}[CP]\d{8}$/;
    const positions = (positionsRaw || []).filter(p => re.test(p.symbol)).map(p => ({ ...p, underlying: p.symbol.match(re)[1] === "XSP" ? "SPY" : p.symbol.match(re)[1] }));
    const ttOrders = (orders || []).filter(o => re.test(o.symbol || ""));
    const m = meeting(sessionDate, !!clock.is_open, perSym, account, positions, ttOrders, pre);
    const book = D.ledger(closed);
    const curve = hist && hist.equity ? hist.timestamp.map((t, i) => ({ d: T.etParts(new Date(t * 1000)).date, eq: hist.equity[i] })).filter(x => x.eq != null && x.eq > 0) : [];
    const etNow = T.etParts(new Date()), active = clock.is_open || (pre && pre.phase !== "open" && etNow.hm >= "04:00");
    res.setHeader("cache-control", active ? "s-maxage=5, stale-while-revalidate=5" : "s-maxage=30, stale-while-revalidate=60");
    return res.status(200).end(JSON.stringify({ mode: clock.is_open ? "live" : "replay", generated_at: new Date().toISOString(), next_open: clock.next_open, ...m, quotes, premarket: pre, notebook: book.trades, record: book.stats, equity_curve: curve }));
  } catch (e) {
    res.setHeader("cache-control", "s-maxage=60");
    return res.status(200).end(JSON.stringify({ mode: "demo", reason: "paper data unavailable", detail: String(e.message || e).slice(0, 80) }));
  }
};
