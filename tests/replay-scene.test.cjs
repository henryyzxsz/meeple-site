const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSession, optionPrice } = require('../lib/replay');

// Two trading days of 1-minute bars, a slow rise then a slide after 2 PM ET on the trade day.
const utc = (d, h, m) => Date.UTC(2026, 9, d, h, m) / 1000; // 13:30 UTC is 9:30 AM ET before the clock change
function day(d, base) {
  const out = [];
  for (let i = 0; i < 390; i++) {
    const m = 810 + i, close = base + i * 0.01 - (d === 30 && i > 270 ? (i - 270) * 0.08 : 0);
    out.push({ time: utc(d, Math.floor(m / 60), m % 60), open: close - 0.02, high: close + 0.05, low: close - 0.05, close, volume: 1000 });
  }
  return out;
}
const bars = [...day(29, 500), ...day(30, 505)];
const trade = over => ({ id: '2026-10-30#1', underlying: 'SPY', kind: 'put', date: '2026-10-30', open_hour: 14, close_hour: 15, size: '3-9', result: 'WIN', exit_reason: 'target', ...over });

test('a scene starts at the hour Meeple traded with an hour of real lookback', () => {
  const s = buildSession(trade(), bars, 20);
  assert.equal(s.startIndex, 60);
  assert.equal(s.candles[s.startIndex].timeStr, '2:00 PM');
  assert.equal(s.candles[0].timeStr, '1:00 PM');
  assert.equal(s.candles.at(-1).timeStr, '3:59 PM');
});
test('a morning trade looks back into the prior session', () => {
  const s = buildSession(trade({ open_hour: 9, close_hour: 10 }), bars, 20);
  assert.equal(s.startIndex, 60);
  assert.equal(s.candles[0].timeStr, '3:00 PM');
  assert.equal(s.candles[s.startIndex].timeStr, '9:30 AM');
});
test('candles are the real bars, untouched', () => {
  const s = buildSession(trade(), bars, 20), source = bars.find(b => b.time === s.candles[70].time);
  assert.equal(s.candles[70].close, +source.close.toFixed(2));
});
test('Meeple stays inside its real hours and matches its real result', () => {
  for (const [kind, result] of [['put', 'WIN'], ['call', 'LOSS']]) {
    const s = buildSession(trade({ kind, result, exit_reason: result === 'LOSS' ? 'stop' : 'target' }), bars, 20), c = s.candles, b = s.bot;
    assert.equal(b.kind, kind.toUpperCase());
    assert.ok(b.entryIndex >= s.startIndex);
    assert.match(c[b.entryIndex].timeStr, /^2:/);
    assert.match(c[b.exitIndex].timeStr, /^3:/);
    const key = kind === 'put' ? ['putAsk', 'putBid'] : ['callAsk', 'callBid'], move = c[b.exitIndex][key[1]] - c[b.entryIndex][key[0]];
    assert.equal(Math.sign(move), result === 'WIN' ? 1 : -1);
  }
});
test('never exposes private fields, and the budget is $5,000', () => {
  const s = buildSession(trade(), bars, 20);
  assert.equal(s.maxBudget, 5000);
  assert.equal(s.dataSource, 'simulated');
  assert.ok(s.candles[0].hour === undefined);
});
test('VWAP runs from the market open, so one heavy minute in the scene barely moves it', () => {
  const heavy = bars.map(b => ({ ...b }));
  const spike = heavy.findIndex(b => b.time === utc(30, 18, 30));
  heavy[spike].volume = 3000;
  const s = buildSession(trade(), heavy, 20), i = s.candles.findIndex(c => c.time === heavy[spike].time);
  assert.ok(Math.abs(s.candles[i].vwap - s.candles[i - 1].vwap) < 0.05);
  const first = heavy.filter(b => b.time >= utc(30, 13, 30)).slice(0, 2);
  assert.ok(s.candles[0].vwap < first[0].close + 5);
});
test('a bad volume print that repeats the day total does not bend VWAP', () => {
  const clean = buildSession(trade(), bars, 20), bad = bars.map(b => ({ ...b })), i = bad.findIndex(b => b.time === utc(30, 18, 30));
  bad[i].volume = 1000 * 300;
  const s = buildSession(trade(), bad, 20), at = s.candles.findIndex(c => c.time === bad[i].time);
  assert.ok(Math.abs(s.candles[at].vwap - clean.candles[at].vwap) < 0.02);
});
test('the prior close uses the official daily close when there is one', () => {
  assert.equal(buildSession(trade(), bars, 20, { '2026-10-29': 503.21 }).levels.find(l => l.label === 'Prior close').price, 503.21);
  assert.equal(buildSession(trade(), bars, 20).levels.find(l => l.label === 'Prior close').price, +bars[389].close.toFixed(2));
});
test('option prices behave: calls rise with price, puts fall, and time adds value', () => {
  assert.ok(optionPrice('CALL', 505, 500, 0.2, 0.001) > optionPrice('CALL', 495, 500, 0.2, 0.001));
  assert.ok(optionPrice('PUT', 495, 500, 0.2, 0.001) > optionPrice('PUT', 505, 500, 0.2, 0.001));
  assert.ok(optionPrice('CALL', 500, 500, 0.2, 0.01) > optionPrice('CALL', 500, 500, 0.2, 0.001));
});
test('refuses a scene with no candles instead of making them up', () => {
  assert.throws(() => buildSession(trade({ date: '2026-10-20' }), bars, 20));
});
