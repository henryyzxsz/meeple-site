'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildMarketDay } = require('./historical-pricing');
const { startGame, placeOrder } = require('./game-core');
const contract = 'SPY261106C00500000';
const bar = (minute, close) => ({ t: `2026-11-03T14:${String(30 + minute).padStart(2, '0')}:00Z`, o: close, h: close, l: close, c: close, v: 10 });
const make = () => buildMarketDay({ symbol: 'SPY', date: '2026-11-03', underlyingBars: Array.from({ length: 8 }, (_, i) => bar(i, 500)), optionBars: { [contract]: [bar(1, 2), bar(7, 99)] } });
test('an option close is revealed only after its minute finishes', () => {
  const day = make();
  assert.equal(day.frames[0].quotes[contract], undefined);
  assert.equal(day.frames[0].time, Date.parse('2026-11-03T14:30:00Z'));
  assert.equal(day.frames[2].time, Date.parse('2026-11-03T14:32:00Z'));
  assert.equal(day.frames[2].quotes[contract].ask, 2.05);
  assert.equal(day.frames[7].quotes[contract].ask, 2.05);
  assert.equal(day.frames[8].quotes[contract].ask, 101.48);
});
test('the opening frame uses only opening prints, so players may buy at the bell', () => {
  const stock = { t: '2026-11-03T14:30:00Z', o: 500, h: 510, l: 500, c: 510, v: 100 };
  const option = { t: stock.t, o: 1, h: 4, l: 1, c: 4, v: 10 };
  const day = buildMarketDay({symbol:'SPY',date:'2026-11-03',underlyingBars:[stock],optionBars:{[contract]:[option]}});
  assert.equal(day.frames[0].close, 500);
  assert.equal(day.frames[0].quotes[contract].ask, 1.03);
  assert.equal(day.frames[1].close, 510);
  assert.equal(day.frames[1].quotes[contract].ask, 4.1);
  day.contracts = [{symbol:contract,type:'call',strike:500}];
  const run = startGame(day,{startIndex:0});
  assert.equal(placeOrder(day,run,'player',[{contract,side:'buy',quantity:1}]).fills[0].price,1.03);
});
test('old marks stay visible but cannot be used to open or close a trade', () => {
  const day = make();
  // An additional minute without an option bar pushes the observed mark past five minutes.
  day.frames[6].quotes[contract].tradable = false;
  const run = startGame(day, { startIndex: 6 });
  assert.throws(() => placeOrder(day, run, 'player', [{ contract, side: 'buy', quantity: 1 }]), /recent/);
  assert.equal(run.player.cash, 10000);
});
test('pricing disclosure accompanies the generated day', () => {
  assert.equal(make().pricing.kind, 'historical-bars-simulated-fills-v1');
});
