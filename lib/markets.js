// Index levels, the VIX and year-to-date moves for the News tab. Public market data only: no keys, no user data, no trading data.
// Yahoo Finance is the main source. FRED fills in end-of-day numbers for the four headline series if Yahoo doesn't answer.
const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/";
const FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv";
const HEADERS = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36", accept: "application/json,text/csv,*/*" };
const HEADLINE = [
  { id: "sp500", name: "S&P 500", yahoo: "^GSPC", fred: "SP500" },
  { id: "nasdaq", name: "Nasdaq", yahoo: "^IXIC", fred: "NASDAQCOM" },
  { id: "dow", name: "Dow Jones", yahoo: "^DJI", fred: "DJIA" },
  { id: "vix", name: "VIX", yahoo: "^VIX", fred: "VIXCLS" },
];
const ALSO = [
  { id: "russell", name: "Russell 2000", note: "Smaller US companies", yahoo: "^RUT" },
  { id: "tenyear", name: "10-year Treasury", note: "Yield, in percent", yahoo: "^TNX", unit: "%" },
  { id: "oil", name: "Crude oil", note: "Per barrel", yahoo: "CL=F", unit: "$" },
  { id: "gold", name: "Gold", note: "Per ounce", yahoo: "GC=F", unit: "$" },
  { id: "bitcoin", name: "Bitcoin", note: "Trades around the clock", yahoo: "BTC-USD", unit: "$" },
];

const r2 = x => +x.toFixed(2);
const pct = (a, b) => r2((a / b - 1) * 100);
const dayIn = (ms, timeZone) => new Date(ms).toLocaleDateString("en-CA", { timeZone });
const thin = (list, n = 64) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))])).map(r2);
const reading = (px, prev, base, closes) => ({ px: r2(px), chg: r2(px - prev), chg_pct: pct(px, prev), ytd_pct: pct(px, base), spark: thin([base, ...closes]) });

function fromYahoo(json) {
  const c = json?.chart?.result?.[0], m = c?.meta, px = m?.regularMarketPrice, close = c?.indicators?.quote?.[0]?.close || [];
  const bars = (c?.timestamp || []).map((ts, i) => ({ ts, close: close[i] })).filter(b => Number.isFinite(b.close));
  if (!Number.isFinite(px) || bars.length < 2) throw new Error("no quote");
  const zone = m.exchangeTimezoneName || "America/New_York", last = bars[bars.length - 1];
  // The newest daily bar is the current session, so the previous close is one bar back. On a day off it's the newest bar.
  const prev = dayIn(last.ts * 1000, zone) === dayIn(m.regularMarketTime * 1000, zone) ? bars[bars.length - 2] : last;
  const base = Number.isFinite(m.chartPreviousClose) ? m.chartPreviousClose : bars[0].close;
  const out = { ...reading(px, prev.close, base, bars.map(b => b.close)), as_of: new Date(m.regularMarketTime * 1000).toISOString(), source: "Yahoo Finance" };
  if (m.regularMarketDayHigh > 0) { out.hi = r2(m.regularMarketDayHigh); out.lo = r2(m.regularMarketDayLow); }
  return out;
}

function fromFred(csv, year) {
  const rows = csv.trim().split("\n").slice(1).map(l => l.trim().split(",")).filter(([d, v]) => d && v && Number.isFinite(+v)).map(([d, v]) => ({ d, v: +v }));
  const base = rows.filter(r => r.d < `${year}-01-01`).pop(), now = rows.filter(r => r.d >= `${year}-01-01`);
  if (!base || now.length < 2) throw new Error("no series");
  const last = now[now.length - 1], prev = now[now.length - 2];
  return { ...reading(last.v, prev.v, base.v, now.map(r => r.v)), as_of: `${last.d}T21:00:00.000Z`, source: "FRED, end of day" };
}

async function get(url, type, fetcher) {
  const r = await fetcher(url, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(String(r.status));
  return r[type]();
}
const yahoo = (sym, fetcher) => get(`${YAHOO}${encodeURIComponent(sym)}?range=ytd&interval=1d`, "json", fetcher);

function isOpen(json, now) {
  const reg = json?.chart?.result?.[0]?.meta?.currentTradingPeriod?.regular, t = now / 1000;
  return !!reg && t >= reg.start && t < reg.end;
}

async function markets({ fetcher = fetch, now = Date.now() } = {}) {
  const year = dayIn(now, "America/New_York").slice(0, 4);
  const one = async s => {
    try { const json = await yahoo(s.yahoo, fetcher); return { json, data: fromYahoo(json) }; }
    catch { if (!s.fred) return null; }
    try { return { data: fromFred(await get(`${FRED}?id=${s.fred}&cosd=${year - 1}-12-15`, "text", fetcher), year) }; } catch { return null; }
  };
  const label = (s, r) => ({ id: s.id, name: s.name, ...(s.note ? { note: s.note } : {}), ...(s.unit ? { unit: s.unit } : {}), ...r.data });
  const [top, also] = await Promise.all([HEADLINE, ALSO].map(list => Promise.all(list.map(one))));
  const indexes = HEADLINE.map((s, i) => top[i] && label(s, top[i])).filter(Boolean);
  if (!indexes.length) throw new Error("market data unavailable");
  return { generated_at: new Date(now).toISOString(), market_open: isOpen(top[0]?.json, now), indexes, also: ALSO.map((s, i) => also[i] && label(s, also[i])).filter(Boolean) };
}

module.exports = { markets, fromYahoo, fromFred };
