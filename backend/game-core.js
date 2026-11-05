'use strict';

// Deterministic, cash-only game rules. Published days disclose whether their
// bid/ask prices are recorded quotes or simulated from historical option bars.
const CAPITAL = 10_000;
const MULTIPLIER = 100;
const SYMBOLS = new Set(['SPY', 'QQQ', 'IWM']);
const SPEEDS = new Set([1, 2, 5, 60, 120, 300]);
const DURATIONS = new Set([30, 60, 90, 120]);
const MAX_QUOTE_AGE_MS = 60_000;
const money = n => Math.round((n + Number.EPSILON) * 100) / 100;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function validateMarketDay(day) {
  assert(day && SYMBOLS.has(day.symbol), 'Unsupported index');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(day.date), 'Invalid market date');
  assert(Array.isArray(day.frames) && day.frames.length > 0, 'Missing market frames');
  let previous = -Infinity;
  for (const frame of day.frames) {
    assert(Number.isInteger(frame.time) && frame.time > previous, 'Frames must increase in time');
    assert(Number.isFinite(frame.close) && frame.close > 0, 'Invalid index price');
    assert(frame.quotes && typeof frame.quotes === 'object', 'Missing option quotes');
    for (const [symbol, quote] of Object.entries(frame.quotes)) {
      assert(/^(SPY|QQQ|IWM)\d{6}[CP]\d{8}$/.test(symbol), 'Invalid option contract');
      assert(Number.isFinite(quote.bid) && Number.isFinite(quote.ask) && quote.bid >= 0 && quote.ask > 0 && quote.ask >= quote.bid, 'Invalid bid or ask');
      assert(Number.isInteger(quote.time) && quote.time <= frame.time && frame.time - quote.time <= MAX_QUOTE_AGE_MS, 'Missing fresh quote');
    }
    previous = frame.time;
  }
  return day;
}

function startGame(day, { startIndex = 0, durationMinutes = 60, speed = 60, strategyVersion = 'demo-v1' } = {}) {
  validateMarketDay(day);
  assert(Number.isInteger(startIndex) && startIndex >= 0 && startIndex < day.frames.length, 'Invalid start time');
  assert(DURATIONS.has(durationMinutes), 'Invalid window length');
  assert(SPEEDS.has(speed), 'Invalid speed');
  return {
    date: day.date, symbol: day.symbol, startIndex, cursor: startIndex,
    durationMinutes, speed, strategyVersion,
    player: account(), meeple: account(), completed: false,
  };
}

function account() {
  return { cash: CAPITAL, positions: {}, trades: [] };
}

function currentQuote(day, game, contract) {
  const quote = day.frames[game.cursor]?.quotes?.[contract];
  assert(quote, 'Contract has no recorded quote at this time');
  return quote;
}

function contractParts(symbol) {
  const match = /^(SPY|QQQ|IWM)(\d{6})([CP])(\d{8})$/.exec(symbol);
  assert(match, 'Invalid option contract');
  return { underlying: match[1], expiry: match[2], kind: match[3], strike: Number(match[4]) / 1000 };
}

function requiredCollateral(positions) {
  let total = 0;
  const remainingLongs = new Map(Object.entries(positions).filter(([, quantity]) => quantity > 0));
  for (const [symbol, quantity] of Object.entries(positions)) {
    if (quantity >= 0) continue;
    const short = contractParts(symbol);
    let uncovered = -quantity;
    for (const [longSymbol, longQuantity] of remainingLongs) {
      if (uncovered === 0) break;
      if (longQuantity <= 0) continue;
      const long = contractParts(longSymbol);
      if (long.underlying !== short.underlying || long.expiry !== short.expiry || long.kind !== short.kind) continue;
      const covered = Math.min(uncovered, longQuantity);
      total += Math.abs(short.strike - long.strike) * MULTIPLIER * covered;
      remainingLongs.set(longSymbol, longQuantity - covered);
      uncovered -= covered;
    }
    if (uncovered) {
      assert(short.kind === 'P', 'Uncovered short calls need margin');
      total += short.strike * MULTIPLIER * uncovered;
    }
  }
  return money(total);
}

