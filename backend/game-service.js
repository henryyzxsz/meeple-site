'use strict';
const { startGame, placeOrder, finish, mark } = require('./game-core');
const { replayCursor } = require('./replay-clock');
const activeStrategy=require('./strategy-game');
const responsiveStrategy=require('./strategy-responsive');
const { withEstimatedPrices }=require('./estimated-pricing');
const { validateExit, recordExit, processExits }=require('./automatic-exits');
const strategies={ [responsiveStrategy.VERSION]:responsiveStrategy, [activeStrategy.VERSION]:activeStrategy, 'meeple-replay-active-v1':require('./strategy-active') };
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function validId(id) { if (!UUID.test(id || '')) throw new Error('Invalid request identifier'); return id; }

function publicState(row, day, state, status) {
  if (status === 'abandoned' || status === 'timed_out') return { id: row.id, status, redirect: '/404' };
  const frame = day.frames[state.cursor];
  return {
    id: row.id, status, date: day.date, index: day.symbol, strategyVersion: state.strategyVersion,
    startedAt: row.started_at, speed: state.speed, durationMinutes: state.durationMinutes, startIndex: state.startIndex, endIndex: state.endIndex ?? day.frames.length - 1, endTime: state.endTime ?? day.frames.at(-1).time, pricing: day.pricing,
    candles: day.frames.slice(0, state.cursor + 1).map(({ quotes, ...bar }) => bar),
    // Contract quotes are always from the currently revealed frame.
    contracts: (day.contracts || []).map(c => ({ ...c, quote: frame.quotes[c.symbol] || null })),
    player: { ...state.player, equity: mark(state.player, day, state) },
    automaticExits: state.automaticExits || [], competitiveEligible: state.competitiveEligible !== false,
    pricingMode: state.pricingMode || 'historical',
    brain: { explanationType: 'Rule-based reconstruction', thoughts: state.brain?.thoughts || [] },
    result: state.completed ? { playerReturn: state.result?.playerReturn } : null,
    comparisonAvailable: status === 'finished',
  };
}

