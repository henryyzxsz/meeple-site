const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSession, findScenes, fullDay, sessionScore, runSymbol, optionPrice } = require('../lib/replay');
const brain = require('../lib/brain');

// Two trading days of noisy 1-minute bars with a gap on the second. Seeds are tried until Meeple finds a trade on that day.
const utc = (d, m) => Date.UTC(2026, 9, d, 0, m) / 1000;
function day(d, base, seed) {
  let price = base, s = seed; const out = [], date = `2026-10-${d}`;
  const noise = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 - 0.5; };
  for (let i = 0; i < 390; i++) {
    const m = 810 + i, open = price; price += (d === 30 ? 0.02 : 0.003) + noise() * 0.3;
    out.push({ time: utc(d, m), open, high: Math.max(open, price) + 0.03, low: Math.min(open, price) - 0.03, close: price, volume: 1000 + Math.round((noise() + 0.5) * 900), etDay: date, etHour: Math.floor((m - 240) / 60), etMinute: (m - 240) % 60 });
  }
  return out;
}
let bars, run, scenes = [], scene;
for (let seed = 1; seed < 500 && !scene; seed++) {
  bars = [...day(29, 500, seed), ...day(30, 512, seed + 1000)]; run = runSymbol('QQQ', bars, {});
  scenes = findScenes([{ sym: 'QQQ', plays: run.plays }]).scenes; scene = scenes.find(s => s.day === '2026-10-30');
}
const session = () => buildSession('QQQ', bars, run, scene.day, scene.hour);

