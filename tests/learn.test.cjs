const test = require('node:test'), assert = require('node:assert/strict');
const L = require('../dist/shared/learn-engine.js');
const SEEDS = Array.from({ length: 80 }, (_, i) => 1 + i * 7919);
const lessons = id => SEEDS.map(s => L.build(['breakout', 'slide', 'fakeout', 'quiet', 'dip', 'drop'].indexOf(id), s));

test('every lesson decides at exactly $100, with 30 minutes behind and 15 ahead', () => {
  for (let i = 0; i < L.COUNT; i++) for (const seed of SEEDS) {
    const l = L.build(i, seed);
    assert.equal(l.candles.length, L.LOOK + L.MINUTES);
    assert.equal(l.candles[L.LOOK - 1].minute, 0);
    assert.equal(l.candles[L.LOOK - 1].close, L.STRIKE);
    assert.equal(L.priceAt(l, 0), 100);
    for (const c of l.candles) assert.ok(c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close) && c.volume > 0, `${l.id} candle ${c.minute}`);
    assert.equal(l.views.length, 6);
    assert.deepEqual(l.views.map(v => v.name), ['Atlas', 'Echo', 'Shield', 'Nova', 'Orbit', 'Sage']);
  }
});

test('each lesson ends the way its story says, whatever the wiggles', () => {
  for (const l of lessons('breakout')) { const m = L.meeple(l, 1); assert.equal(m.choice, 'call'); assert.equal(m.reason, 'target'); assert.ok(m.pnl > 0); assert.ok(L.result(l, 'call', 1, 15).pnl > 0 && L.result(l, 'put', 1, 15).pnl < 0); }
  for (const l of lessons('slide')) { const m = L.meeple(l, 1); assert.equal(m.choice, 'put'); assert.equal(m.reason, 'target'); assert.ok(m.pnl > 0); assert.ok(L.result(l, 'call', 1, 15).pnl < 0); }
  // The fake-out: Meeple is wrong, but its planned exit loses much less than holding to the end.
  for (const l of lessons('fakeout')) { const m = L.meeple(l, 1), held = L.result(l, 'call', 1, 15); assert.equal(m.reason, 'stop'); assert.ok(m.pnl < 0 && m.pnl > held.pnl / 2, `${m.pnl} vs ${held.pnl}`); assert.ok(L.result(l, 'put', 1, 15).pnl > 0); }
  // The quiet lunch: Meeple waits, and both the call and the put lose to time.
  for (const l of lessons('quiet')) { const m = L.meeple(l, 1); assert.equal(m.choice, 'wait'); assert.equal(m.pnl, 0); assert.ok(L.result(l, 'call', 1, 15).pnl < 0 && L.result(l, 'put', 1, 15).pnl < 0); }
  // The dip that held: selling in the dip loses, and Meeple's exit is never touched.
  for (const l of lessons('dip')) { const m = L.meeple(l, 1); assert.equal(m.reason, 'target'); assert.ok(m.pnl > 0); assert.ok(L.result(l, 'call', 1, 3).pnl < 0); }
  for (const l of lessons('drop')) { const m = L.meeple(l, 1); assert.equal(m.choice, 'put'); assert.equal(m.reason, 'target'); assert.ok(m.pnl > 0); assert.equal(l.down, 6); }
});

test('a result splits into the price move and time, and a buyer never loses more than they paid', () => {
  for (let i = 0; i < L.COUNT; i++) for (const seed of SEEDS.slice(0, 10)) {
    const l = L.build(i, seed);
    for (const choice of ['call', 'put']) for (const n of [1, 2, 3]) for (let minute = 1; minute <= 15; minute++) {
      const r = L.result(l, choice, n, minute);
      assert.equal(Math.round((r.fromMove + r.fromTime) * 100), Math.round(r.pnl * 100));
      assert.ok(r.fromTime < 0 && r.pnl >= -r.cost && r.cost === 150 * n);
    }
    assert.deepEqual(L.result(l, 'wait', 0, 15), { choice: 'wait', contracts: 0, minute: 15, cost: 0, worth: 0, pnl: 0, pct: 0, fromMove: 0, fromTime: 0 });
  }
  assert.equal(L.value('call', 101, 0).worth, 2.1);
  assert.equal(L.value('put', 101, 15).worth, 0.72);
});

test('the lesson changes every day, and its wiggles change every cycle', () => {
  const day = n => L.today(new Date(2026, 10, 13 + n));
  assert.equal(new Set([0, 1, 2, 3, 4, 5].map(n => day(n).index)).size, 6);
  assert.deepEqual(day(0), L.today(new Date(2026, 10, 13, 23, 59)));
  assert.equal(day(0).index, day(6).index);
  assert.notEqual(day(0).seed, day(6).seed);
  const a = L.build(day(0).index, day(0).seed), b = L.build(day(6).index, day(6).seed);
  assert.equal(a.title, b.title);
  assert.notDeepEqual(a.candles.map(c => c.close), b.candles.map(c => c.close));
});
