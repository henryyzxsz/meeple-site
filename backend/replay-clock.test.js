'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { replayCursor } = require('./replay-clock');
const frames = Array.from({ length: 391 }, (_, i) => ({ time: 1_000_000 + i * 60_000 }));
const input = { frames, startIndex: 0, startedAt: 10_000, speed: 5 };

test('server time reveals only reached candles at the chosen speed', () => {
  assert.deepEqual(replayCursor(input, 10_000 + 11_999), { status: 'active', cursor: 0 });
  assert.deepEqual(replayCursor(input, 10_000 + 12_000), { status: 'active', cursor: 1 });
});
test('an hour with no accepted trade times out before the recorded day finishes', () => {
  assert.equal(replayCursor(input, 10_000 + 3_600_000).status, 'timed_out');
  assert.equal(replayCursor({ ...input, lastTradeAt: 3_000_000 }, 3_610_000).status, 'active');
});
test('a short session that finishes before the timeout produces a normal completion', () => {
  assert.deepEqual(replayCursor({ ...input, startIndex: 360 }, 10_000 + 3_600_000), { status: 'completed', cursor: 390 });
});
test('invalid speeds and future trading timestamps cannot advance the clock', () => {
  assert.throws(() => replayCursor({ ...input, speed: 100 }, 11_000), /clock/);
  assert.throws(() => replayCursor({ ...input, lastTradeAt: 12_000 }, 11_000), /clock/);
});

test('normal fast play reveals one market minute per second and stops at 60 minutes',()=>{
 const game={...input,speed:60,endIndex:60,endTime:frames[60].time};
 assert.deepEqual(replayCursor(game,10999),{status:'active',cursor:0});
 assert.deepEqual(replayCursor(game,11000),{status:'active',cursor:1});
 assert.deepEqual(replayCursor(game,70000),{status:'completed',cursor:60});
 assert.deepEqual(replayCursor(game,999999),{status:'completed',cursor:60});
});
test('90 and 120 market minutes finish in 90 and 120 real seconds',()=>{
 for(const duration of [90,120]){
  const game={...input,speed:60,endIndex:duration};
  assert.equal(replayCursor(game,10000+duration*1000-1).status,'active');
  assert.deepEqual(replayCursor(game,10000+duration*1000),{status:'completed',cursor:duration});
 }
});
