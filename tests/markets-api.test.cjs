const test = require('node:test');
const assert = require('node:assert/strict');
const { fromYahoo, fromFred, markets } = require('../lib/markets');

const ts = d => Date.parse(d + 'T14:30:00Z') / 1000;
const chart = (closes, meta = {}) => ({ chart: { result: [{ meta: { regularMarketPrice: closes[closes.length - 1], regularMarketTime: ts('2026-10-30') + 20000, chartPreviousClose: 100, exchangeTimezoneName: 'America/New_York', regularMarketDayHigh: 112, regularMarketDayLow: 108, ...meta }, timestamp: closes.map((_, i) => ts(`2026-10-${String(29 + i - closes.length + 2).padStart(2, '0')}`)), indicators: { quote: [{ close: closes }] } }] } });
const json = body => ({ ok: true, json: async () => body, text: async () => body });

test('year to date is measured from the last close of the prior year', () => {
  assert.equal(fromYahoo(chart([105, 110])).ytd_pct, 10);
});
test('the day change uses the previous session', () => {
  const q = fromYahoo(chart([100, 110]));
  assert.equal(q.chg, 10);
  assert.equal(q.chg_pct, 10);
});
test('on a day with no new bar the newest bar is the previous close', () => {
  const q = fromYahoo(chart([100, 110], { regularMarketTime: ts('2026-10-31'), regularMarketPrice: 121 }));
  assert.equal(q.chg_pct, 10);
});
test('skips empty bars and rejects an empty quote', () => {
  assert.equal(fromYahoo(chart([100, null, 110])).chg, 10);
  assert.throws(() => fromYahoo({ chart: { result: null } }));
});
test('leaves out a day range the source reports as zero', () => {
  assert.equal('hi' in fromYahoo(chart([100, 110], { regularMarketDayHigh: 0 })), false);
});
test('FRED fallback skips blank days and finds the year-end close', () => {
  const q = fromFred('date,value\n2025-12-30,90\n2025-12-31,100\n2026-01-02,\n2026-10-29,110\n2026-10-30,121\n', 2026);
  assert.deepEqual([q.px, q.chg_pct, q.ytd_pct], [121, 10, 21]);
});
test('falls back to FRED only for the headline series, and never invents numbers', async () => {
  const fetcher = async url => { if (url.includes('fred')) return json('date,value\n2025-12-31,100\n2026-10-29,110\n2026-10-30,121\n'); throw new Error('blocked'); };
  const m = await markets({ fetcher, now: Date.parse('2026-10-31T16:00:00Z') });
  assert.deepEqual(m.indexes.map(i => i.id), ['sp500', 'nasdaq', 'dow', 'vix']);
  assert.equal(m.indexes[0].source, 'FRED, end of day');
  assert.deepEqual(m.also, []);
});
test('fails outright when no source answers', async () => {
  await assert.rejects(markets({ fetcher: async () => { throw new Error('down'); } }));
});