function mark(accountState, day, game) {
  let equity = accountState.cash;
  for (const [symbol, quantity] of Object.entries(accountState.positions)) {
    const quote = currentQuote(day, game, symbol);
    equity += quantity * (quantity > 0 ? quote.bid : quote.ask) * MULTIPLIER;
  }
  return money(equity);
}

function placeOrder(day, game, actor, legs) {
  assert(!game.completed, 'Game has ended');
  assert(actor === 'player' || actor === 'meeple', 'Unknown trader');
  assert(Array.isArray(legs) && (legs.length === 1 || legs.length === 2), 'Use a single option or vertical spread');
  if (legs.length === 2) {
    const a = contractParts(legs[0].contract), b = contractParts(legs[1].contract);
    assert(a.underlying === b.underlying && a.expiry === b.expiry && a.kind === b.kind && a.strike !== b.strike, 'Spread legs must share index, expiry and type');
    assert(legs[0].side !== legs[1].side && legs[0].quantity === legs[1].quantity, 'Spread legs must have opposite sides and equal size');
  }
  const accountState = game[actor];
  const next = { ...accountState.positions };
  let cash = accountState.cash;
  const fills = [];
  for (const leg of legs) {
    const parts = contractParts(leg.contract);
    assert(parts.underlying === game.symbol, 'Contract belongs to another index');
    assert(leg.side === 'buy' || leg.side === 'sell', 'Invalid side');
    assert(Number.isInteger(leg.quantity) && leg.quantity > 0, 'Invalid quantity');
    const quote = currentQuote(day, game, leg.contract);
    assert(quote.tradable !== false, 'No recent option price is available for this trade');
    const price = leg.side === 'buy' ? quote.ask : quote.bid;
    const signed = leg.side === 'buy' ? leg.quantity : -leg.quantity;
    next[leg.contract] = (next[leg.contract] || 0) + signed;
    if (!next[leg.contract]) delete next[leg.contract];
    cash = money(cash - signed * price * MULTIPLIER);
    fills.push({ ...leg, price, time: day.frames[game.cursor].time });
  }
  // Conservative collateral keeps every short position fully cash secured.
  // A future spread-aware margin model can release excess collateral later.
  assert(cash >= requiredCollateral(next), 'Not enough cash or collateral');
  accountState.cash = cash;
  accountState.positions = next;
  accountState.trades.push(...fills);
  return { cash, equity: mark(accountState, day, game), fills };
}

function advance(day, game) {
  assert(!game.completed, 'Game has ended');
  assert(game.cursor + 1 < day.frames.length, 'End of recorded market day');
  game.cursor += 1;
  return { time: day.frames[game.cursor].time, playerEquity: mark(game.player, day, game), meepleEquity: mark(game.meeple, day, game) };
}

function finish(day, game) {
  assert(!game.completed, 'Game has ended');
  const time = day.frames[game.cursor].time;
  for (const actor of ['player', 'meeple']) {
    const accountState = game[actor];
    for (const [contract, quantity] of Object.entries(accountState.positions)) {
      const side = quantity > 0 ? 'sell' : 'buy';
      const price = currentQuote(day, game, contract)[side === 'buy' ? 'ask' : 'bid'];
      accountState.cash = money(accountState.cash + quantity * price * MULTIPLIER);
      accountState.trades.push({ contract, side, quantity: Math.abs(quantity), price, time, automatic: true });
    }
    accountState.positions = {};
  }
  game.completed = true;
  // Keep cent-level performance differences in the verdict; format only in UI.
  const playerReturn = Math.round((game.player.cash / CAPITAL - 1) * 100 * 1e6) / 1e6;
  const meepleReturn = Math.round((game.meeple.cash / CAPITAL - 1) * 100 * 1e6) / 1e6;
  return { playerReturn, meepleReturn, beatMeeple: playerReturn > meepleReturn, playerTrades: game.player.trades.length, meepleTrades: game.meeple.trades.length };
}

module.exports = { CAPITAL, validateMarketDay, startGame, placeOrder, advance, finish, mark };