async function gameCommand({ accountId, action, input, now, repository }) {
  if (!UUID.test(accountId || '')) throw new Error('Sign in before starting');
  if (action === 'setup') {
    const market = await repository.market(input.index);
    if (!market) throw new Error('Market day unavailable');
    const day = await repository.day(market.storage_path);
    return { date: day.date, index: day.symbol, pricing: day.pricing, speeds: [60, 120, 300], durations: [60, 90, 120],
      startTimes: day.frames.map((f, index) => ({ index, time: f.time })).filter(f => f.time + 60 * 60_000 <= day.frames.at(-1).time) };
  }
  if (action === 'preview') {
    const market = await repository.market(input.index);
    if (!market) throw new Error('Market day unavailable');
    const day = await repository.day(market.storage_path);
    // Only start times that setup offers, so the preview never reaches the last hour of the day.
    const start = input.startIndex;
    if (!Number.isInteger(start) || start < 0 || start >= day.frames.length || day.frames[start].time + 60 * 60_000 > day.frames.at(-1).time) throw new Error('Invalid start time');
    // Candles up to the chosen start, without option quotes: the same bars a session shows when it begins.
    // Premarket candles come from the import and are empty for days recorded before it kept them.
    const premarket = (day.premarket || []).filter(b => b.time <= day.frames[0].time).map(({ time, open, high, low, close, volume }) => ({ time, open, high, low, close, volume }));
    return { date: day.date, index: day.symbol, startIndex: start, premarket, candles: day.frames.slice(0, start + 1).map(({ quotes, ...bar }) => bar) };
  }
  if (action === 'start') {
    const version=repository.activeStrategy ? await repository.activeStrategy() : activeStrategy.VERSION;
    const strategy=strategies[version];
    if(!strategy)throw new Error('Unsupported strategy version');
    validId(input.requestId);
    if (![60, 120, 300].includes(input.speed) || ![60, 90, 120].includes(input.durationMinutes)) throw new Error('Invalid session speed or length');
    const market = await repository.market(input.index);
    if (!market) throw new Error('Market day unavailable');
    const day = withEstimatedPrices(await repository.day(market.storage_path), input.pricingMode);
    const state = startGame(day, { startIndex: input.startIndex, durationMinutes: input.durationMinutes, speed: input.speed, strategyVersion: strategy.VERSION });
    if (day.frames[state.cursor].time + state.durationMinutes * 60_000 > day.frames.at(-1).time) throw new Error('The selected window extends beyond market close');
    state.endTime = day.frames[state.startIndex].time + state.durationMinutes * 60_000;
    state.endIndex = day.frames.findLastIndex(f => f.time <= state.endTime);
    state.marketPath = market.storage_path;
    state.pricingMode = input.pricingMode || 'historical';
    state.competitiveEligible = state.pricingMode === 'historical';
    // Earlier same-day candles are context, not bot trades before the run began.
    state.brain = null;
    strategy.step(day, state);
    const row = await repository.create({ accountId, marketId: market.id, state,
      closeSeconds: state.durationMinutes * 60 / state.speed, requestId: input.requestId });
    // A retried start returns its original state and clock.
    return publicState(row, withEstimatedPrices(await repository.day(row.state.marketPath),row.state.pricingMode), row.state, row.status);
  }
  validId(input.gameId);
  if (action !== 'state' && action !== 'comparison') validId(input.requestId);
  const row = await repository.load(accountId, input.gameId, input.requestId || null);
  if (!row) throw new Error('Game unavailable');
  const state = structuredClone(row.state);
  if(state.detailsExpired)throw new Error('Detailed history expired; lifetime results remain available');
  const day = withEstimatedPrices(await repository.day(state.marketPath), state.pricingMode);
  if (row.receipt) return { ...publicState(row, day, state, row.status), receipt: row.receipt };
  const strategy=strategies[state.strategyVersion];
  if(!strategy)throw new Error('This strategy version is unavailable');
  if (action === 'comparison') {
    if (row.status !== 'finished') throw new Error('Finish the session before opening the comparison');
    return { date: day.date, index: day.symbol, pricing: day.pricing, result: state.result,
      playerTrades: state.player.trades, meepleTrades: state.meeple.trades, meepleReview: state.brain?.closedTrades || [], competitiveEligible: state.competitiveEligible !== false };
  }
  if (row.status !== 'active') return publicState(row, day, state, row.status);
  if (!['state', 'order', 'cancel-exit', 'finish', 'abandon'].includes(action)) throw new Error('Unknown game action');
  const time = replayCursor({ frames: day.frames, startIndex: state.startIndex, startedAt: Date.parse(row.started_at),
    speed: state.speed, endIndex: state.endIndex, endTime: state.endTime, lastTradeAt: Date.parse(row.last_trade_at) }, now);
  if (time.status === 'timed_out' || action === 'abandon') {
    return repository.commit({ accountId, row, state, requestId: input.requestId || null, traded: false,
      status: time.status === 'timed_out' ? 'timed_out' : 'abandoned', response: { id: row.id, status: time.status === 'timed_out' ? 'timed_out' : 'abandoned', redirect: '/404' } });
  }
  const before = state.cursor;
  for (let i = state.cursor + 1; i <= time.cursor; i++) {
    state.cursor = i;
    processExits(day, state);
    strategy.step(day, state);
  }
  let traded = false;
  let status = 'active';
  if (time.status === 'completed' || action === 'finish') {
    state.result = finish(day, state);
    state.automaticExits = [];
    strategy.finalize?.(day,state);
    status = 'finished';
  } else if(action === 'cancel-exit') {
    validId(input.exitId);
    state.automaticExits=(state.automaticExits||[]).filter(p=>p.id!==input.exitId);
  } else if (action === 'order') {
    // The browser supplies choices only. Actor, timestamp, price and account
    // balance come from this server and the immutable recorded market day.
    if (!Array.isArray(input.legs) || input.legs.some(l => !l || typeof l !== 'object')) throw new Error('Invalid order legs');
    const openingLong = input.legs.filter(l => l.side === 'buy' && (state.player.positions[l.contract] || 0) + l.quantity > Math.max(0, state.player.positions[l.contract] || 0));
    if (input.legs.length === 1 && openingLong.some(l => day.frames[state.cursor].quotes[l.contract]?.ask < 0.5)) {
      throw new Error('Opening single options requires a premium of at least $0.50');
    }
    if (input.legs.length === 2 && openingLong.length) {
      const debit = input.legs.reduce((sum, l) => {
        const q = day.frames[state.cursor].quotes[l.contract];
        return sum + (l.side === 'buy' ? q?.ask || 0 : -(q?.bid || 0));
      }, 0);
      if (debit > 0 && debit < 0.5) throw new Error('Opening debit spreads requires a net premium of at least $0.50');
    }
    const exit=validateExit(input.automaticExit,input.legs,state);
    const order=placeOrder(day, state, 'player', input.legs.map(l => ({ contract: l.contract, side: l.side, quantity: l.quantity })));
    recordExit(state,order.fills,exit,input.requestId);
    traded = true;
  }
  const response = publicState(row, day, state, status);
  if (action === 'state' && before === state.cursor && status === 'active') return response;
  return repository.commit({ accountId, row, state, requestId: input.requestId || null, traded, status, response });
}
module.exports = { gameCommand, publicState };
