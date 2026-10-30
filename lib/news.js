// Market news briefing for the Premarket tab. Pulls public finance headlines (no user data at all),
// dedupes them, tags themes, and writes a short plain-English overview of what's moving markets.
const FEEDS = [
  { src: "Yahoo Finance", url: "https://feeds.finance.yahoo.com/rss/2.0/headline?s=SPY,QQQ,IWM,%5EGSPC,%5EIXIC&region=US&lang=en-US" },
  { src: "CNBC", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  { src: "CNBC Markets", url: "https://www.cnbc.com/id/20910258/device/rss/rss.html" },
  { src: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
  { src: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_marketpulse" },
  { src: "Investing.com", url: "https://www.investing.com/rss/news_25.rss" },
  { src: "Seeking Alpha", url: "https://seekingalpha.com/market_currents.xml" },
];
const THEMES = [
  ["Fed & rates", /\b(fed|fomc|powell|rate cut|rate hike|interest rate|treasur|yield|bond)/i],
  ["Inflation", /\b(inflation|cpi|pce|ppi|prices rose|price index)/i],
  ["Jobs & economy", /\b(jobs|payroll|jobless|unemployment|gdp|recession|retail sales|consumer|economy|manufacturing|ism)\b/i],
  ["Earnings", /\b(earnings|quarter|q[1-4]\b|revenue|guidance|eps|profit|results|beats|misses)/i],
  ["Big tech & AI", /\b(apple|microsoft|nvidia|amazon|alphabet|google|meta|tesla|ai\b|chip|semiconductor)/i],
  ["Oil & energy", /\b(oil|crude|opec|brent|energy|gasoline|natural gas)/i],
  ["Trade & geopolitics", /\b(tariff|china|trade war|sanction|war|ukraine|russia|israel|iran|election|white house|trump|congress|shutdown)/i],
  ["Crypto", /\b(bitcoin|crypto|ethereum|btc|coinbase|binance)/i],
];
const MOOD_UP = /\b(rall|surge|jump|soar|gain|record high|climb|rebound|beat|upgrade|rise|rises|higher)/i;
const MOOD_DN = /\b(fall|falls|drop|slump|plunge|tumble|sell-?off|slide|sink|miss|downgrade|lower|fear|worr|bloodbath|crash)/i;

const dec = s => (s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&apos;|&#8217;|&rsquo;/g, "'").replace(/&quot;|&#8220;|&#8221;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i")); return m ? dec(m[1]) : ""; };

async function rss(f) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4500);
  try {
    const r = await fetch(f.url, { signal: ctl.signal, headers: { "user-agent": "Mozilla/5.0 (Meeple news desk)", accept: "application/rss+xml,text/xml,*/*" } });
    if (!r.ok) return [];
    const x = await r.text();
    return (x.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map(it => ({ source: f.src, title: tag(it, "title"), url: tag(it, "link"), at: new Date(tag(it, "pubDate") || tag(it, "dc:date")).toISOString?.() })).filter(n => n.title && n.url);
  } catch { return []; } finally { clearTimeout(t); }
}
async function alpacaNews(key, secret) {
  if (!key || !secret) return [];
  try {
    const r = await fetch("https://data.alpaca.markets/v1beta1/news?limit=50&sort=desc&exclude_contentless=false", { headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret } });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.news || []).map(n => ({ source: "Benzinga", title: dec(n.headline), url: n.url, at: n.created_at, symbols: (n.symbols || []).slice(0, 4) }));
  } catch { return []; }
}
function safeIso(s) { const d = new Date(s); return isNaN(d) ? null : d.toISOString(); }

async function briefing({ key, secret, gaps } = {}) {
  const lists = await Promise.all([...FEEDS.map(rss), alpacaNews(key, secret)]);
  const cutoff = Date.now() - 24 * 3600e3, seen = new Set(), items = [];
  for (const n of lists.flat()) {
    n.at = safeIso(n.at); if (!n.at || Date.parse(n.at) < cutoff || Date.parse(n.at) > Date.now() + 36e5) continue;
    const k = n.title.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").slice(0, 8).join(" ");
    if (seen.has(k)) continue; seen.add(k);
    n.themes = THEMES.filter(([, re]) => re.test(n.title)).map(([t]) => t);
    n.mood = MOOD_UP.test(n.title) && !MOOD_DN.test(n.title) ? "up" : MOOD_DN.test(n.title) && !MOOD_UP.test(n.title) ? "down" : "neutral";
    items.push(n);
  }
  items.sort((a, b) => b.at.localeCompare(a.at));
  const sources = [...new Set(items.map(i => i.source))];
  const counts = {}; for (const i of items) for (const t of i.themes) counts[t] = (counts[t] || 0) + 1;
  const themes = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n, headlines: items.filter(i => i.themes.includes(name)).slice(0, 3).map(i => ({ title: i.title, source: i.source, url: i.url })) }));
  const up = items.filter(i => i.mood === "up").length, dn = items.filter(i => i.mood === "down").length;
  const mood = !items.length ? null : up > dn * 1.4 ? "upbeat" : dn > up * 1.4 ? "cautious" : "mixed";
  const overview = [];
  if (items.length) {
    const top = themes.slice(0, 3).map(t => t.name.replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()));
    overview.push(`Across ${items.length} headlines from ${sources.length} outlets in the last 24 hours, the biggest stories are ${top.length > 1 ? top.slice(0, -1).join(", ") + " and " + top[top.length - 1] : top[0] || "company-specific news"}.`);
    overview.push(`The tone of the coverage is ${mood}: ${up} headlines point to gains and ${dn} point to losses or worries.`);
    if (gaps && gaps.length) {
      const avg = gaps.reduce((a, g) => a + g.gap, 0) / gaps.length;
      overview.push(`Premarket trading has the major index ETFs ${Math.abs(avg) < 0.15 ? "roughly flat" : avg > 0 ? "higher" : "lower"} (${gaps.map(g => `${g.sym} ${g.gap >= 0 ? "+" : ""}${g.gap.toFixed(2)}%`).join(", ")}), ${(avg > 0.15 && mood === "cautious") || (avg < -0.15 && mood === "upbeat") ? "which doesn't match the headlines, so expect a choppy open" : "which lines up with the headlines"}.`);
    }
    const lead = themes[0] && themes[0].headlines[0];
    if (lead) overview.push(`Leading the coverage: "${lead.title}" (${lead.source}).`);
  } else overview.push("News feeds didn't respond just now. The desk tries again in a minute.");
  return { generated_at: new Date().toISOString(), sources, mood, overview, themes, headlines: items.slice(0, 30) };
}
module.exports = { briefing };
