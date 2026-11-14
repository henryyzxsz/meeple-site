'use strict';
const { placeOrder, mark } = require('./game-core');
const { newsContext } = require('./news-context');
const VERSION = 'meeple-game-responsive-v3';
const CONFIG = Object.freeze({ entryBudgetFraction: 0.10, conflictingNewsMultiplier: 0.5, stopLossPercent: 25,
  takeProfitPercent: 30, maximumHoldMinutes: 15, maximumSessionLoss: 1000, maximumEntries: 20 });
const MINUTE = 60000;
const round = n => Math.round(n * 100) / 100;
function features(frames) {
  const bars = frames.slice(-30), last = bars.at(-1), prev = bars.at(-2), before = bars.at(-3);
  if (!before || last.time - prev.time > 3 * MINUTE || prev.time - before.time > 3 * MINUTE) return null;
  const ema = length => bars.reduce((v, b, i) => i ? v + (b.close - v) * 2 / (length + 1) : b.close, 0);
  const volume = bars.reduce((sum, b) => sum + (b.volume || 0), 0);
  const vwap = volume ? bars.reduce((sum, b) => sum + (b.high + b.low + b.close) / 3 * (b.volume || 0), 0) / volume : null;
  const range = last.high - last.low;
  const avgVolume = bars.slice(0, -1).reduce((sum, b) => sum + (b.volume || 0), 0) / (bars.length - 1);
  return { last, prev, before, fast: ema(3), slow: ema(8), vwap, body: range ? Math.abs(last.close - last.open) / range : 0,
    relativeVolume: avgVolume ? (last.volume || 0) / avgVolume : 0 };
}
function signal(f) {
  if (!f || f.vwap === null || f.body < 0.15) return null;
  const { last: a, prev: b, before: c } = f;
  for (const direction of [1, -1]) {
    const two = direction * (a.close - b.close) > 0 && direction * (b.close - c.close) > 0;
    const strong = f.body >= 0.65 && f.relativeVolume >= 1.5 && direction * (a.close - (direction === 1 ? b.high : b.low)) > 0;
    const aligned = direction * (a.close - f.vwap) > 0 && direction * (a.close - a.open) > 0;
    if (aligned && (two || strong) && direction * (f.fast - f.slow) > 0) return {
      kind: direction === 1 ? 'call' : 'put', direction, trigger: 'trend',
      reason: strong && !two ? 'A strong completed candle broke the prior range with elevated volume and VWAP agreement.'
        : 'Two completed candles confirmed the trend, with price and the short moving averages aligned with VWAP.' };
    if (aligned && two && direction * (c.close - f.vwap) <= 0 && direction * (a.close - (direction === 1 ? b.high : b.low)) > 0) return {
      kind: direction === 1 ? 'call' : 'put', direction, trigger: 'reversal', reason: 'Two completed candles confirmed a reversal across VWAP and broke the prior candle range.' };
  }
  return null;
}
function step(day, game) {
  const frame = day.frames[game.cursor];
  const brain = game.brain ||= { version: VERSION, entries: 0, realized: 0, position: null, thoughts: [], closedTrades: [], lastDecision: null, lastExit: null };
  if (brain.version !== VERSION) throw new Error('Unsupported strategy version');
  if (brain.lastDecision === frame.time) return;
  brain.lastDecision = frame.time;
  const thought = text => brain.thoughts.push({ time: frame.time, text });
  const f = features(day.frames.slice(0, game.cursor + 1));
  if (brain.position) {
    const p = brain.position, q = frame.quotes[p.contract];
    if (q && q.tradable !== false) {
      const change = (q.bid / p.entry - 1) * 100;
      const opposite = signal(f);
      const reason = change <= -CONFIG.stopLossPercent ? 'The option reached the 25% loss trigger.'
        : change >= CONFIG.takeProfitPercent ? 'The option reached the 30% profit trigger.'
        : frame.time - p.entryTime >= CONFIG.maximumHoldMinutes * MINUTE ? 'The 15-minute holding window ended.'
        : opposite && opposite.kind !== p.kind ? 'Completed candles confirmed the opposite direction.' : null;
      if (reason) {
        const fill = placeOrder(day, game, 'meeple', [{ contract: p.contract, side: 'sell', quantity: p.remaining }]).fills[0];
        const profit = round((fill.price - p.entry) * p.remaining * 100);
        brain.realized = round(brain.realized + profit);
        brain.closedTrades.push({ ...p, exitTime: frame.time, profit, reason, exitReason: reason });
        brain.position = null; brain.lastExit = frame.time; thought('Exit: ' + reason);
      }
    }
    if (brain.position) return;
  }
  if (game.cursor >= game.endIndex || brain.lastExit === frame.time) return;
  if (brain.entries >= CONFIG.maximumEntries || mark(game.meeple, day, game) <= 10000 - CONFIG.maximumSessionLoss) {
    thought('Skipped: the session risk limit was reached.'); return;
  }
  const candidate = signal(f);
  if (!candidate) { thought('Watching: waiting for two directional candles or one strong volume-backed breakout.'); return; }
  const news = newsContext(day, frame.time, candidate.direction);
  const budget = Math.min(game.meeple.cash, mark(game.meeple, day, game) * CONFIG.entryBudgetFraction * news.sizeMultiplier);
  const options = (day.contracts || []).filter(c => c.type === candidate.kind && Math.abs(c.strike / frame.close - 1) <= 0.01)
    .filter(c => { const q = frame.quotes[c.symbol]; return q && q.tradable !== false && q.ask >= 0.50 && q.ask * 100 <= budget; })
    .sort((a, b) => Math.abs(a.strike - frame.close) - Math.abs(b.strike - frame.close) || a.symbol.localeCompare(b.symbol));
  const contract = options[0];
  if (!contract) { thought('Skipped: the chart qualifies, but no available contract fits the position budget and near-the-money rules. ' + news.explanation); return; }
  const entry = frame.quotes[contract.symbol].ask, quantity = Math.floor(budget / (entry * 100));
  placeOrder(day, game, 'meeple', [{ contract: contract.symbol, side: 'buy', quantity }]);
  brain.position = { contract: contract.symbol, kind: candidate.kind, entry, entryTime: frame.time,
    remaining: quantity, original: quantity, entryReason: candidate.reason, news, budget, trigger: candidate.trigger };
  brain.entries++;
  thought('Entry: ' + candidate.reason + ' ' + news.explanation);
}
function finalize(day, game) {
  const brain = game.brain, p = brain?.position;
  if (!p) return;
  const fill = game.meeple.trades.findLast(t => t.automatic && t.contract === p.contract);
  if (!fill) return;
  const reason = 'The selected game window ended; remaining contracts closed using the same rules as the player.';
  brain.closedTrades.push({ ...p, remaining: 0, exitTime: fill.time, profit: round((fill.price - p.entry) * p.remaining * 100), reason, exitReason: reason });
  brain.thoughts.push({ time: fill.time, text: 'Exit: ' + reason }); brain.position = null;
}
module.exports = { VERSION, CONFIG, features, signal, step, finalize };