test('a test scene exists on the gap day', () => assert.ok(scene));
test('only hours where Meeple made at least 5% are featured, and the result says so', () => {
  const p = (pnl, hour) => ({ pnl, hour, day: '2026-10-30' }), r = findScenes([{ sym: 'QQQ', plays: [p(500, 10), p(-900, 11), p(400, 12), p(-100, 12), p(240, 13), p(5, 14)] }]);
  assert.equal(r.bestOnly, true);
  assert.deepEqual(r.scenes.map(s => s.hour), [10, 12]);
});
test('the last session stays in even when Meeple lost that hour', () => {
  const p = (pnl, hour, day) => ({ pnl, hour, day }), r = findScenes([{ sym: 'QQQ', plays: [p(-900, 11, '2026-10-30'), p(600, 10, '2026-10-29'), p(-50, 12, '2026-10-29')] }], '2026-10-30');
  assert.deepEqual(r.scenes.map(s => `${s.day} ${s.hour}`), ['2026-10-30 11', '2026-10-29 10']);
});
test('a day still trading is not the last session', () => {
  const unfinished = bars.filter(b => !(b.etDay === '2026-10-30' && b.etHour >= 12));
  assert.equal(fullDay(bars), '2026-10-30');
  assert.equal(fullDay(unfinished), '2026-10-29');
});
test('the last session counts every trade, wins and losses, against SPY', () => {
  const spy = [{ etDay: '2026-10-29', close: 500 }, { etDay: '2026-10-30', close: 510 }];
  const sets = [{ sym: 'SPY', bars: spy, plays: [{ day: '2026-10-30', pnl: 500 }, { day: '2026-10-29', pnl: 9000 }] }, { sym: 'QQQ', bars: [], plays: [{ day: '2026-10-30', pnl: -250 }] }];
  assert.deepEqual(sessionScore(sets, '2026-10-30'), { date: 'Oct 30', trades: 2, wins: 1, meeple: 5, market: 2, beat: true });
  assert.equal(sessionScore(sets, '2026-10-30', { '2026-10-29': 400, '2026-10-30': 500 }).market, 25);
});
test('with no winning hours it shows every hour and does not claim to be best trades', () => {
  const r = findScenes([{ sym: 'QQQ', plays: [{ pnl: -10, hour: 10, day: '2026-10-30' }] }]);
  assert.equal(r.bestOnly, false);
  assert.equal(r.scenes.length, 1);
});
test('the button, the chart and Meeple all match the same hour', () => {
  for (const x of scenes) {
    const s = buildSession('QQQ', bars, run, x.day, x.hour), label = x.label.split(' · ')[2], hour = label.split(' ')[0], first = s.candles[s.startIndex].timeStr;
    assert.equal(s.name, `QQQ · ${label}`);
    assert.ok(first.startsWith(hour === '9' ? '9:30' : `${hour}:`), `${x.label} starts ${first}`);
    for (const p of s.plays) { assert.ok(p.entryIndex >= s.startIndex); assert.ok(s.candles[p.entryIndex].timeStr.startsWith(`${hour}:`)); assert.ok(p.exitIndex > p.entryIndex && p.exitIndex < s.candles.length); }
  }
});
test('a scene keeps an hour of lookback, untouched candles, and runs through Meeple\'s exit', () => {
  const s = session(), real = bars.find(b => b.time === s.candles[70].time);
  assert.equal(s.startIndex, 60);
  assert.equal(s.candles[70].close, +real.close.toFixed(2));
});
test('Meeple cannot see the future: changing later candles never changes earlier decisions', () => {
  const p = run.plays[0], cut = p.exitIndex;
  const changed = bars.map((b, i) => (i > cut ? { ...b, close: b.close + 25, high: b.high + 25, low: b.low + 25, open: b.open + 25 } : b));
  const again = runSymbol('QQQ', changed, {}).plays[0];
  for (const k of ['entryIndex', 'exitIndex', 'kind', 'entryPrice', 'exitPrice', 'pnl']) assert.equal(again[k], p[k]);
});
test('every Meeple trade names its playbook and has six views with one job each', () => {
  for (const p of run.plays) { assert.ok(['Gap and Go', 'Level Break', 'Opening Range Break', 'VWAP Reclaim'].includes(p.setup)); assert.deepEqual(p.checks.map(c => c.job), ['Trend', 'Momentum', 'Setup and risk', 'Volume', 'Other indexes', 'Big picture']); assert.ok(p.checks.every(c => c.text && c.detail)); }
});
test('every Meeple trade explains its thesis, its plan and what happened', () => {
  for (const p of run.plays) {
    const t = p.thesis; assert.ok(t.summary && t.invalidation && !/undefined|NaN/.test(t.summary + t.invalidation + p.review));
    assert.equal(t.conviction.agree, p.checks.filter(c => c.ok).length); assert.equal(t.conviction.of, 6);
    assert.ok(t.plan.cost > 0 && t.plan.risk >= 0 && t.plan.reward >= 0);
    assert.ok(p.story.every(e => e.index > p.entryIndex && e.index <= p.exitIndex && e.text));
  }
});
test('an overstretched RSI is called overstretched, not weak', () => {
  const p = run.plays.find(x => x.checks[1].detail && Number(x.checks[1].detail.match(/RSI ([\d.]+)/)[1]) > 75 && x.kind === 'CALL');
  if (p) assert.match(p.checks[1].text, /overstretched/);
});
test('a skipped signal says why, in words', () => {
  const five = brain.enrich(brain.fiveMinute(bars)), price = (b, kind, side) => (side === 'buy' ? 2 : 1.9), alone = brain.trade(five, price, 5000);
  const against = alone[0].kind === 'CALL' ? -1 : 1, peer = new Map(five.map(b => [b.time, { c: b.vwap + against, vwap: b.vwap }]));
  const pass = brain.scan(five, price, 5000, [peer, peer]).passes.find(x => x.bar === alone[0].entryBar);
  assert.ok(pass); assert.ok(pass.reasons.some(r => r.includes('neither of the other two indexes agreed')));
});
test('VWAP Reclaim waits for a trend strong enough to follow', () => {
  const five = brain.enrich(brain.fiveMinute(bars)), price = (b, kind, side) => (side === 'buy' ? 2 : 1.9);
  for (const p of brain.trade(five, price, 5000).filter(x => x.setup === 'VWAP Reclaim')) assert.ok(five[p.entryBar].adx >= 20);
});
test('Meeple stays inside the budget and its results add up', () => {
  for (const p of run.plays) { assert.ok(p.entryPrice * p.contracts * 100 <= 2100); assert.ok(Math.abs(p.pnl - (p.exitPrice - p.entryPrice) * p.contracts * 100) < 0.01); }
});
test('Meeple never holds more than 10 contracts, even on very cheap options', () => {
  const five = brain.enrich(brain.fiveMinute(bars)), cheap = (b, kind, side) => (side === 'buy' ? 0.05 : 0.03);
  const plays = brain.trade(five, cheap, 5000);
  assert.ok(plays.length);
  assert.ok(plays.every(p => p.contracts <= 10));
});
test('Meeple skips a trade when the other two indexes disagree', () => {
  const five = brain.enrich(brain.fiveMinute(bars)), price = (b, kind, side) => (side === 'buy' ? 2 : 1.9), alone = brain.trade(five, price, 5000);
  const against = alone[0].kind === 'CALL' ? -1 : 1, peer = new Map(five.map(b => [b.time, { c: b.vwap + against, vwap: b.vwap }]));
  const blocked = brain.trade(five, price, 5000, [peer, peer]);
  assert.ok(!blocked.some(p => p.entryBar === alone[0].entryBar));
});
test('5-minute bars add up exactly from the 1-minute bars', () => {
  const five = brain.fiveMinute(bars), f = five[10], part = bars.filter(b => b.etDay === f.day && b.etHour * 60 + b.etMinute >= f.m && b.etHour * 60 + b.etMinute < f.m + 5);
  assert.equal(part.length, 5);
  assert.equal(f.h, Math.max(...part.map(b => b.high)));
  assert.equal(f.c, part[4].close);
});
test('Meeple is out of every trade before the close', () => {
  for (const p of run.plays) { const b = bars[p.exitIndex]; assert.ok(b.etHour * 60 + b.etMinute <= 959); }
});
test('a bad volume print that repeats the day total is replaced', () => {
  const bad = bars.map(b => ({ ...b })); bad[600].volume = 400000;
  assert.ok(brain.cleanVolumes(bad)[600] < 3000);
});
test('option prices behave: calls rise with price, puts fall, and time adds value', () => {
  assert.ok(optionPrice('CALL', 505, 500, 0.2, 0.001) > optionPrice('CALL', 495, 500, 0.2, 0.001));
  assert.ok(optionPrice('PUT', 495, 500, 0.2, 0.001) > optionPrice('PUT', 505, 500, 0.2, 0.001));
  assert.ok(optionPrice('CALL', 500, 500, 0.2, 0.01) > optionPrice('CALL', 500, 500, 0.2, 0.001));
});
test('the prior close uses the official daily close when there is one', () => {
  const s = buildSession('QQQ', bars, run, scene.day, scene.hour, { '2026-10-29': 503.21 });
  assert.equal(s.levels.find(l => l.label === 'Prior close').price, 503.21);
});
test('the replay API turns away made-up scene names before doing any work', async () => {
  const handler = require('../api/replay');
  for (const scene of ['x'.repeat(30), 'SPY-2026-11-02-10&cachebust=1', '../../etc', 'BTC-2026-11-02-10']) {
    const res = { headers: {}, code: 0, body: '', setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, end(b) { this.body = b; } };
    await handler({ method: 'GET', query: { scene } }, res);
    assert.equal(res.code, 400, scene); assert.equal(res.headers['cache-control'], 'no-store');
  }
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, end() {} };
  await handler({ method: 'POST', query: {} }, res); assert.equal(res.code, 405);
});
test('refuses an hour with no Meeple trade', () => {
  assert.throws(() => buildSession('QQQ', bars, run, '2026-10-29', 15));
});
