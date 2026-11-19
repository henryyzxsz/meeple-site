'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { easternTimestamp, importLatestDay } = require('./alpaca-import');
const bar = (t, c) => ({ t, o: c, h: c, l: c, c, v: 10 });
const symbols = ['SPY261102C00500000', 'SPY261102C00501000', 'SPY261102P00500000', 'SPY261102P00499000'];
function fixture(incomplete = false, premarket = 'ok') {
  const calls = [];
  return { calls, request: async (service, path) => {
    calls.push({ service, path });
    if (path.startsWith('/v2/calendar')) return [
      { date: '2026-11-02', open: '09:30', close: '16:00' },
      { date: '2026-11-03', open: '09:30', close: '16:00' },
    ];
    if (path.startsWith('/v2/stocks') && decodeURIComponent(path).includes('start=2026-11-02T09:00')) return premarket === 'fail' ? Promise.reject(new Error('Alpaca data returned 500'))
      : { bars: [bar('2026-11-02T09:00:00Z', 499), bar('2026-11-02T14:29:00Z', 499.5), bar('2026-11-02T14:30:00Z', 500)] };
    if (path.startsWith('/v2/stocks')) return { bars: [bar('2026-11-02T14:30:00Z', 500), bar(incomplete ? '2026-11-02T20:58:00Z' : '2026-11-02T20:59:00Z', 501)] };
    if (path.startsWith('/v2/options/contracts')) return { option_contracts: symbols.map(symbol => ({
      symbol, underlying_symbol: 'SPY', multiplier: '100', expiration_date: '2026-11-02',
      type: symbol.includes('C') ? 'call' : 'put', strike_price: '500',
    })) };
    return { bars: Object.fromEntries(symbols.map(s => [s, [bar('2026-11-02T14:30:00Z', 2), bar('2026-11-02T20:59:00Z', 3)]])) };
  } };
}
test('the importer uses the last completed exchange day and existing free access', async () => {
  const f = fixture();
  const day = await importLatestDay({ symbol: 'SPY', now: new Date('2026-11-03T17:00:00Z'), request: f.request });
  assert.equal(day.date, '2026-11-02');
  assert.equal(day.contracts.length, 4);
  assert.equal(day.pricing.label, 'Historical prices · simulated fills');
  assert.ok(f.calls.every(c => !c.path.includes('feed=opra')));
});
test('premarket candles are kept apart from the game frames, before the open', async () => {
  const day = await importLatestDay({ symbol: 'SPY', now: new Date('2026-11-03T17:00:00Z'), request: fixture().request });
  assert.deepEqual(day.premarket.map(b => b.close), [499, 499.5]);
  assert.ok(day.premarket.every(b => b.quotes === undefined && b.time <= day.frames[0].time));
  assert.equal(day.frames.length, 3);
  assert.equal(day.frames[0].time, Date.parse('2026-11-02T14:30:00Z'));
  assert.equal(day.frames[0].quotes[symbols[0]].ask, 2.05);
  const missing = await importLatestDay({ symbol: 'SPY', now: new Date('2026-11-03T17:00:00Z'), request: fixture(false, 'fail').request });
  assert.deepEqual(missing.premarket, []);
  assert.equal(missing.frames.length, 3);
});
test('exchange timestamps handle daylight saving and early closes', () => {
  assert.equal(easternTimestamp('2026-07-01', '09:30'), '2026-07-01T13:30:00.000Z');
  assert.equal(easternTimestamp('2026-11-27', '13:00'), '2026-11-27T18:00:00.000Z');
});
test('incomplete market close data is not published', async () => {
  await assert.rejects(() => importLatestDay({ symbol: 'SPY', now: new Date('2026-11-03T17:00:00Z'), request: fixture(true).request }), /closing minute/);
});
