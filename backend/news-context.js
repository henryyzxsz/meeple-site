'use strict';
// Headline rules, not an LLM or a claim of understanding every news story.
// Updated articles become usable only at updated_at, never at their old date.
const UP = /\b(rally|rallies|surge|surges|gain|gains|higher|rebound|record high|stocks rise|shares rise)\b/i;
const DOWN = /\b(fall|falls|drop|drops|lower|sell-off|selloff|plunge|stocks slide|recession fears)\b/i;
const MARKET = /\b(fed|fomc|inflation|cpi|pce|payroll|jobs|treasury|yields|economy|stock market|wall street|s&p|nasdaq|russell|tariff)\b/i;
function normalizeNews(articles, symbol) {
  const seen = new Set();
  return articles.flatMap(n => {
    const title = String(n.headline || n.title || '').replace(/<[^>]*>/g, '').slice(0, 500);
    const created = Date.parse(n.created_at || n.at), updated = Date.parse(n.updated_at || n.created_at || n.at);
    const relevant = (n.symbols || []).includes(symbol) || MARKET.test(title);
    if (!relevant || !title || !Number.isFinite(created) || !Number.isFinite(updated)) return [];
    const key = String(n.id || title); if (seen.has(key)) return []; seen.add(key);
    const up = UP.test(title), down = DOWN.test(title);
    return [{ id: key, title, time: Math.max(created, updated), source: String(n.source || 'Alpaca news').slice(0, 80),
      url: /^https:\/\//.test(n.url || '') ? n.url : null, direction: up && !down ? 1 : down && !up ? -1 : 0 }];
  }).sort((a, b) => a.time - b.time);
}
function newsContext(day, time, direction) {
  const visible = (day.news || []).filter(n => n.time <= time && n.time >= time - 4 * 3600_000);
  const votes = visible.reduce((sum, n) => sum + n.direction, 0);
  const conflict = votes !== 0 && Math.sign(votes) !== direction;
  return { status: !visible.length ? 'unavailable' : conflict ? 'conflicting' : votes === 0 ? 'mixed' : 'confirming',
    sizeMultiplier: conflict ? 0.5 : 1, headlines: visible.slice(-5),
    explanation: !visible.length ? 'Relevant historical news is unavailable; using chart rules.' : conflict
      ? 'Headline direction conflicts with the chart; the position budget is halved.'
      : 'Available historical headlines do not oppose this setup.' };
}
async function importNews(request, symbol, from, until) {
  const rows = []; let token;
  try {
    for (let page = 0; page < 5; page++) {
      const query = new URLSearchParams({ start: from, end: until, limit: '50', sort: 'asc', include_content: 'false' });
      if (token) query.set('page_token', token);
      const response = await request('data', '/v1beta1/news?' + query);
      rows.push(...(response.news || [])); token = response.next_page_token;
      if (!token) break;
    }
    return { news: normalizeNews(rows, symbol), newsStatus: token ? 'partial' : 'available' };
  } catch { return { news: [], newsStatus: 'unavailable' }; }
}
module.exports = { normalizeNews, newsContext, importNews };
