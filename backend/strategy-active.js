'use strict';

// Browser-independent replay adaptation of mimic_bot/triggers.py, ranking.py,
// decision.py and the active profile's exits. Strategy versions stay immutable.
const { placeOrder, mark } = require('./game-core');
const VERSION = 'meeple-replay-active-v1';
const MINUTE = 60_000;
const NY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = time => { const p = Object.fromEntries(NY.formatToParts(new Date(time)).map(x => [x.type, x.value])); return Number(p.hour) * 60 + Number(p.minute); };
const rounded = (n, places = 4) => Number(n.toFixed(places));
const pct = (a, b) => b ? (a / b - 1) * 100 : null;

function closedFiveMinute(frames) {
  const groups = new Map();
  for (const frame of frames) {
    const bucket = Math.floor((frame.time - MINUTE) / (5 * MINUTE));
    if (!groups.has(bucket)) groups.set(bucket, []);
    groups.get(bucket).push(frame);
  }
  return [...groups.values()].filter(rows => rows.length === 5 && rows.every((r, i) => !i || r.time - rows[i - 1].time === MINUTE))
    .map(rows => ({ time: rows[4].time, open: rows[0].open, high: Math.max(...rows.map(b => b.high)),
      low: Math.min(...rows.map(b => b.low)), close: rows[4].close, volume: rows.reduce((a, b) => a + (b.volume || 0), 0) }));
}

function features(bars) {
  if (bars.length < 7) return null;
  const recent = bars.slice(-7);
  if (recent.some((b, i) => i > 0 && b.time - recent[i - 1].time !== 5 * MINUTE)) return null;
  const closes = recent.map(b => b.close);
  const changes = closes.slice(1).map((c, i) => c - closes[i]);
  const path = changes.reduce((a, c) => a + Math.abs(c), 0);
  const signs = changes.filter(Boolean).map(Math.sign);
  const flips = signs.slice(1).filter((s, i) => s !== signs[i]).length;
  const efficiency = path ? Math.abs(closes[6] - closes[0]) / path : 0;
  const gains = changes.slice(-5).reduce((a, c) => a + Math.max(0, c), 0);
  const losses = changes.slice(-5).reduce((a, c) => a + Math.max(0, -c), 0);
  const volume = bars.reduce((a, b) => a + b.volume, 0);
  const vwap = volume ? bars.reduce((a, b) => a + (b.high + b.low + b.close) / 3 * b.volume, 0) / volume : null;
  const last = bars.at(-1);
  const roundStep = 10 ** Math.floor(Math.log10(last.close)) / 20;
  return {
    minute: clock(last.time), time: last.time, price: last.close,
    ret15: pct(last.close, recent[3].close), early15: pct(recent[3].close, recent[0].close),
    fromOpen: pct(last.close, bars[0].open), vwap: pct(last.close, vwap),
    rnd: pct(last.close, Math.round(last.close / roundStep) * roundStep),
    efficiency, flips, chop: !path || (efficiency < 0.25 && flips >= 3),
    rsi: gains + losses ? 100 * gains / (gains + losses) : 50,
    previousClose: recent[5].close,
    recentLow: Math.min(...bars.slice(-3).map(b => b.low)),
    recentHigh: Math.max(...bars.slice(-3).map(b => b.high)),
  };
}

function signal(f, spyAbove200 = false) {
  if (!f || f.minute < 585 || f.minute >= 910) return null;
  if (Math.abs(f.early15) >= 0.15 && Math.abs(f.ret15) >= 0.12 && (f.early15 > 0) !== (f.ret15 > 0)) {
    return { trigger: 'turn', kind: f.ret15 > 0 ? 'call' : 'put', why: 'A move reversed direction over the last two fifteen-minute windows.' };
  }
  for (const level of ['vwap', 'rnd']) {
    if (f[level] !== null && Math.abs(f[level]) <= 0.03 && Math.abs(f.ret15) >= 0.05) {
      return { trigger: 'level', level, kind: f.ret15 < 0 ? 'call' : 'put', why: `Price returned to the ${level === 'vwap' ? 'volume-weighted average' : 'round-number level'}.` };
    }
  }
  // The paper strategy requires a 200-day SPY trend check. Missing data must
  // leave this sleeve inactive, rather than inventing that confirmation.
  if (spyAbove200 && Math.abs(f.ret15) >= 0.25 && (f.early15 > 0) === (f.ret15 > 0)) {
    return { trigger: 'momentum', kind: f.ret15 > 0 ? 'call' : 'put', why: 'Both fifteen-minute windows moved in the same direction.' };
  }
  return null;
}

