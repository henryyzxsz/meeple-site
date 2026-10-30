// Pulls real 1-minute regular-session bars from Alpaca market data (IEX feed) and writes
// one JSON file per session to public/sessions/, plus an index. Run: node scripts/fetch-sessions.mjs
// TODO(compliance): confirm Alpaca market-data terms allow public display of bundled IEX bars.
import fs from 'node:fs';
const KEY = process.env.APCA_API_KEY_ID, SEC = process.env.APCA_API_SECRET_KEY;
if (!KEY || !SEC) { console.error('missing Alpaca env'); process.exit(1); }
const H = { 'APCA-API-KEY-ID': KEY, 'APCA-API-SECRET-KEY': SEC };
const PLAN = { SPY: 45, QQQ: 8, IWM: 8 };
const OUT = new URL('../public/sessions/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const etFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const et = iso => { const p = Object.fromEntries(etFmt.formatToParts(new Date(iso)).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, m: (+p.hour % 24) * 60 + +p.minute }; };
async function get(url) { const r = await fetch(url, { headers: H }); if (!r.ok) throw new Error(r.status + ' ' + await r.text()); return r.json(); }
async function bars(sym, start, end, tf) {
  let out = [], token = '';
  do { const j = await get(`https://data.alpaca.markets/v2/stocks/${sym}/bars?timeframe=${tf}&start=${start}&end=${end}&feed=iex&limit=10000&adjustment=raw${token ? '&page_token=' + token : ''}`); out.push(...(j.bars || [])); token = j.next_page_token; } while (token);
  return out;
}
const r2 = x => Math.round(x * 100) / 100;
function tag(s) {
  const o = s.bars[0][1], c = s.bars.at(-1)[4], hi = Math.max(...s.bars.map(b => b[2])), lo = Math.min(...s.bars.map(b => b[3]));
  const gap = (o / s.prev_close - 1) * 100, move = (c / o - 1) * 100, range = (hi - lo) / o * 100;
  if (Math.abs(gap) >= 0.4 && Math.sign(move) === -Math.sign(gap) && Math.abs(move) > Math.abs(gap) * 0.5) return 'reversal';
  if (gap >= 0.4) return 'gap up'; if (gap <= -0.4) return 'gap down';
  if (Math.abs(move) >= 0.5 && Math.abs(move) >= range * 0.55) return 'trend day';
  return 'chop';
}
const end = new Date(); const start = new Date(Date.now() - 100 * 864e5);
const index = [];
for (const [sym, n] of Object.entries(PLAN)) {
  const daily = await bars(sym, start.toISOString().slice(0, 10), end.toISOString(), '1Day');
  const minute = await bars(sym, new Date(Date.now() - 80 * 864e5).toISOString().slice(0, 10), end.toISOString(), '1Min');
  const byDay = {};
  for (const b of minute) { const t = et(b.t); if (t.m < 570 || t.m >= 960) continue; (byDay[t.date] ||= []).push([t.m - 570, r2(b.o), r2(b.h), r2(b.l), r2(b.c), b.v]); }
  const dd = daily.map(b => ({ date: et(b.t).date, c: b.c }));
  const days = Object.keys(byDay).sort().filter(d => byDay[d].length >= 300 && byDay[d].at(-1)[0] >= 385);
  const today = et(new Date().toISOString());
  const done = days.filter(d => d < today.date || today.m >= 965);
  for (const d of done.slice(-n)) {
    const i = dd.findIndex(x => x.date === d); if (i < 1) continue;
    const s = { sym, date: d, prev_close: r2(dd[i - 1].c), source: 'Alpaca market data, IEX feed, 1-minute bars (raw)', simulated: false, bars: byDay[d] };
    s.tag = tag(s);
    fs.writeFileSync(`${OUT}${sym}-${d}.json`, JSON.stringify(s));
    index.push({ id: `${sym}-${d}`, sym, date: d, tag: s.tag, bars: s.bars.length });
  }
}
index.sort((a, b) => a.date < b.date ? 1 : -1);
fs.writeFileSync(`${OUT}index.json`, JSON.stringify({ generated_at: new Date().toISOString(), source: 'Alpaca market data (IEX feed)', sessions: index }, null, 0));
console.log('sessions', index.length, Object.entries(index.reduce((a, x) => (a[x.tag] = (a[x.tag] || 0) + 1, a), {})));
