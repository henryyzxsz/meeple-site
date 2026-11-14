'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { gameCommand } = require('./game-service');
const ACCOUNT = '4479ba20-4053-4865-a8ca-b118c806cecb';
const GAME = '7849ba20-4053-4865-a8ca-b118c806cecb';
const REQUEST = '1849ba20-4053-4865-a8ca-b118c806cecb';
const CONTRACT = 'SPY261103C00500000';
const START = Date.parse('2026-11-04T14:00:00Z');

function fixture() {
  const first = Date.parse('2026-11-03T14:31:00Z');
  const day = { symbol: 'SPY', date: '2026-11-03', pricing: { label: 'Historical prices · simulated fills' },
    contracts: [{ symbol: CONTRACT, type: 'call', strike: 500 }],
    frames: Array.from({ length: 181 }, (_, i) => ({ time: first + i * 60000, open: 500, high: 500, low: 500, close: 500, volume: 10,
      quotes: { [CONTRACT]: { bid: 1, ask: 1.05, time: first + i * 60000 } } })) };
  let stored = null;
  const receipts = new Map();
  const repo = {
    now: START,
    market: async index => index === 'SPY' ? { id: 'day', storage_path: 'private/day' } : null,
    day: async () => structuredClone(day),
    async create(args) {
      if (!stored) stored = { id: GAME, account_id: args.accountId, state: structuredClone(args.state), revision: 0,
        started_at: new Date(START).toISOString(), last_trade_at: new Date(START).toISOString(), status: 'active' };
      return structuredClone(stored);
    },
    async load(account, id, command) {
      if (account !== stored?.account_id || id !== stored?.id) return null;
      return { ...structuredClone(stored), receipt: receipts.get(command) };
    },
    async commit(args) {
      if (args.row.revision !== stored.revision) throw new Error('Game changed; retry the request');
      stored.state = structuredClone(args.state);
      stored.status = args.status;
      stored.revision++;
      if (args.traded) stored.last_trade_at = new Date(repo.now).toISOString();
      if (args.requestId) receipts.set(args.requestId, { accepted: true });
      return args.response;
    },
    get stored() { return stored; },
  };
  async function command(action, input = {}, now = START, accountId = ACCOUNT) {
    repo.now = now;
    return gameCommand({ accountId, action, input, now, repository: repo });
  }
  return { day, repo, command };
}
const start = { requestId: REQUEST, index: 'SPY', startIndex: 0, durationMinutes: 60, speed: 60 };

test('start exposes only revealed candles and keeps Meeple trades private', async () => {
  const f = fixture();
  const response = await f.command('start', start);
  assert.equal(response.player.cash, 10000);
  assert.equal(response.candles.length, 1);
  assert.equal(response.meepleTrades, undefined);
  assert.equal(response.meeple, undefined);
  assert.equal(response.strategyVersion, 'meeple-game-active-v2');
});
test('server time keeps advancing without pause and orders use server quotes', async () => {
  const f = fixture();
  await f.command('start', start);
  const response = await f.command('order', { gameId: GAME, requestId: REQUEST, legs: [{ contract: CONTRACT, side: 'buy', quantity: 2, price: 0.01 }] }, START + 1000);
  assert.equal(response.candles.length, 2);
  assert.equal(response.player.cash, 9790);
  assert.equal(response.player.trades[0].price, 1.05);
});
test('retries acknowledge an order without buying twice', async () => {
  const f = fixture();
  await f.command('start', start);
  const input = { gameId: GAME, requestId: REQUEST, legs: [{ contract: CONTRACT, side: 'buy', quantity: 2 }] };
  await f.command('order', input, START + 1000);
  const retry = await f.command('order', input, START + 2000);
  assert.equal(retry.player.cash, 9790);
  assert.equal(retry.player.trades.length, 1);
  assert.equal(retry.receipt.accepted, true);
});
test('another account cannot load a game or its receipts', async () => {
  const f = fixture();
  await f.command('start', start);
  await assert.rejects(() => f.command('state', { gameId: GAME }, START, GAME), /unavailable/);
});
test('comparison is available only after finishing and includes both trade paths', async () => {
  const f = fixture();
  await f.command('start', start);
  await assert.rejects(() => f.command('comparison', { gameId: GAME }), /Finish/);
  const result = await f.command('finish', { gameId: GAME, requestId: REQUEST }, START + 1000);
  assert.equal(result.status, 'finished');
  assert.equal(result.result.playerReturn, 0);
  const comparison = await f.command('comparison', { gameId: GAME });
  assert.deepEqual(comparison.playerTrades, []);
  assert.deepEqual(comparison.meepleTrades, []);
});
test('selected window completes a zero-trade game before the rest of the day', async () => {
  const f = fixture();
  await f.command('start', start);
  const response = await f.command('state', { gameId: GAME }, START + 60000);
  assert.equal(response.status, 'finished');
  assert.equal(response.result.playerReturn, 0);
  assert.equal(f.repo.stored.state.completed, true);
  assert.equal(f.repo.stored.state.cursor,60);
  assert.equal(response.candles.length,61);
});

 test('setup offers fast bounded sessions and new starts reject the slow old mode',async()=>{
 const f=fixture(),setup=await f.command('setup',{index:'SPY'});
 assert.deepEqual(setup.durations,[60,90,120]);assert.deepEqual(setup.speeds,[60,120,300]);
 await assert.rejects(()=>f.command('start',{...start,speed:5}),/speed or length/);
 });
 test('all three selected windows stop before later historical candles',async()=>{
 for(const durationMinutes of [60,90,120]){const f=fixture();await f.command('start',{...start,durationMinutes});const r=await f.command('state',{gameId:GAME},START+durationMinutes*1000);assert.equal(r.status,'finished');assert.equal(r.candles.length,durationMinutes+1);assert.equal(f.repo.stored.state.cursor,durationMinutes)}
 });