function score(symbol, candidate, f) {
  const records = [[570, 5, 16], [600, 27, 42], [660, 13, 23], [780, 2, 8], [900, 5, 13]];
  const record = records.filter(r => f.minute >= r[0]).at(-1);
  const tod = record ? (record[1] + 5) / (record[2] + 10) : 0.5;
  const own = { SPY: [12, 28], QQQ: [14, 20], IWM: [4, 5] }[symbol];
  const index = own ? (own[0] + 5) / (own[1] + 10) : 0.5;
  let trigger = { turn: 0.70, level: 0.62, momentum: 0.42 }[candidate.trigger];
  if (candidate.trigger === 'level' && candidate.level === 'rnd') trigger *= 0.85;
  const against = (candidate.kind === 'call') === (f.fromOpen < 0);
  const context = f.fromOpen === 0 ? 0.5 : against ? 0.70 : 0.36;
  return rounded(0.45 * trigger + 0.25 * tod + 0.10 * index + 0.20 * context);
}

function contextAllows(candidate, f, peers = []) {
  const direction = candidate.kind === 'call' ? 1 : -1;
  if (f.chop || direction * (f.price - f.previousClose) <= 0) return false;
  if (candidate.trigger === 'momentum') {
    if (direction * (f.rsi - 50) <= 0) return false;
    const synchronized = peers.filter(p => p && p.time === f.time);
    if (synchronized.length && synchronized.every(p => direction * p.ret15 < 0)) return false;
  }
  return true;
}

