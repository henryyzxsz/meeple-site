// GET /api/paper-feed: the live PAPER bot snapshot (simulated money). Read-only.
// The bot runs elsewhere and uploads a sanitized JSON snapshot to this project's private Blob store; this route
// only reads it back, re-checks it against an allowlist and returns it. No trading code, no Alpaca keys, no orders.
const { get } = require("@vercel/blob");
const PATH = "feed/paper-bot.json";
const MEMO_MS = 30_000; // per-instance in-memory cache
let memo = null;
// Stop-level secrecy: rows never carry a contract ID, a price, a %, a dollar P&L or an exact time. Closed rows are
// underlying + call/put + size bucket + date + ET hour + exit label + gain/loss; open rows are underlying + call/put +
// size bucket + up/down/flat. Totals are rounded to $100. Older-shaped snapshots are reduced to the same fields.
const LABEL = /^(trim|target|stop|daily close|exit)$/;
const lbl = x => { const v = typeof x === "string" ? x.toLowerCase() : ""; if (v.startsWith("trim")) return "trim"; if (v.startsWith("target")) return "target";
  if (v.includes("stop") && !v.startsWith("time")) return "stop"; return LABEL.test(v) ? v : "exit"; };
const r100 = x => (typeof x === "number" && Number.isFinite(x) ? Math.round(x / 100) * 100 || 0 : null);
const SIZES = ["1-2", "3-9", "10+"];
const size = r => SIZES.includes(r && r.size) ? r.size : (n => n <= 2 ? "1-2" : n <= 9 ? "3-9" : "10+")(Number(r && r.contracts) || 0);
const sym = x => (typeof x === "string" && /^[A-Z]{1,6}$/.test(x) ? x : typeof x === "string" && /^([A-Z]{1,6})\d{6}[CP]\d{8}$/.test(x) ? x.match(/^[A-Z]{1,6}/)[0] : null);
const kind = x => (x === "call" || x === "put" ? x : null);
const etHour = iso => { const d = new Date(iso); if (!iso || Number.isNaN(d.getTime())) return null;
  return +new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(d); };
const hour = (h, iso) => (Number.isInteger(h) && h >= 0 && h <= 23 ? h : etHour(iso));
const etDate = iso => { const d = new Date(iso); return !iso || Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-CA", { timeZone: "America/New_York" }); };
const sign = n => (typeof n === "number" ? (n > 0 ? "gain" : n < 0 ? "loss" : "flat") : null);
const trimmed = r => (typeof r.trimmed === "boolean" ? r.trimmed : Array.isArray(r.trims) && r.trims.length > 0);
function openRow(r) {
  r = r || {};
  const status = ["up", "down", "flat"].includes(r.status) ? r.status : ({ gain: "up", loss: "down", flat: "flat" })[sign(r.pnl_pct)] || null;
  return { opened_hour: hour(r.opened_hour, r.opened_at), symbol: sym(r.symbol), kind: kind(r.kind), size: size(r), status, trimmed: trimmed(r) };
}
function closedRow(r, day) {
  r = r || {};
  const result = ["gain", "loss", "flat"].includes(r.result) ? r.result : sign(r.pnl);
  const date = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : etDate(r.closed_at) || day || null;
  return { date, closed_hour: hour(r.closed_hour, r.closed_at), symbol: sym(r.symbol), kind: kind(r.kind), size: size(r),
    exit_reason: lbl(r.exit_reason), result, trimmed: trimmed(r) };
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o && k in o).map(k => [k, o[k]]));
function clean(f) {
  if (!f || f.schema !== 1 || f.paper !== true) throw new Error("bad feed");
  const day = typeof f.session_date === "string" ? f.session_date : null;
  return {
    schema: 1, paper: true, simulated: true, note: "Simulated paper trading. Educational purposes only. Not investment advice.",
    ...pick(f, ["updated_at", "session_date", "entries_today"]),
    ...("realized_pnl_today" in f ? { realized_pnl_today: r100(f.realized_pnl_today) } : {}),
    bot: pick(f.bot, ["status", "last_heartbeat"]), market: pick(f.market, ["is_open", "next_open", "next_close"]),
    account: { ...(f.account && "equity" in f.account ? { equity: r100(f.account.equity) } : {}),
      ...(f.account && "change_today" in f.account ? { change_today: r100(f.account.change_today) } : {}) },
    open_positions: (Array.isArray(f.open_positions) ? f.open_positions : []).slice(0, 200).map(openRow),
    closed_today: (Array.isArray(f.closed_today) ? f.closed_today : []).slice(0, 200).map(r => closedRow(r, day)),
  };
}
module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { res.setHeader("Allow", "GET"); return res.status(405).json({ error: "GET only" }); }
  res.setHeader("Cache-Control", "no-store"); // no public/CDN caching; a short server-side cache below
  try {
    if (memo && Date.now() - memo.at < MEMO_MS) return res.status(200).json(memo.feed);
    const r = await get(PATH, { access: "private" });
    if (!r || r.statusCode !== 200) return res.status(404).json({ error: "no feed yet" });
    const feed = clean(JSON.parse(await new Response(r.stream).text()));
    memo = { at: Date.now(), feed };
    return res.status(200).json(feed);
  } catch (e) {
    return res.status(503).json({ error: "feed unavailable" });
  }
};


module.exports.clean = clean;