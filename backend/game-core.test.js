'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const game = require('./game-core');
const call = 'SPY261106C00500000';
const higherCall = 'SPY261106C00505000';
const put = 'SPY261106P00500000';
const day = {
  symbol: 'SPY', date: '2026-11-03', frames: [
    { time: 1_000_000, close: 500, quotes: {
      [call]: { bid: 1.9, ask: 2, time: 1_000_000 },
      [higherCall]: { bid: 0.9, ask: 1, time: 1_000_000 },
      [put]: { bid: 1.4, ask: 1.5, time: 1_000_000 },
    } },
    { time: 1_060_000, close: 502, quotes: {
      [call]: { bid: 2.4, ask: 2.5, time: 1_060_000 },
      [higherCall]: { bid: 1.2, ask: 1.3, time: 1_060_000 },
      [put]: { bid: 0.8, ask: 0.9, time: 1_060_000 },
    } },
  ],
};
test('a bought call fills at ask and sells at bid', () => {
  const run = game.startGame(day);
  game.placeOrder(day, run, 'player', [{ contract: call, side: 'buy', quantity: 1 }]);
  assert.equal(run.player.cash, 9800);
  game.advance(day, run);
  assert.equal(game.mark(run.player, day, run), 10040);
  assert.deepEqual(game.finish(day, run).playerReturn, 0.4);
});
test('both players share starting cash and the same bid ask quotes', () => {
  const run = game.startGame(day);
  for (const who of ['player', 'meeple']) game.placeOrder(day, run, who, [{ contract: call, side: 'buy', quantity: 1 }]);
  game.advance(day, run);
  assert.equal(game.finish(day, run).beatMeeple, false);
});
test('naked short calls and unaffordable puts are rejected without mutating account', () => {
  const run = game.startGame(day);
  assert.throws(() => game.placeOrder(day, run, 'player', [{ contract: call, side: 'sell', quantity: 1 }]), /margin/);
  assert.throws(() => game.placeOrder(day, run, 'player', [{ contract: put, side: 'sell', quantity: 1 }]), /collateral/);
  assert.deepEqual(run.player, { cash: 10000, positions: {}, trades: [] });
});
test('a vertical spread uses both prices and remains fully collateralized', () => {
  const run = game.startGame(day);
  const fill = game.placeOrder(day, run, 'player', [
    { contract: call, side: 'sell', quantity: 1 },
    { contract: higherCall, side: 'buy', quantity: 1 },
  ]);
  assert.equal(fill.cash, 10090);
  game.advance(day, run);
  assert.equal(game.finish(day, run).playerReturn, -0.4);
});
test('invalid and stale quotes are rejected before a run starts', () => {
  const stale = structuredClone(day);
  stale.frames[1].quotes[call].time = 900_000;
  assert.throws(() => game.startGame(stale), /fresh quote/);
});

test('a cent-level advantage wins even when displayed percentages round equally', () => {
  const { finish } = require('./game-core');
  const day = { frames: [{ time: 0, quotes: {} }] };
  const game = { cursor: 0, completed: false, player: {cash:10000.01,positions:{},trades:[]}, meeple:{cash:10000,positions:{},trades:[]} };
  assert.equal(finish(day,game).beatMeeple,true);
});