function step(day, game, peerFrames = []) {
  const frame = day.frames[game.cursor];
  const bars = closedFiveMinute(day.frames.slice(0, game.cursor + 1));
  const f = features(bars);
  const state = game.brain ||= { version: VERSION, entries: 0, lastEntry: null, lastLoss: null, lastDecision: null,
    realized: 0, position: null, thoughts: [], closedTrades: [] };
  if (state.version !== VERSION) throw new Error('Unsupported strategy version');
  function thought(text) { state.thoughts.push({ time: frame.time, text }); }
  function sell(quantity, reason) {
    const p = state.position;
    const result = placeOrder(day, game, 'meeple', [{ contract: p.contract, side: 'sell', quantity }]);
    const profit = rounded((result.fills[0].price - p.entry) * quantity * 100, 2);
    state.realized = rounded(state.realized + profit, 2);
    p.realized = rounded(p.realized + profit, 2);
    p.remaining -= quantity;
    thought(reason);
    if (!p.remaining) {
      if (p.realized < 0) state.lastLoss = frame.time;
      state.closedTrades.push({ ...p, exitTime: frame.time, profit: p.realized, reason });
      state.position = null;
    }
  }
  if (state.position) {
    const p = state.position;
    const q = frame.quotes[p.contract];
    if (q && q.tradable !== false) {
      p.peak = Math.max(p.peak, q.bid);
      const stop = Math.max(p.trimmed ? p.entry : p.entry * 0.5, p.peak >= p.entry * 1.75 ? p.peak * 0.4 : 0);
      const two = bars.filter(b => b.time - 5 * MINUTE >= p.entryTime).slice(-2);
      const invalidated = two.length === 2 && two[1].time - two[0].time === 5 * MINUTE
        && two.every(b => p.kind === 'call' ? b.close < p.invalidation : b.close > p.invalidation);
      if (clock(frame.time) >= 925 || q.bid <= stop || invalidated) {
        sell(p.remaining, invalidated ? 'The underlying broke the planned invalidation level for two completed candles.' : clock(frame.time) >= 925 ? 'The strategy reached its afternoon exit deadline.' : 'The option reached the strategy’s stop.');
      } else {
        const gains = [0.25, 0.5, 0.75, 1, 1.5, 2, 5, 10, 20];
        let rung = -1;
        for (let i = p.rung; i < gains.length; i++) if (q.bid >= p.entry * (1 + gains[i])) rung = i;
        if (rung >= 0) {
          const cumulative = rung === 0 ? 0.5 : rung === 1 ? 0.75 : 0.75 + (rung - 1) * 0.25 / 7;
          const sold = p.original - p.remaining;
          const target = rung === gains.length - 1 ? p.original : Math.min(p.original, Math.max(sold + 1, Math.ceil(p.original * cumulative - 1e-9)));
          p.rung = rung + 1;
          p.trimmed = true;
          sell(target - sold, `The option reached the +${gains[rung] * 100}% profit-taking step.`);
        }
      }
    }
  }
  if (!f || state.lastDecision === f.time || frame.time - f.time > 10 * MINUTE) return;
  state.lastDecision = f.time;
  if (state.position || state.entries >= 20 || state.realized <= -1000
    || (state.lastEntry !== null && frame.time - state.lastEntry < 10 * MINUTE)
    || (state.lastLoss !== null && frame.time - state.lastLoss < 5 * MINUTE)) return;
  const candidate = signal(f, day.context?.spyAbove200 === true);
  if (!candidate) return;
  const peers = peerFrames.map(frames => features(closedFiveMinute(frames.filter(b => b.time <= frame.time))));
  if (!contextAllows(candidate, f, peers)) { thought('The setup appeared, but the completed candles did not clear the context checks.'); return; }
  const rank = score(day.symbol, candidate, f);
  const hourlyEntries = game.meeple.trades.filter(t => t.side === 'buy' && Math.floor(clock(t.time) / 60) === Math.floor(f.minute / 60)).length;
  const catchup = f.minute < 660 && f.minute % 60 >= 30 && !hourlyEntries && (!state.closedTrades.length || state.closedTrades.at(-1).profit >= 0);
  if (rank < (catchup ? 0.5 : 0.56)) return;
  const options = (day.contracts || []).filter(c => c.type === candidate.kind && frame.quotes[c.symbol]?.tradable !== false)
    .filter(c => frame.quotes[c.symbol]?.ask >= 0.5 && frame.quotes[c.symbol]?.ask <= 2)
    .sort((a, b) => Math.abs(a.strike - f.price * (candidate.kind === 'call' ? 1.002 : 0.998)) - Math.abs(b.strike - f.price * (candidate.kind === 'call' ? 1.002 : 0.998)));
  const contract = options[0];
  if (!contract) return;
  const entry = frame.quotes[contract.symbol].ask;
  const equity = mark(game.meeple, day, game);
  const quantity = Math.floor(Math.min(game.meeple.cash, equity * 0.05 * (catchup && rank < 0.56 ? 0.5 : 1)) / (entry * 100));
  if (quantity < 1) return;
  placeOrder(day, game, 'meeple', [{ contract: contract.symbol, side: 'buy', quantity }]);
  state.position = { contract: contract.symbol, kind: candidate.kind, entry, entryTime: frame.time, original: quantity,
    remaining: quantity, peak: entry, rung: 0, trimmed: false, realized: 0,
    invalidation: candidate.kind === 'call' ? f.recentLow * 0.9997 : f.recentHigh * 1.0003, score: rank };
  state.lastEntry = frame.time;
  state.entries++;
  thought(`${candidate.why} The setup cleared the direction and risk checks. A break of the recent ${candidate.kind === 'call' ? 'low' : 'high'} would weaken the idea.`);
}
module.exports = { VERSION, closedFiveMinute, features, signal, score, contextAllows, step };