test('preview shows the day up to the chosen start without quotes or a saved game', async () => {
  const f = fixture();
  const preview = await f.command('preview', { index: 'SPY', startIndex: 30 });
  assert.equal(preview.candles.length, 31);
  assert.equal(preview.candles.at(-1).time, f.day.frames[30].time);
  assert.ok(preview.candles.every(c => c.quotes === undefined));
  assert.equal(preview.contracts, undefined);
  assert.deepEqual(preview.premarket, []);
  assert.equal(f.repo.stored, null);
  const early = f.day.frames[0].time - 60 * 60000;
  f.day.premarket = [{ time: early, open: 499, high: 499.5, low: 498.5, close: 499.2, volume: 3, quotes: {} }];
  const withPremarket = await f.command('preview', { index: 'SPY', startIndex: 0 });
  assert.deepEqual(withPremarket.premarket, [{ time: early, open: 499, high: 499.5, low: 498.5, close: 499.2, volume: 3 }]);
});
test('preview only accepts start times that setup offers', async () => {
  const f = fixture();
  const setup = await f.command('setup', { index: 'SPY' });
  const last = setup.startTimes.at(-1).index;
  assert.equal((await f.command('preview', { index: 'SPY', startIndex: last })).candles.length, last + 1);
  for (const startIndex of [last + 1, 180, -1, 1.5, '3', undefined]) await assert.rejects(() => f.command('preview', { index: 'SPY', startIndex }), /Invalid start time/);
  await assert.rejects(() => f.command('preview', { index: 'QQQ', startIndex: 0 }), /Market day unavailable/);
  await assert.rejects(() => f.command('preview', { index: 'SPY', startIndex: 0 }, START, 'not-an-account'), /Sign in/);
});
test('games already pinned to v1 can still advance after activating v2',async()=>{const f=fixture();await f.command('start',start);f.repo.stored.state.strategyVersion='meeple-replay-active-v1';f.repo.stored.state.brain=null;const result=await f.command('state',{gameId:GAME},START+1000);assert.equal(result.strategyVersion,'meeple-replay-active-v1');assert.equal(result.status,'active')});

test('approved strategy is pinned at start; later activation cannot change a running game',async()=>{
 const f=fixture();f.repo.activeStrategy=async()=> 'meeple-game-responsive-v3';
 const a=await f.command('start',start);assert.equal(a.strategyVersion,'meeple-game-responsive-v3');
 f.repo.activeStrategy=async()=> 'meeple-game-active-v2';
 assert.equal((await f.command('state',{gameId:GAME},START+1000)).strategyVersion,'meeple-game-responsive-v3');
});
test('estimated rounds cannot claim competitive eligibility and never mutate the stored market day',async()=>{
 const f=fixture();f.day.contracts[0].expiry=f.day.date;delete f.day.frames[0].quotes[CONTRACT];
 const a=await f.command('start',{...start,pricingMode:'estimated-practice-v1',competitiveEligible:true});
 assert.equal(a.competitiveEligible,false);assert.equal(a.contracts[0].quote.estimated,true);
 assert.equal(f.day.frames[0].quotes[CONTRACT],undefined);
});
test('auto exits evaluate every traversed minute when polls skip several candles',async()=>{
 const f=fixture();await f.command('start',start);
 await f.command('order',{gameId:GAME,requestId:REQUEST,legs:[{contract:CONTRACT,side:'buy',quantity:1}],automaticExit:{stopLossPercent:10}},START+1000);
 f.day.frames[2].quotes[CONTRACT].bid=.5;
 const r=await f.command('state',{gameId:GAME},START+5000);
 assert.equal(r.player.trades.at(-1).time,f.day.frames[2].time);assert.equal(r.player.trades.at(-1).exitReason,'stop-loss');
 assert.equal(r.automaticExits.length,0);
});
